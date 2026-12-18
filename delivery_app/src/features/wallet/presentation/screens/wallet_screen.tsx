/** Port of features/wallet/presentation/screens/wallet_screen.dart. */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  View,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Text, TextInput } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { h, r, sp, w } from '../../../../ui/screen_util';
import { showDialog, showModalBottomSheet, showSnackBar } from '../../../../ui/overlay';
import { router } from '../../../../ui/router';
import { useListen, useProviderRef } from '../../../../core/state/riverpod';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { HapticService } from '../../../../core/services/haptic_service';
import { walletRepositoryProvider } from '../../data/wallet_repository';
import { depositWithCashfree } from '../../../../core/payment/cashfree_deposit';
import { AppColors, useAppPalette } from '../../../../core/theme/app_colors';
import { AppTheme } from '../../../../core/theme/app_theme';
import { AppConstants } from '../../../../core/constants/app_constants';
import { authControllerProvider } from '../../../auth/application/auth_controller';
import { AuthAuthenticated } from '../../../auth/application/auth_state';
import { mainTabIndexProvider } from '../../../main/presentation/screens/main_screen';
import { walletRefreshTickProvider } from '../../application/earning_addons_controller';
import { rupees } from '../../../../core/utils/money';

/** react-native-razorpay ships no typings; this is the slice we use. */
interface RazorpayCheckoutModule {
  open(options: Record<string, any>): Promise<{
    razorpay_payment_id?: string;
    razorpay_order_id?: string;
    razorpay_signature?: string;
  }>;
  onExternalWalletSelection(cb: (data: unknown) => void): void;
}
// eslint-disable-next-line @typescript-eslint/no-var-requires
const RazorpayCheckout: RazorpayCheckoutModule = require('react-native-razorpay').default;

type Tx = Record<string, any>;

// Material greys / accents the Dart code used.
const grey100 = '#F5F5F5';
const grey200 = '#EEEEEE';
const grey300 = '#E0E0E0';
const grey400 = '#BDBDBD';
const grey500 = '#9E9E9E';
const grey600 = '#757575';
const grey700 = '#616161';
const green700 = '#388E3C';
const black87 = Colors.black87;

// The hero card's brand gradient and the wallet illustration (the Flutter
// app's teal shades, mapped onto the brand's deep-orange scale).
const heroStart = AppColors.primaryDark;
const heroEnd = '#8C2800';
const walletBody = '#FFAB91';
const walletFlap = '#FFCCBC';
const walletGlyph = '#D84315';

/**
 * Presentation for one backend transaction row. The API sends
 * `{type, amount, status, date, description, orderId}`; type decides the
 * direction and the icon, status decides the pill colour.
 */
function _isCredit(tx: Tx): boolean {
  const type = tx['type']?.toString() ?? '';
  return type !== 'withdrawal' && type !== 'cod_collection';
}

function _txTitle(tx: Tx): string {
  switch (tx['type']?.toString()) {
    case 'withdrawal':
      return 'Withdrawal';
    case 'deposit':
      return 'Cash Deposit';
    case 'cod_collection': {
      // The cash taken from the customer on a COD order — what cash in
      // hand is made of.
      const orderId = tx['orderId']?.toString() ?? '';
      return orderId.length === 0 ? 'COD Collected' : `COD Collected · #${orderId}`;
    }
    case 'bonus':
      return 'Bonus';
    default: {
      const orderId = tx['orderId']?.toString() ?? '';
      return orderId.length === 0 ? 'Delivery Earning' : `Order #${orderId}`;
    }
  }
}

function _txIcon(tx: Tx): string {
  if (tx['type'] === 'cod_collection') return 'payments_outlined';
  return _isCredit(tx) ? 'north_east_rounded' : 'south_west_rounded';
}

const _months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function _txDate(tx: Tx): string {
  const raw = (tx['date'] ?? tx['createdAt'] ?? '').toString();
  if (raw.length === 0) return '';
  const at = new Date(raw);
  if (Number.isNaN(at.getTime())) return '';
  const hour = at.getHours();
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  return (
    `${String(at.getDate()).padStart(2, '0')} ${_months[at.getMonth()]} ` +
    `${at.getFullYear()}, ${String(hour12).padStart(2, '0')}:` +
    `${String(at.getMinutes()).padStart(2, '0')} ` +
    `${hour < 12 ? 'AM' : 'PM'}`
  );
}

function _txStatusStyle(tx: Tx): { bg: string; fg: string } {
  switch ((tx['status'] ?? '').toString().toLowerCase()) {
    case 'pending':
    case 'processing':
      return { bg: '#FFF3E0', fg: '#F57C00' };
    case 'rejected':
    case 'failed':
      return { bg: '#FBE9E7', fg: '#D32F2F' };
    default:
      return { bg: AppColors.primaryLight, fg: AppColors.primaryDark };
  }
}

/** Dart `double.tryParse`. */
function _tryParseDouble(s: string): number | null {
  const t = s.trim();
  if (t.length === 0) return null;
  const n = Number(t);
  return Number.isNaN(n) ? null : n;
}

/** `(w[key] as num?)?.toDouble() ?? 0`. */
function _num(v: unknown): number {
  return typeof v === 'number' ? v : 0;
}

/** The human message out of a Razorpay error (Android sends a JSON string). */
function _razorpayMessage(description: unknown): string | null {
  if (description == null) return null;
  const text = `${description}`;
  try {
    const parsed = JSON.parse(text);
    const msg = parsed?.error?.description ?? parsed?.description;
    if (typeof msg === 'string' && msg.length > 0) return msg;
  } catch {
    // not JSON
  }
  return text.length > 0 ? text : null;
}

function _showSnack(message: string) {
  showSnackBar({ message, durationMs: 2000, floating: true });
}

const _cardShadow: ViewStyle = {
  shadowColor: '#000000',
  shadowOpacity: 0.05,
  shadowRadius: 5,
  shadowOffset: { width: 0, height: 3 },
  elevation: 3,
};

/** The list shows the latest few; "View All" / Transaction History open the rest. */
const _recentCount = 5;

export function WalletScreen() {
  const ref = useProviderRef();
  const insets = useSafeAreaInsets();
  const mountedRef = useRef(true);

  const [loading, setLoading] = useState(true);

  /**
   * The full-screen loader is for the first load only. A pull-to-refresh
   * used to raise it too, swapping the whole page for a spinner and back —
   * the jump, and the lost scroll position. Later loads keep the current
   * content on screen and update it in place.
   */
  const loadedOnceRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  /**
   * Everything below starts empty and is filled from
   * `GET /food/delivery/wallet`. It is never seeded with made-up figures.
   */
  const [pocketBalance, setPocketBalance] = useState(0);
  const [totalEarned, setTotalEarned] = useState(0);
  const [totalWithdrawn, setTotalWithdrawn] = useState(0);
  const [totalBonus, setTotalBonus] = useState(0);
  const [cashInHand, setCashInHand] = useState(0);
  const [minWithdrawal, setMinWithdrawal] = useState(0);

  /** `wallet.transactions` — payment / withdrawal / deposit rows. */
  const [transactions, setTransactions] = useState<Tx[]>([]);

  const [showAllTransactions, setShowAllTransactions] = useState(false);
  const scrollRef = useRef<ScrollView>(null);
  const transactionsYRef = useRef(0);
  const pendingScrollRef = useRef(false);

  /**
   * Depositing collected COD cash back to the company, through Razorpay —
   * the same server flow (deposit order → checkout → verify) the backend
   * already had.
   */
  const [depositing, setDepositing] = useState(false);
  const pendingDepositAmountRef = useRef<number | null>(null);

  // Latest values for callbacks created once (sheets, listeners).
  const latest = useRef({ pocketBalance, minWithdrawal, cashInHand });
  latest.current = { pocketBalance, minWithdrawal, cashInHand };

  const _loadWalletData = useCallback(async () => {
    if (!loadedOnceRef.current) setLoading(true);
    loadedOnceRef.current = true;
    setError(null);
    const result = await ref.read(walletRepositoryProvider).getWallet();
    if (!mountedRef.current) return;
    result.when({
      success: (data: Record<string, any>) => {
        // `getDeliveryPartnerWalletEnhanced` returns pocketBalance /
        // totalEarned / totalWithdrawn / totalBonus / cashInHand. There is no
        // `balance` key.
        const wl = (data['wallet'] as Record<string, any> | undefined) ?? data;
        const n = (key: string) => _num(wl[key]);
        setPocketBalance(n('pocketBalance'));
        setTotalEarned(n('totalEarned'));
        setTotalWithdrawn(n('totalWithdrawn'));
        setTotalBonus(n('totalBonus'));
        setCashInHand(n('cashInHand'));
        setMinWithdrawal(n('deliveryWithdrawalLimit'));
        const list = Array.isArray(wl['transactions']) ? (wl['transactions'] as unknown[]) : [];
        setTransactions(list.filter((e): e is Tx => e != null && typeof e === 'object' && !Array.isArray(e)));
        setLoading(false);
      },
      failure: (e: { message: string }) => {
        setError(e.message);
        setLoading(false);
      },
    });
  }, [ref]);

  useEffect(() => {
    mountedRef.current = true;
    // EVENT_EXTERNAL_WALLET.
    RazorpayCheckout.onExternalWalletSelection(() => {
      if (mountedRef.current) setDepositing(false);
    });
    void _loadWalletData();
    return () => {
      mountedRef.current = false;
    };
  }, [_loadWalletData]);

  // A tab in an IndexedStack is built once and kept, so reload whenever the
  // Wallet tab (nav slot 3) is opened — cash from a delivery that just
  // finished then shows without a pull-to-refresh.
  useListen(mainTabIndexProvider, (previous: number | undefined, next: number) => {
    if (next === 3 && previous !== 3) void _loadWalletData();
  });
  // An incentive was just paid into the pocket.
  useListen(walletRefreshTickProvider, () => void _loadWalletData());

  const _openAllTransactions = () => {
    HapticService.light();
    setShowAllTransactions(true);
    pendingScrollRef.current = true;
    requestAnimationFrame(() => {
      if (!pendingScrollRef.current) return;
      pendingScrollRef.current = false;
      scrollRef.current?.scrollTo({ y: transactionsYRef.current, animated: true });
    });
  };

  const _onDepositSuccess = async (response: {
    razorpay_payment_id?: string;
    razorpay_order_id?: string;
    razorpay_signature?: string;
  }) => {
    const amount = pendingDepositAmountRef.current;
    pendingDepositAmountRef.current = null;
    if (amount == null) {
      if (mountedRef.current) setDepositing(false);
      return;
    }
    const result = await ref.read(walletRepositoryProvider).verifyDeposit({
      razorpayOrderId: response.razorpay_order_id ?? '',
      razorpayPaymentId: response.razorpay_payment_id ?? '',
      razorpaySignature: response.razorpay_signature ?? '',
      amount,
    });
    if (!mountedRef.current) return;
    setDepositing(false);
    result.when({
      success: () => {
        _showSnack(`${rupees(amount)} deposited`);
        void _loadWalletData();
      },
      failure: (e: { message: string }) => _showSnack(e.message),
    });
  };

  const _onDepositError = (response: { description?: unknown }) => {
    pendingDepositAmountRef.current = null;
    if (!mountedRef.current) return;
    setDepositing(false);
    _showSnack(_razorpayMessage(response?.description) ?? 'Payment was not completed');
  };

  const _startDeposit = async (amount: number) => {
    setDepositing(true);
    const result = await ref.read(walletRepositoryProvider).createDepositOrder(amount);
    if (!mountedRef.current) return;
    result.when({
      success: (data: Record<string, any>) => {
        if (data['paymentGateway'] === 'cashfree') {
          void depositWithCashfree(ref.read(walletRepositoryProvider), data['cashfree']).then((r) => {
            if (!mountedRef.current) return;
            setDepositing(false);
            _showSnack(r.message);
            if (r.ok) void _loadWalletData();
          });
          return;
        }
        const razorpay = data['razorpay'] as Record<string, any> | null | undefined;
        const key = razorpay?.['key'] as string | undefined;
        const orderId = razorpay?.['orderId'] as string | undefined;
        if (razorpay == null || key == null || orderId == null) {
          setDepositing(false);
          _showSnack('Unable to start the deposit — payments are not set up');
          return;
        }
        pendingDepositAmountRef.current = amount;
        const auth = ref.read(authControllerProvider);
        const user = auth instanceof AuthAuthenticated ? auth.user : null;
        const prefill: Record<string, string> = {};
        if (user != null && user.name.length > 0) prefill['name'] = user.name;
        if (user?.email != null && user.email.length > 0) prefill['email'] = user.email;
        prefill['contact'] = user?.phone ?? '';
        try {
          RazorpayCheckout.open({
            key,
            order_id: orderId,
            amount: razorpay['amount'],
            currency: razorpay['currency'] ?? 'INR',
            name: AppConstants.brandName,
            description: 'Cash deposit',
            prefill,
          }).then(
            (res) => void _onDepositSuccess(res),
            (err) => _onDepositError(err),
          );
        } catch {
          setDepositing(false);
          pendingDepositAmountRef.current = null;
          _showSnack('Unable to open the payment screen');
        }
      },
      failure: (e: { message: string }) => {
        setDepositing(false);
        _showSnack(e.message);
      },
    });
  };

  const _showDepositDialog = async () => {
    const held = latest.current.cashInHand;
    const amount = await showDialog<number>({
      useDefaultContainer: false,
      builder: (close) => <_DepositDialog cashInHand={held} close={close} />,
    });
    if (amount == null || !mountedRef.current) return;
    await _startDeposit(amount);
  };

  const _withdraw = async (amt: number) => {
    const res = await ref.read(walletRepositoryProvider).withdraw(amt);
    if (!mountedRef.current) return;
    res.when({
      // Re-read the wallet rather than fabricating a local row and
      // decrementing the balance by hand — the backend decides what the new
      // balance and ledger look like.
      success: () => {
        _showSnack('Withdrawal request submitted');
        void _loadWalletData();
      },
      failure: (e: { message: string }) => _showSnack(e.message),
    });
  };

  const _showWithdrawDialog = () => {
    // Left empty, so a rider never withdraws a number the screen made up.
    const { pocketBalance: balance, minWithdrawal: min } = latest.current;
    void showModalBottomSheet({
      isScrollControlled: true,
      borderRadius: r(24),
      builder: (close) => (
        <_WithdrawSheet
          pocketBalance={balance}
          minWithdrawal={min}
          close={close}
          onConfirm={(amt) => {
            close();
            void _withdraw(amt);
          }}
        />
      ),
    });
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await _loadWalletData();
    if (mountedRef.current) setRefreshing(false);
  };

  // ---------------------------------------------------------------- build

  const heroCard = (
    <LinearGradient
      colors={[heroStart, heroEnd]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={{
        width: '100%',
        padding: r(18),
        borderRadius: r(22),
        shadowColor: heroEnd,
        shadowOpacity: 0.3,
        shadowRadius: 7,
        shadowOffset: { width: 0, height: 6 },
        elevation: 7,
      }}
    >
      {/* Top Row: Balance Info & Wallet Graphic */}
      <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
        <View style={{ flex: 1, alignItems: 'flex-start' }}>
          <Text style={{ fontSize: sp(12.5), color: withAlpha(Colors.white, 0.8), fontWeight: '500' }}>
            Wallet Balance
          </Text>
          <View style={{ height: h(4) }} />
          <Text style={{ fontWeight: '900', fontSize: sp(28), color: Colors.white, letterSpacing: -0.5 }}>
            ₹{pocketBalance.toFixed(2)}
          </Text>
          <View style={{ height: h(4) }} />
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text style={{ fontSize: sp(11.5), color: withAlpha(Colors.white, 0.8) }}>Available to withdraw</Text>
            <View style={{ width: w(4) }} />
            <Pressable onPress={() => _showSnack('Available for instant bank withdrawal')}>
              <Icon name="info_outline_rounded" color={Colors.white70} size={sp(15)} />
            </Pressable>
          </View>
          <View style={{ height: h(14) }} />

          {/* Withdraw Now Button */}
          <Pressable
            onPress={() => {
              HapticService.light();
              _showWithdrawDialog();
            }}
            style={{
              backgroundColor: Colors.white,
              paddingHorizontal: w(16),
              paddingVertical: h(8),
              borderRadius: r(20),
              minHeight: 52,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={{ color: heroEnd, fontWeight: '800', fontSize: sp(12.5) }}>Withdraw Now</Text>
            <View style={{ width: w(4) }} />
            <Icon name="chevron_right_rounded" color={heroEnd} size={sp(18)} />
          </Pressable>
        </View>

        {/* Wallet Graphic Illustration */}
        <View style={{ width: r(95), height: r(85), justifyContent: 'center', alignItems: 'flex-end' }}>
          <View
            style={{
              position: 'absolute',
              left: 0,
              bottom: h(4),
              width: r(24),
              height: r(24),
              borderRadius: r(12),
              backgroundColor: '#FFB300',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="currency_rupee_rounded" color={Colors.white} size={sp(14)} />
          </View>
          <View
            style={{
              position: 'absolute',
              left: w(14),
              bottom: 0,
              width: r(20),
              height: r(20),
              borderRadius: r(10),
              backgroundColor: '#FFC107',
            }}
          />
          <View
            style={{
              width: r(70),
              height: r(60),
              backgroundColor: walletBody,
              borderRadius: r(16),
              shadowColor: '#000000',
              shadowOpacity: 0.2,
              shadowRadius: 4,
              shadowOffset: { width: 0, height: 4 },
              elevation: 4,
              justifyContent: 'center',
              alignItems: 'flex-end',
            }}
          >
            <View
              style={{
                position: 'absolute',
                top: h(6),
                left: w(10),
                right: w(10),
                height: h(20),
                backgroundColor: walletFlap,
                borderRadius: r(4),
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon name="attach_money_rounded" color={walletGlyph} size={sp(14)} />
            </View>
            <View
              style={{
                width: r(14),
                height: r(14),
                marginRight: w(10),
                borderRadius: r(7),
                backgroundColor: '#FFD54F',
              }}
            />
          </View>
        </View>
      </View>

      <View style={{ height: h(16) }} />
      <View style={{ height: 1, backgroundColor: withAlpha(Colors.white, 0.15) }} />
      <View style={{ height: h(14) }} />

      {/* Bottom Two Cards Row (Total Earnings & Total Withdrawn) */}
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Pressable
          style={{ flex: 1 }}
          onPress={() => {
            HapticService.light();
            void router.push('/earnings');
          }}
        >
          <_HeroStat icon="account_balance_wallet_outlined" label="Total Earnings" amount={totalEarned} />
        </Pressable>

        <View style={{ width: w(1), height: h(40), backgroundColor: withAlpha(Colors.white, 0.15) }} />
        <View style={{ width: w(12) }} />

        <Pressable style={{ flex: 1 }} onPress={() => _showSnack(`Total payouts: ₹${totalWithdrawn.toFixed(2)}`)}>
          <_HeroStat icon="outbox_rounded" label="Total Withdrawn" amount={totalWithdrawn} />
        </Pressable>
      </View>
    </LinearGradient>
  );

  const cashInHandCard = (
    <View
      style={{
        width: '100%',
        padding: r(16),
        backgroundColor: '#FFF3E0',
        borderRadius: r(20),
        borderWidth: 1,
        borderColor: '#FFCC80',
        flexDirection: 'row',
        alignItems: 'center',
      }}
    >
      <Icon name="payments_outlined" color="#F57C00" size={sp(24)} />
      <View style={{ width: w(12) }} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: sp(11.5), color: grey700 }}>Cash in hand</Text>
        <View style={{ height: h(2) }} />
        <Text style={{ fontWeight: '900', fontSize: sp(18), color: '#E65100' }}>₹{cashInHand.toFixed(2)}</Text>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Text style={{ fontSize: sp(10), color: grey600, textAlign: 'right' }}>
          {'COD collected,\nnot yet deposited'}
        </Text>
        <View style={{ height: h(8) }} />
        <Pressable
          disabled={depositing}
          onPress={() => void _showDepositDialog()}
          style={{
            backgroundColor: depositing ? AppTheme.lightTheme.elevatedButtonTheme.disabledBackgroundColor : '#F57C00',
            paddingHorizontal: w(14),
            paddingVertical: h(8),
            borderRadius: r(12),
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {depositing ? (
            <View style={{ width: w(14), height: w(14), alignItems: 'center', justifyContent: 'center' }}>
              <ActivityIndicator size="small" color={Colors.white} />
            </View>
          ) : (
            <Text style={{ fontSize: sp(12), fontWeight: '800', color: Colors.white }}>Deposit</Text>
          )}
        </Pressable>
      </View>
    </View>
  );

  const quickActionsCard = (
    <View
      style={[
        {
          width: '100%',
          padding: r(14),
          backgroundColor: Colors.white,
          borderRadius: r(20),
          flexDirection: 'row',
          justifyContent: 'space-around',
          alignItems: 'flex-start',
        },
        _cardShadow,
      ]}
    >
      <_QuickActionItem
        icon="account_balance_rounded"
        title="Withdraw"
        subtitle="To Bank Account"
        onTap={_showWithdrawDialog}
      />
      <_QuickActionItem
        icon="access_time_rounded"
        title={'Transaction\nHistory'}
        subtitle="View all"
        onTap={_openAllTransactions}
      />
      <_QuickActionItem
        icon="percent_rounded"
        title={'Earnings\nBreakdown'}
        subtitle="Details"
        onTap={() => void router.push('/earnings')}
      />
      <_QuickActionItem
        icon="card_giftcard_rounded"
        title="Incentives"
        subtitle="View all"
        // The incentive offers live on the Earnings tab, not Refer & Earn.
        onTap={() => ref.read(mainTabIndexProvider.notifier).setIndex(1)}
      />
    </View>
  );

  const shown = showAllTransactions ? transactions : transactions.slice(0, _recentCount);
  const recentTransactionsCard = (
    <View
      onLayout={(e) => {
        transactionsYRef.current = e.nativeEvent.layout.y;
      }}
      style={[{ width: '100%', padding: r(16), backgroundColor: Colors.white, borderRadius: r(20) }, _cardShadow]}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={{ fontWeight: '800', fontSize: sp(15), color: black87 }}>Recent Transactions</Text>
        <Pressable
          onPress={() => {
            if (showAllTransactions) {
              HapticService.light();
              setShowAllTransactions(false);
            } else {
              _openAllTransactions();
            }
          }}
          style={{ flexDirection: 'row', alignItems: 'center' }}
        >
          <Text style={{ color: AppColors.primaryDark, fontWeight: '700', fontSize: sp(12) }}>
            {showAllTransactions ? 'Show less' : 'View All'}
          </Text>
          <Icon name="chevron_right_rounded" color={AppColors.primaryDark} size={sp(16)} />
        </Pressable>
      </View>
      <View style={{ height: h(12) }} />

      {transactions.length === 0 ? (
        <View style={{ paddingVertical: h(20), alignItems: 'center' }}>
          <Text style={{ fontSize: sp(12), color: grey500 }}>No transactions yet</Text>
        </View>
      ) : (
        shown.map((tx, index) => (
          <React.Fragment key={index}>
            {index > 0 ? (
              <View style={{ height: h(18), justifyContent: 'center' }}>
                <View style={{ height: 1, backgroundColor: grey100 }} />
              </View>
            ) : null}
            <_TransactionRow tx={tx} />
          </React.Fragment>
        ))
      )}
    </View>
  );

  const overviewCard = (
    <View
      style={[{ width: '100%', padding: r(16), backgroundColor: Colors.white, borderRadius: r(20) }, _cardShadow]}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={{ fontWeight: '800', fontSize: sp(13.5), color: AppColors.primaryDark }}>Wallet Overview</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text style={{ fontSize: sp(11), color: grey600, fontWeight: '600' }}>All time</Text>
          <View style={{ width: w(4) }} />
          <Icon name="calendar_today_rounded" color={AppColors.primaryDark} size={sp(14)} />
        </View>
      </View>
      <View style={{ height: h(14) }} />

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <_OverviewColumn
          icon="account_balance_wallet_outlined"
          amount={`₹${totalEarned.toFixed(2)}`}
          label="Total Earnings"
        />
        <View style={{ width: w(1), height: h(35), backgroundColor: grey200 }} />
        <_OverviewColumn icon="percent_rounded" amount={`₹${totalBonus.toFixed(2)}`} label="Total Incentives" />
        <View style={{ width: w(1), height: h(35), backgroundColor: grey200 }} />
        <_OverviewColumn
          icon="account_balance_rounded"
          amount={`₹${totalWithdrawn.toFixed(2)}`}
          label="Total Withdrawn"
        />
        <View style={{ width: w(1), height: h(35), backgroundColor: grey200 }} />
        <_OverviewColumn
          icon="currency_rupee_rounded"
          amount={`₹${pocketBalance.toFixed(2)}`}
          label="Current Balance"
        />
      </View>
    </View>
  );

  const errorState = (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ padding: r(24), alignItems: 'center' }}>
        <Icon name="error_outline_rounded" size={sp(44)} color={grey400} />
        <View style={{ height: h(12) }} />
        <Text
          // A server error can run to hundreds of lines; unbounded it pushes
          // the retry button off the screen.
          numberOfLines={6}
          style={{ fontSize: sp(13), color: grey700, textAlign: 'center' }}
        >
          {error ?? 'Something went wrong'}
        </Text>
        <View style={{ height: h(16) }} />
        <_ElevatedButton label="Retry" onPress={() => void _loadWalletData()} />
      </View>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: '#F4F7F6', paddingTop: insets.top, paddingBottom: insets.bottom }}>
      {/* 1. Top Bar Header */}
      <View
        style={{ paddingHorizontal: w(16), paddingVertical: h(10), flexDirection: 'row', alignItems: 'center' }}
      >
        <Pressable
          onPress={() => {
            HapticService.light();
            if (router.canPop()) {
              router.pop();
            } else {
              // On the Wallet tab there is nothing to pop.
              ref.read(mainTabIndexProvider.notifier).setIndex(0);
            }
          }}
          style={{
            width: r(38),
            height: r(38),
            borderRadius: r(19),
            backgroundColor: Colors.white,
            borderWidth: 1,
            borderColor: grey300,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="arrow_back_rounded" color={black87} size={sp(20)} />
        </Pressable>
        <View style={{ width: w(12) }} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: '900', fontSize: sp(22), color: black87, lineHeight: sp(22) * 1.1 }}>
            My Wallet
          </Text>
          <View style={{ height: h(2) }} />
          <Text style={{ fontSize: sp(12), color: grey600 }}>Manage your earnings and transactions</Text>
        </View>
        {/* Help Action Button */}
        <Pressable
          onPress={() => {
            HapticService.light();
            void router.push('/help');
          }}
          style={{ alignItems: 'center' }}
        >
          <View
            style={{
              width: r(36),
              height: r(36),
              borderRadius: r(18),
              backgroundColor: Colors.white,
              borderWidth: 1,
              borderColor: grey300,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="help_outline_rounded" color={black87} size={sp(20)} />
          </View>
          <View style={{ height: h(2) }} />
          <Text style={{ fontSize: sp(10), fontWeight: '600', color: grey700 }}>Help</Text>
        </Pressable>
      </View>

      {/* 2. Scrollable Body Content */}
      <View style={{ flex: 1 }}>
        {loading ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <ActivityIndicator size="large" color={AppColors.primary} />
          </View>
        ) : error != null ? (
          errorState
        ) : (
          <ScrollView
            ref={scrollRef}
            contentContainerStyle={{
              paddingTop: h(6),
              paddingHorizontal: w(16),
              paddingBottom: h(40),
            }}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => void onRefresh()}
                colors={[AppColors.primary]}
                tintColor={AppColors.primary}
              />
            }
          >
            {/* Main Hero Wallet Card */}
            {heroCard}

            {/* Cash the rider is holding and owes back. Real figure from the
                wallet endpoint; hidden when there is none. */}
            {cashInHand > 0 ? (
              <>
                <View style={{ height: h(14) }} />
                {cashInHandCard}
              </>
            ) : null}

            <View style={{ height: h(14) }} />

            {/* Quick Actions 4-Grid Card */}
            {quickActionsCard}

            <View style={{ height: h(14) }} />

            {/* Recent Transactions Card */}
            {recentTransactionsCard}

            <View style={{ height: h(14) }} />

            {/* Wallet Overview Card */}
            {overviewCard}

            <View style={{ height: h(16) }} />
          </ScrollView>
        )}
      </View>
    </View>
  );
}

// ------------------------------------------------------------------ parts

function _HeroStat({ icon, label, amount }: { icon: string; label: string; amount: number }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <View style={{ padding: r(10), borderRadius: 999, backgroundColor: withAlpha(Colors.white, 0.15) }}>
        <Icon name={icon} color={Colors.white} size={sp(20)} />
      </View>
      <View style={{ width: w(10) }} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: sp(11), color: withAlpha(Colors.white, 0.75) }}>{label}</Text>
        <View style={{ height: h(2) }} />
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text
            numberOfLines={1}
            style={{ flexShrink: 1, fontWeight: '900', fontSize: sp(14), color: Colors.white }}
          >
            ₹{amount.toFixed(2)}
          </Text>
          <Icon name="chevron_right_rounded" color={Colors.white70} size={sp(16)} />
        </View>
        <Text style={{ fontSize: sp(10), color: withAlpha(Colors.white, 0.65) }}>All Time</Text>
      </View>
    </View>
  );
}

function _QuickActionItem({
  icon,
  title,
  subtitle,
  onTap,
}: {
  icon: string;
  title: string;
  subtitle: string;
  onTap: () => void;
}) {
  return (
    <Pressable
      style={{ flex: 1, alignItems: 'center' }}
      onPress={() => {
        HapticService.light();
        onTap();
      }}
    >
      <View style={{ padding: r(12), borderRadius: 999, backgroundColor: AppColors.primaryLight }}>
        <Icon name={icon} color={AppColors.primaryDark} size={sp(22)} />
      </View>
      <View style={{ height: h(8) }} />
      <Text
        numberOfLines={2}
        style={{
          textAlign: 'center',
          fontWeight: '800',
          fontSize: sp(11.5),
          color: black87,
          lineHeight: sp(11.5) * 1.2,
        }}
      >
        {title}
      </Text>
      <View style={{ height: h(2) }} />
      <Text numberOfLines={1} style={{ textAlign: 'center', fontSize: sp(10), color: grey500 }}>
        {subtitle}
      </Text>
    </Pressable>
  );
}

function _TransactionRow({ tx }: { tx: Tx }) {
  const isCredit = _isCredit(tx);
  const amount = typeof tx['amount'] === 'number' ? (tx['amount'] as number) : 0;
  // The tip inside this payment, as stored by the server. Read, never derived
  // as amount - deliveryAmount; absent on older servers, which is simply no tip.
  const tip = typeof tx['tipAmount'] === 'number' ? (tx['tipAmount'] as number) : 0;
  const statusStyle = _txStatusStyle(tx);
  const description = (tx['description'] ?? '').toString();
  const subtitle = [description.length > 0 ? description : '', _txDate(tx)].filter((e) => e.length > 0).join(' • ');
  const status = (tx['status'] ?? '').toString();

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <View style={{ padding: r(10), borderRadius: 999, backgroundColor: AppColors.primaryLight }}>
        <Icon name={_txIcon(tx)} color={AppColors.primaryDark} size={sp(18)} />
      </View>
      <View style={{ width: w(12) }} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontWeight: '800', fontSize: sp(13.5), color: black87 }}>{_txTitle(tx)}</Text>
        <View style={{ height: h(2) }} />
        <Text numberOfLines={1} style={{ fontSize: sp(10.5), color: grey500 }}>
          {subtitle}
        </Text>
      </View>
      <View style={{ width: w(8) }} />
      <View style={{ alignItems: 'flex-end' }}>
        <Text style={{ fontWeight: '900', fontSize: sp(14), color: isCredit ? AppColors.primaryDark : black87 }}>
          {`${isCredit ? '+' : '-'} ₹${Math.abs(amount).toFixed(2)}`}
        </Text>
        {/* A customer chose to give this; worth saying so on the order it
            came from. Only when there is one. */}
        {tip > 0 ? (
          <>
            <View style={{ height: h(2) }} />
            <Text style={{ fontSize: sp(10.5), fontWeight: '700', color: green700 }}>
              incl. ₹{tip.toFixed(tip % 1 === 0 ? 0 : 2)} tip
            </Text>
          </>
        ) : null}
        {/* Only shown when the server actually stated one, so a missing
            status is never labelled as settled money. */}
        {status.length > 0 ? (
          <>
            <View style={{ height: h(3) }} />
            <View
              style={{
                paddingHorizontal: w(8),
                paddingVertical: h(2),
                backgroundColor: statusStyle.bg,
                borderRadius: r(6),
              }}
            >
              <Text style={{ fontSize: sp(9.5), fontWeight: '800', color: statusStyle.fg }}>{status}</Text>
            </View>
          </>
        ) : null}
      </View>
    </View>
  );
}

function _OverviewColumn({ icon, amount, label }: { icon: string; amount: string; label: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <Icon name={icon} color={AppColors.primaryDark} size={sp(18)} />
      <View style={{ height: h(4) }} />
      <Text numberOfLines={1} style={{ fontWeight: '900', fontSize: sp(12.5), color: black87 }}>
        {amount}
      </Text>
      <View style={{ height: h(2) }} />
      <Text numberOfLines={1} style={{ textAlign: 'center', fontSize: sp(9.5), color: grey500 }}>
        {label}
      </Text>
    </View>
  );
}

/** ElevatedButton with the app theme (brand fill, radius 16, min height 52). */
function _ElevatedButton({
  label,
  onPress,
  style,
  textStyle,
}: {
  label: string;
  onPress: () => void;
  style?: ViewStyle;
  textStyle?: TextStyle;
}) {
  const t = AppTheme.lightTheme.elevatedButtonTheme;
  return (
    <Pressable
      onPress={onPress}
      style={[
        {
          backgroundColor: t.backgroundColor,
          minHeight: t.minHeight,
          borderRadius: t.borderRadius,
          paddingHorizontal: 24,
          alignItems: 'center',
          justifyContent: 'center',
        },
        style,
      ]}
    >
      <Text style={[t.textStyle, { color: t.foregroundColor }, textStyle]}>{label}</Text>
    </Pressable>
  );
}

/** An outlined input with a floating label (InputDecoration labelText). */
function _LabeledInput({
  label,
  value,
  onChangeText,
  autoFocus,
  keyboardType,
  prefixText,
  prefixIcon,
  helperText,
  errorText,
  borderRadius,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  autoFocus?: boolean;
  keyboardType: 'decimal-pad' | 'number-pad';
  prefixText?: string;
  prefixIcon?: React.ReactNode;
  helperText?: string;
  errorText?: string | null;
  borderRadius: number;
}) {
  const c = useAppPalette();
  const [focused, setFocused] = useState(false);
  const floating = focused || value.length > 0;
  const borderColor = errorText ? AppColors.error : focused ? AppColors.primary : c.border;
  return (
    <View>
      <View
        style={{
          borderWidth: focused ? 1.6 : 1,
          borderColor,
          borderRadius,
          backgroundColor: c.surfaceVariant,
          paddingHorizontal: 16,
          paddingTop: 18,
          paddingBottom: 8,
          flexDirection: 'row',
          alignItems: 'center',
        }}
      >
        {prefixIcon ? <View style={{ marginRight: 12 }}>{prefixIcon}</View> : null}
        <View style={{ flex: 1 }}>
          <Text
            style={{
              position: 'absolute',
              top: floating ? -12 : 4,
              fontSize: floating ? 12 : 15,
              color: errorText ? AppColors.error : focused ? AppColors.primary : c.textSecondary,
            }}
          >
            {label}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            {prefixText && floating ? <Text style={{ fontSize: 15, color: c.textPrimary }}>{prefixText}</Text> : null}
            <TextInput
              value={value}
              onChangeText={onChangeText}
              autoFocus={autoFocus}
              keyboardType={keyboardType}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              style={{ flex: 1, fontSize: 15, color: c.textPrimary, paddingVertical: 4 }}
            />
          </View>
        </View>
      </View>
      {errorText || helperText ? (
        <Text
          style={{
            marginTop: 4,
            marginHorizontal: 16,
            fontSize: 12,
            color: errorText ? AppColors.error : c.textSecondary,
          }}
        >
          {errorText ?? helperText}
        </Text>
      ) : null}
    </View>
  );
}

function _DepositDialog({ cashInHand, close }: { cashInHand: number; close: (v?: number) => void }) {
  const c = useAppPalette();
  const t = AppTheme.lightTheme;
  const [text, setText] = useState(cashInHand.toFixed(0));
  const [errorText, setErrorText] = useState<string | null>(null);

  const validator = (value: string): string | null => {
    const amt = _tryParseDouble(value);
    if (amt == null || amt <= 0) return 'Enter a valid amount';
    if (amt > cashInHand + 0.001) return `You hold ₹${cashInHand.toFixed(2)} in cash`;
    return null;
  };

  return (
    // AlertDialog (dialogTheme: surface, radius 28, elevation 8).
    <View
      style={{
        marginHorizontal: 40,
        backgroundColor: c.surface,
        borderRadius: t.dialogTheme.borderRadius,
        padding: 24,
        elevation: 8,
        shadowColor: '#000',
        shadowOpacity: 0.2,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 4 },
      }}
    >
      <Text style={{ ...t.dialogTheme.titleTextStyle, color: c.textPrimary, marginBottom: 16 }}>Deposit cash</Text>
      <_LabeledInput
        label="Amount"
        value={text}
        onChangeText={(v) => {
          setText(v);
          if (errorText != null) setErrorText(validator(v));
        }}
        autoFocus
        keyboardType="decimal-pad"
        prefixText="₹ "
        helperText={`Cash in hand: ₹${cashInHand.toFixed(2)}`}
        errorText={errorText}
        borderRadius={AppTheme.radiusMedium}
      />
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', marginTop: 24 }}>
        <Pressable onPress={() => close()} style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
          <Text style={{ color: AppColors.primaryDark, fontWeight: '700' }}>Cancel</Text>
        </Pressable>
        <View style={{ width: 8 }} />
        <_ElevatedButton
          label="Pay now"
          onPress={() => {
            const err = validator(text);
            setErrorText(err);
            if (err == null) close(Number(text.trim()));
          }}
        />
      </View>
    </View>
  );
}

function _WithdrawSheet({
  pocketBalance,
  minWithdrawal,
  close,
  onConfirm,
}: {
  pocketBalance: number;
  minWithdrawal: number;
  close: () => void;
  onConfirm: (amt: number) => void;
}) {
  const c = useAppPalette();
  const [text, setText] = useState('');
  return (
    <View style={{ paddingTop: h(20), paddingHorizontal: w(20), paddingBottom: h(20) }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={{ fontWeight: '900', fontSize: sp(18) }}>Withdraw Funds</Text>
        <Pressable
          onPress={() => close()}
          style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon name="close_rounded" color={c.textPrimary} />
        </Pressable>
      </View>
      <View style={{ height: h(8) }} />
      <Text style={{ fontSize: sp(12), color: grey600 }}>
        {`Available: ₹${pocketBalance.toFixed(2)}`}
        {minWithdrawal > 0 ? ` · Min: ${rupees(minWithdrawal)}` : ''}
      </Text>
      <View style={{ height: h(16) }} />
      <_LabeledInput
        label="Withdrawal Amount"
        value={text}
        onChangeText={setText}
        keyboardType="number-pad"
        prefixIcon={<Icon name="currency_rupee_rounded" color={AppColors.primaryDark} />}
        borderRadius={r(12)}
      />
      <View style={{ height: h(20) }} />
      <_ElevatedButton
        label="Confirm Withdrawal"
        style={{ width: '100%', height: h(48), minHeight: h(48), backgroundColor: AppColors.primaryDark, borderRadius: r(12) }}
        textStyle={{ color: Colors.white, fontWeight: '800', fontSize: sp(14) }}
        onPress={() => {
          const amt = _tryParseDouble(text);
          if (amt == null || amt <= 0) {
            _showSnack('Please enter a valid amount');
            return;
          }
          if (amt > pocketBalance) {
            _showSnack('Amount exceeds your available balance');
            return;
          }
          if (minWithdrawal > 0 && amt < minWithdrawal) {
            _showSnack(`Minimum withdrawal is ${rupees(minWithdrawal)}`);
            return;
          }
          onConfirm(amt);
        }}
      />
    </View>
  );
}
