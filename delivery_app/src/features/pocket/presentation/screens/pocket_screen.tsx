import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, View, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Defs, LinearGradient as SvgLinearGradient, Path, Stop } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text, TextInput } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { h, r, sp, w } from '../../../../ui/screen_util';
import { showDialog, showSnackBar, useOverlayClose } from '../../../../ui/overlay';
import { router } from '../../../../ui/router';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { useListen, useProviderRef, useWatch } from '../../../../core/state/riverpod';
import { AppConstants } from '../../../../core/constants/app_constants';
import type { AppError, Result } from '../../../../core/error/result';
import { SoundService } from '../../../../core/services/sound_service';
import { AppColors, useAppPalette } from '../../../../core/theme/app_colors';
import { authControllerProvider } from '../../../auth/application/auth_controller';
import { AuthAuthenticated } from '../../../auth/application/auth_state';
import { mainTabIndexProvider } from '../../../main/presentation/screens/main_screen';
import { walletRepositoryProvider } from '../../../wallet/data/wallet_repository';
import { depositWithCashfree } from '../../../../core/payment/cashfree_deposit';
import { walletRefreshTickProvider } from '../../../wallet/application/earning_addons_controller';
import { rupees } from '../../../../core/utils/money';

interface RazorpaySuccess {
  razorpay_payment_id?: string;
  razorpay_order_id?: string;
  razorpay_signature?: string;
}
interface RazorpayCheckoutModule {
  open(options: Record<string, any>): Promise<RazorpaySuccess>;
  onExternalWalletSelection(cb: (data: any) => void): void;
}
// eslint-disable-next-line @typescript-eslint/no-var-requires
const RazorpayCheckout: RazorpayCheckoutModule = require('react-native-razorpay').default;

/** The human message out of a Razorpay error (Android sends a JSON string). */
function _razorpayErrorMessage(description: unknown): string | null {
  if (description == null) return null;
  const text = `${description}`;
  try {
    const parsed = JSON.parse(text);
    const msg = parsed?.error?.description ?? parsed?.description;
    if (typeof msg === 'string' && msg.length > 0) return msg;
  } catch (_) {}
  return text.length > 0 ? text : null;
}

type Json = Record<string, any>;

const _num = (v: unknown): number | null => (typeof v === 'number' ? v : null);

export function PocketScreen() {
  const _onlineGreen = AppColors.online;
  const ref = useProviderRef();
  const insets = useSafeAreaInsets();
  const mountedRef = useRef(true);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [withdrawing, setWithdrawing] = useState(false);
  const [depositing, setDepositing] = useState(false);
  const pendingDepositAmount = useRef<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const [wallet, setWallet] = useState<Json | null>(null);
  const [pocketData, setPocketData] = useState<Json | null>(null);
  const [cashLimit, setCashLimit] = useState<Json | null>(null);
  const [todayEarnings, setTodayEarnings] = useState<Json | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);

    const repo = ref.read(walletRepositoryProvider);
    const results: Result<Json, AppError>[] = await Promise.all([
      repo.getWallet(),
      repo.getPocketDetails(),
      repo.getCashLimit(),
      repo.getEarnings({ period: 'today' }),
    ]);

    let nextWallet: Json | null = null;
    let nextPocket: Json | null = null;
    let nextCashLimit: Json | null = null;
    let nextToday: Json | null = null;
    let err: string | null = null;

    results[0].when({
      success: (data: Json) => {
        nextWallet = (data['wallet'] as Json | undefined) ?? data;
      },
      failure: (e: AppError) => {
        err = e.message;
      },
    });
    results[1].when({
      success: (data: Json) => {
        nextPocket = data;
      },
      failure: (e: AppError) => {
        err ??= e.message;
      },
    });
    results[2].when({
      success: (data: Json) => {
        nextCashLimit = data;
      },
      failure: () => {},
    });
    results[3].when({
      success: (data: Json) => {
        nextToday = (data['summary'] as Json | undefined) ?? data;
      },
      failure: () => {},
    });

    if (!mountedRef.current) return;
    setWallet(nextWallet);
    setPocketData(nextPocket);
    setCashLimit(nextCashLimit);
    setTodayEarnings(nextToday);
    setError(err);
    setLoading(false);
  }, [ref]);

  useEffect(() => {
    mountedRef.current = true;
    void loadAll();
    return () => {
      mountedRef.current = false;
      // RN: the native module drops its listeners once a sheet settles.
    };
  }, [loadAll]);

  // The tab shell keeps this screen alive across tab switches, so the mount
  // effect only fires once at app start. Reload wallet data whenever this tab
  // becomes active so earnings from a just-completed delivery show up without
  // a manual pull-to-refresh.
  // Wallet is nav slot 3 (MainScreen) — this checked 1 (Earnings), so the
  // wallet tab never refreshed and showed a stale balance.
  useListen(mainTabIndexProvider, (previous, next) => {
    if (next === 3 && previous !== 3) void loadAll();
  });
  // An incentive was just paid: the balance changed.
  useListen(walletRefreshTickProvider, () => void loadAll());

  const showSnack = (message: string) => {
    if (!mountedRef.current) return;
    showSnackBar({ message });
  };

  /**
   * A payout needs somewhere to go: the server copies the profile's bank
   * account / UPI onto the request and an empty one cannot be paid. Asks the
   * rider to add them first and opens Bank Details.
   */
  const ensurePayoutDetails = async (): Promise<boolean> => {
    const auth = ref.read(authControllerProvider);
    const u = auth instanceof AuthAuthenticated ? auth.user : null;
    const filled = (v: string | null | undefined) => v != null && v.trim().length > 0;
    if ((filled(u?.bankAccountNumber) && filled(u?.bankIfscCode)) || filled(u?.upiId)) return true;
    const go = await showDialog<boolean>({
      builder: (close) => <_BankRequiredDialog close={close} />,
    });
    if (go === true) void router.push('/driver-details', 'bank');
    return false;
  };

  const showWithdrawDialog = async () => {
    if (!(await ensurePayoutDetails())) return;
    const pocketBalance = _num(wallet?.['pocketBalance']) ?? 0;
    const minWithdraw = _num(cashLimit?.['deliveryWithdrawalLimit']) ?? 0;

    const amount = await showDialog<number>({
      builder: () => (
        <_AmountDialog
          title="Withdraw to bank"
          helperText={`Available: ${rupees(pocketBalance)} · Min: ${rupees(minWithdraw)}`}
          confirmLabel="Withdraw"
          validator={(amt) => {
            if (amt == null || amt <= 0) return 'Enter a valid amount';
            if (amt < minWithdraw) return `Minimum withdrawal is ${rupees(minWithdraw)}`;
            if (amt > pocketBalance) return 'Amount exceeds available balance';
            return null;
          }}
        />
      ),
    });

    if (amount == null) return;

    setWithdrawing(true);
    const result = await ref.read(walletRepositoryProvider).withdraw(amount);
    if (!mountedRef.current) return;
    setWithdrawing(false);
    result.when({
      success: () => {
        showSnack('Withdrawal request submitted');
        // Show the new balance at once; loadAll then brings the server's
        // figures and the request in the history list.
        setWallet((w) =>
          w == null
            ? w
            : {
                ...w,
                pocketBalance: Math.max(0, (_num(w['pocketBalance']) ?? 0) - amount),
                pendingWithdrawals: (_num(w['pendingWithdrawals']) ?? 0) + amount,
              },
        );
        void loadAll();
      },
      failure: (e: AppError) => showSnack(e.message),
    });
  };

  const showDepositDialog = async () => {
    const cashInHand = _num(wallet?.['cashInHand']) ?? 0;
    if (cashInHand <= 0) {
      showSnack('No cash in hand to deposit');
      return;
    }

    const amount = await showDialog<number>({
      builder: () => (
        <_AmountDialog
          title="Deposit cash to company"
          helperText={`Cash in hand: ${rupees(cashInHand)}`}
          confirmLabel="Deposit"
          validator={(amt) => {
            if (amt == null || amt <= 0) return 'Enter a valid amount';
            if (amt > cashInHand) return 'Amount exceeds cash in hand';
            return null;
          }}
        />
      ),
    });

    if (amount == null) return;
    await startDeposit(amount);
  };

  const onDepositSuccess = async (response: RazorpaySuccess) => {
    const amount = pendingDepositAmount.current;
    if (amount == null) {
      setDepositing(false);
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
    pendingDepositAmount.current = null;
    result.when({
      success: () => {
        showSnack('Cash deposited successfully');
        void loadAll();
      },
      failure: (e: AppError) => showSnack(e.message),
    });
  };

  const onDepositError = (response: { description?: unknown } | null | undefined) => {
    if (!mountedRef.current) return;
    setDepositing(false);
    pendingDepositAmount.current = null;
    const message = _razorpayErrorMessage(response?.description);
    showSnack(message != null && message.length > 0 ? message : 'Payment failed');
  };

  const onDepositExternalWallet = () => {
    if (!mountedRef.current) return;
    setDepositing(false);
  };

  const startDeposit = async (amount: number) => {
    setDepositing(true);
    const result = await ref.read(walletRepositoryProvider).createDepositOrder(amount);
    if (!mountedRef.current) return;
    result.when({
      success: (data: Json) => {
        if (data['paymentGateway'] === 'cashfree') {
          void depositWithCashfree(ref.read(walletRepositoryProvider), data['cashfree'] as Json | undefined).then((r) => {
            if (!mountedRef.current) return;
            setDepositing(false);
            showSnack(r.message);
            if (r.ok) void loadAll();
          });
          return;
        }
        const razorpay = data['razorpay'] as Json | undefined;
        const key = razorpay?.['key'] as string | undefined;
        const orderId = razorpay?.['orderId'] as string | undefined;
        if (razorpay == null || key == null || orderId == null) {
          setDepositing(false);
          showSnack('Unable to start deposit — payment gateway not configured');
          return;
        }

        pendingDepositAmount.current = amount;
        const authState = ref.read(authControllerProvider);
        const user = authState instanceof AuthAuthenticated ? authState.user : null;
        const prefill: Json = {};
        if (user?.name != null) prefill['name'] = user.name;
        if (user?.email != null && user.email.length > 0) prefill['email'] = user.email;
        prefill['contact'] = user?.phone ?? '';
        const options: Json = {
          key,
          order_id: orderId,
          amount: razorpay['amount'],
          currency: razorpay['currency'] ?? 'INR',
          name: AppConstants.title,
          description: 'Cash deposit to company',
          prefill,
        };
        try {
          RazorpayCheckout.onExternalWalletSelection(() => onDepositExternalWallet());
          RazorpayCheckout.open(options).then(
            (res) => void onDepositSuccess(res ?? {}),
            (err: any) => onDepositError(err),
          );
        } catch (e) {
          setDepositing(false);
          pendingDepositAmount.current = null;
          showSnack('Unable to open payment gateway');
        }
      },
      failure: (e: AppError) => {
        setDepositing(false);
        showSnack(e.message);
      },
    });
  };

  const c = useAppPalette();
  const isDarkMode = c.isDark;
  const textColor = c.textPrimary;
  const subTextColor = isDarkMode ? Colors.grey400 : Colors.grey600;

  const authState = useWatch(authControllerProvider);
  const user = authState instanceof AuthAuthenticated ? authState.user : null;

  // ---------------------------------------------------------------- cards
  const buildStatCard = (p: {
    icon: string;
    label: string;
    value: string;
    footer: string;
    footerColor: string;
    valueColor?: string;
  }) => (
    <View style={{ width: '100%', padding: r(18), backgroundColor: c.surface, borderRadius: r(24) }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Icon name={p.icon} size={sp(16)} color={subTextColor} />
        <View style={{ width: w(6) }} />
        <Text numberOfLines={1} style={{ flex: 1, fontSize: sp(12), color: subTextColor, fontWeight: '600' }}>
          {p.label}
        </Text>
      </View>
      <View style={{ height: h(12) }} />
      <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontWeight: '900', fontSize: sp(22), color: p.valueColor ?? textColor }}>
        {p.value}
      </Text>
      <View style={{ height: h(4) }} />
      <Text numberOfLines={1} style={{ fontSize: sp(11), color: p.footerColor, fontWeight: '600' }}>{p.footer}</Text>
    </View>
  );

  const buildRatingCard = () => {
    const rating = user?.rating ?? null;
    const totalRatings = user?.totalRatings ?? 0;
    return buildStatCard({
      icon: 'star_rounded',
      label: 'Rating',
      value: rating != null ? rating.toFixed(2) : '—',
      footer: totalRatings > 0 ? `${totalRatings} ratings` : 'No ratings yet',
      footerColor: AppColors.primaryDark,
      valueColor: AppColors.primaryDark,
    });
  };

  const buildWeeklyEarningsCard = () => {
    const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const summary = pocketData?.['summary'] as Json | undefined;
    const totalEarning = _num(summary?.['totalEarning']) ?? 0;
    const totalBonus = _num(summary?.['totalBonus']) ?? 0;
    const grandTotal = _num(summary?.['grandTotal']) ?? 0;
    const trips = (pocketData?.['trips'] as unknown[] | undefined) ?? [];

    const perDay = new Map<number, number>();
    for (const trip of trips) {
      if (trip == null || typeof trip !== 'object' || Array.isArray(trip)) continue;
      const t = trip as Json;
      const dateStr = (t['date'] as string | undefined) ?? (t['createdAt'] as string | undefined);
      // JS Date getters are local time already: the API sends UTC, so a trip
      // completed at 00:30 IST would otherwise be counted against the
      // previous weekday.
      const dt = dateStr != null ? new Date(dateStr) : null;
      if (dt == null || isNaN(dt.getTime())) continue;
      const weekday = dt.getDay() === 0 ? 7 : dt.getDay();
      const amt = _num(t['earningAmount']) ?? _num(t['deliveryEarning']) ?? _num(t['amount']) ?? 0;
      perDay.set(weekday, (perDay.get(weekday) ?? 0) + amt);
    }
    const maxVal = [...perDay.values()].reduce((a, b) => (a > b ? a : b), 0);
    const values = Array.from({ length: 7 }, (_, i) => (maxVal <= 0 ? 0.0 : (perDay.get(i + 1) ?? 0) / maxVal));

    return (
      <LinearGradient
        colors={[AppColors.primary, AppColors.primaryLight]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ width: '100%', padding: r(20), borderRadius: r(24) }}
      >
        <Text style={{ color: withAlpha(Colors.white, 0.9), fontWeight: '700', fontSize: sp(13) }}>This Week</Text>
        <View style={{ height: h(14) }} />
        <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: Colors.white, fontSize: sp(32), fontWeight: '900', lineHeight: sp(32) * 1.15 }}>
          {`${rupees(grandTotal)}`}
        </Text>
        <View style={{ height: h(6) }} />
        <Text style={{ color: withAlpha(Colors.white, 0.85), fontSize: sp(11), fontWeight: '600' }}>
          {`Earnings ${rupees(totalEarning)} · Bonus ${rupees(totalBonus)}`}
        </Text>
        <View style={{ height: h(18) }} />
        {maxVal > 0 ? (
          <>
            <_WeeklyChart values={values} style={{ height: h(70), width: '100%' }} />
            <View style={{ height: h(8) }} />
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              {days.map((d) => (
                <Text key={d} style={{ color: withAlpha(Colors.white, 0.8), fontSize: sp(10), fontWeight: '600' }}>
                  {d}
                </Text>
              ))}
            </View>
          </>
        ) : (
          <Text style={{ color: withAlpha(Colors.white, 0.85), fontSize: sp(12), fontWeight: '600' }}>
            No earnings yet this week
          </Text>
        )}
      </LinearGradient>
    );
  };

  const buildWalletBalanceCard = () => {
    const pocketBalance = _num(wallet?.['pocketBalance']) ?? 0;
    const cashInHand = _num(wallet?.['cashInHand']) ?? 0;
    const pendingWithdrawals = _num(wallet?.['pendingWithdrawals']) ?? 0;

    return (
      <View style={{ width: '100%', padding: r(20), backgroundColor: c.surface, borderRadius: r(24) }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View style={{ flex: 1, minWidth: 0, marginRight: w(12) }}>
            <Text style={{ fontSize: sp(12), color: subTextColor, fontWeight: '600' }}>Wallet Balance</Text>
            <View style={{ height: h(6) }} />
            <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontWeight: '900', fontSize: sp(22), color: textColor }}>
              {`₹${pocketBalance.toFixed(2)}`}
            </Text>
            <Text style={{ fontSize: sp(10.5), color: subTextColor, marginTop: h(2) }}>Available to withdraw</Text>
            {pendingWithdrawals > 0 && (
              <Text style={{ fontSize: sp(10.5), color: '#B45309', fontWeight: '700', marginTop: h(2) }}>
                {`₹${pendingWithdrawals.toFixed(2)} withdrawal in process`}
              </Text>
            )}
          </View>
          <Pressable
            disabled={withdrawing}
            onPress={() => void showWithdrawDialog()}
            style={{
              backgroundColor: withdrawing ? withAlpha(_onlineGreen, 0.45) : _onlineGreen,
              paddingHorizontal: w(22),
              paddingVertical: h(12),
              borderRadius: r(20),
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {withdrawing ? (
              <ActivityIndicator size={sp(16)} color={Colors.white} />
            ) : (
              <Text style={{ fontWeight: '700', fontSize: sp(13), color: Colors.white }}>Withdraw</Text>
            )}
          </Pressable>
        </View>
        {cashInHand > 0 && (
          <>
            <View style={{ height: h(16) }} />
            <View style={{ height: 1, backgroundColor: withAlpha(subTextColor, 0.2) }} />
            <View style={{ height: h(16) }} />
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ flex: 1, minWidth: 0, marginRight: w(12) }}>
                <Text style={{ fontSize: sp(12), color: subTextColor, fontWeight: '600' }}>Cash in Hand</Text>
                <View style={{ height: h(6) }} />
                <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontWeight: '900', fontSize: sp(18), color: textColor }}>
                  {`₹${cashInHand.toFixed(2)}`}
                </Text>
              </View>
              <Pressable
                disabled={depositing}
                onPress={() => void showDepositDialog()}
                style={{
                  borderWidth: 1.5,
                  borderColor: depositing ? withAlpha(AppColors.primary, 0.38) : AppColors.primary,
                  paddingHorizontal: w(22),
                  paddingVertical: h(12),
                  borderRadius: r(20),
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {depositing ? (
                  <ActivityIndicator size={sp(16)} color={AppColors.primary} />
                ) : (
                  <Text style={{ fontWeight: '700', fontSize: sp(13), color: AppColors.primary }}>Deposit Cash</Text>
                )}
              </Pressable>
            </View>
          </>
        )}
      </View>
    );
  };

  const buildEarningsBreakupCard = () => {
    const summary = pocketData?.['summary'] as Json | undefined;
    const rows: [string, number][] = [
      ['Delivery Earnings', _num(summary?.['totalEarning']) ?? 0],
      ['Bonus', _num(summary?.['totalBonus']) ?? 0],
      ['Total', _num(summary?.['grandTotal']) ?? 0],
    ];

    return (
      <View style={{ width: '100%', padding: r(20), backgroundColor: c.surface, borderRadius: r(24) }}>
        <Text style={{ fontWeight: '800', fontSize: sp(15), color: textColor }}>Earnings Breakup</Text>
        <View style={{ height: h(16) }} />
        {rows.map(([label, value], i) => (
          <React.Fragment key={label}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: sp(13), color: subTextColor }}>{label}</Text>
              <Text style={{ marginLeft: w(8), fontSize: sp(14), fontWeight: '700', color: textColor }}>{`${rupees(value)}`}</Text>
            </View>
            {i !== rows.length - 1 && <View style={{ height: h(14) }} />}
          </React.Fragment>
        ))}
      </View>
    );
  };

  /** Withdrawal requests from GET /food/delivery/wallet `transactions` (type 'withdrawal'). */
  const buildWithdrawalHistoryCard = () => {
    const all = Array.isArray(wallet?.['transactions']) ? (wallet!['transactions'] as unknown[]) : [];
    const rows = all.filter(
      (t): t is Json => t != null && typeof t === 'object' && (t as Json)['type'] === 'withdrawal',
    );
    const statusColor = (st: string) =>
      st === 'Completed' ? '#15803D' : st === 'Rejected' ? AppColors.error : '#B45309';
    return (
      <View style={{ width: '100%', padding: r(20), backgroundColor: c.surface, borderRadius: r(24) }}>
        <Text style={{ fontWeight: '800', fontSize: sp(15), color: textColor }}>Withdrawal History</Text>
        <View style={{ height: h(12) }} />
        {rows.length === 0 ? (
          <Text style={{ fontSize: sp(12), color: subTextColor }}>No withdrawal requests yet</Text>
        ) : (
          rows.map((t, i) => {
            const st = `${t['status'] ?? 'Pending'}`;
            const label = st === 'Completed' ? 'Paid' : st;
            return (
              <React.Fragment key={`${t['id'] ?? i}`}>
                {i > 0 && <View style={{ height: 1, backgroundColor: withAlpha(subTextColor, 0.15), marginVertical: h(10) }} />}
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <View style={{ flex: 1, minWidth: 0, marginRight: w(8) }}>
                    <Text style={{ fontSize: sp(14), fontWeight: '700', color: textColor }}>
                      {`₹${(_num(t['amount']) ?? 0).toFixed(2)}`}
                    </Text>
                    <Text numberOfLines={1} style={{ fontSize: sp(11), color: subTextColor }}>
                      {_formatDateTime(t['date'] ?? t['createdAt'])}
                    </Text>
                  </View>
                  <View
                    style={{
                      paddingHorizontal: w(10),
                      paddingVertical: h(4),
                      borderRadius: r(12),
                      backgroundColor: withAlpha(statusColor(st), 0.12),
                    }}
                  >
                    <Text style={{ fontSize: sp(11), fontWeight: '800', color: statusColor(st) }}>{label}</Text>
                  </View>
                </View>
              </React.Fragment>
            );
          })
        )}
      </View>
    );
  };

  const buildErrorState = () => (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ padding: r(24), alignItems: 'center' }}>
        <Icon name="error_outline_rounded" size={sp(40)} color={subTextColor} />
        <View style={{ height: h(12) }} />
        {/* A server error can run to hundreds of lines; unbounded it pushes
            the retry button off the screen. */}
        <Text numberOfLines={6} style={{ textAlign: 'center', color: textColor, fontSize: sp(13) }}>
          {error ?? 'Something went wrong'}
        </Text>
        <View style={{ height: h(16) }} />
        <_ThemedElevatedButton label="Retry" onPress={() => void loadAll()} />
      </View>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      {/* AppBar */}
      <View
        style={{
          paddingTop: insets.top,
          height: 56 + insets.top,
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: c.background,
        }}
      >
        <Pressable
          onPress={() => ref.read(mainTabIndexProvider.notifier).setIndex(0)}
          style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center', marginLeft: 4 }}
        >
          <Icon name="arrow_back" color={c.textPrimary} />
        </Pressable>
        <View style={{ marginLeft: 12 }}>
          <Text style={{ fontWeight: '900', fontSize: sp(18), color: c.textPrimary }}>POCKET</Text>
          <Text style={{ fontWeight: 'bold', fontSize: sp(10), color: Colors.grey, letterSpacing: 1.2 }}>
            YOUR MILESTONES
          </Text>
        </View>
      </View>
      {loading ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator size="large" color={AppColors.primary} />
        </View>
      ) : error != null ? (
        buildErrorState()
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingLeft: w(20), paddingRight: w(20), paddingTop: h(10), paddingBottom: h(120) }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              colors={[AppColors.primary]}
              tintColor={AppColors.primary}
              onRefresh={async () => {
                setRefreshing(true);
                void SoundService.playRefresh();
                await loadAll();
                if (mountedRef.current) setRefreshing(false);
              }}
            />
          }
        >
          {buildWeeklyEarningsCard()}
          <View style={{ height: h(16) }} />
          {buildWalletBalanceCard()}
          <View style={{ height: h(16) }} />
          <View style={{ flexDirection: 'row' }}>
            <View style={{ flex: 1 }}>
              {buildStatCard({
                icon: 'local_shipping_outlined',
                label: "Today's Trips",
                value: `${Math.trunc(_num(todayEarnings?.['totalOrders']) ?? 0)}`,
                footer: `${rupees((_num(todayEarnings?.['totalEarnings']) ?? 0))} earned`,
                footerColor: _onlineGreen,
              })}
            </View>
            <View style={{ width: w(16) }} />
            <View style={{ flex: 1 }}>{buildRatingCard()}</View>
          </View>
          <View style={{ height: h(16) }} />
          {buildEarningsBreakupCard()}
          <View style={{ height: h(16) }} />
          {buildWithdrawalHistoryCard()}
        </ScrollView>
      )}
    </View>
  );
}

const _MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "28 Nov 2026, 3:05 PM" in device local time; empty when unparseable. */
function _formatDateTime(v: unknown): string {
  const d = v != null ? new Date(`${v}`) : null;
  if (d == null || isNaN(d.getTime())) return '';
  const hr = d.getHours() % 12 === 0 ? 12 : d.getHours() % 12;
  const min = `${d.getMinutes()}`.padStart(2, '0');
  return `${d.getDate()} ${_MONTHS[d.getMonth()]} ${d.getFullYear()}, ${hr}:${min} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
}

/** "Add bank details" prompt shown before a withdrawal when none are saved. */
function _BankRequiredDialog({ close }: { close: (v?: unknown) => void }) {
  const c = useAppPalette();
  return (
    <View>
      <Text style={{ fontSize: sp(18), fontWeight: '700', color: c.textPrimary }}>Add bank details</Text>
      <View style={{ height: 12 }} />
      <Text style={{ fontSize: sp(13), color: c.textSecondary }}>
        Withdrawals are paid to your bank account or UPI ID. Add your account number and IFSC (or a UPI ID) in Bank
        Details before requesting a withdrawal.
      </Text>
      <View style={{ height: 24 }} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center' }}>
        <Pressable onPress={() => close(false)} style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
          <Text style={{ fontWeight: '700', color: AppColors.primaryDark }}>Later</Text>
        </Pressable>
        <View style={{ width: 8 }} />
        <_ThemedElevatedButton label="Add Bank Details" onPress={() => close(true)} />
      </View>
    </View>
  );
}

/** Themed ElevatedButton (core/theme/app_theme). */
function _ThemedElevatedButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        minHeight: 52,
        paddingHorizontal: 24,
        borderRadius: 16,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: AppColors.primary,
      }}
    >
      <Text style={{ fontSize: 15, fontWeight: '800', color: AppColors.onPrimary }}>{label}</Text>
    </Pressable>
  );
}

/** AlertDialog with a validated amount field; pops the parsed amount. */
function _AmountDialog({
  title,
  helperText,
  confirmLabel,
  validator,
}: {
  title: string;
  helperText: string;
  confirmLabel: string;
  validator: (amount: number | null) => string | null;
}) {
  const pop = useOverlayClose();
  const c = useAppPalette();
  const [text, setText] = useState('');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);

  // Dart double.tryParse: null for anything that is not a number.
  const parse = (v: string): number | null => {
    const t = v.trim();
    if (t.length === 0) return null;
    const n = Number(t);
    return isNaN(n) ? null : n;
  };

  return (
    <View>
      <Text style={{ fontSize: sp(20), fontWeight: '700', color: c.textPrimary }}>{title}</Text>
      <View style={{ height: 16 }} />
      <View
        style={{
          backgroundColor: c.surfaceVariant,
          borderRadius: 16,
          borderWidth: focused || errorText != null ? 1.6 : 1,
          borderColor: errorText != null ? AppColors.error : focused ? AppColors.primary : c.border,
          paddingHorizontal: 16,
          paddingVertical: 8,
        }}
      >
        <Text style={{ fontSize: 12, color: errorText != null ? AppColors.error : c.textSecondary }}>Amount</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text style={{ fontSize: 16, color: c.textPrimary }}>₹ </Text>
          <TextInput
            value={text}
            onChangeText={setText}
            keyboardType="decimal-pad"
            autoFocus
            returnKeyType="done"
            onSubmitEditing={() => {
              const amt = parse(text);
              const err = validator(amt);
              setErrorText(err);
              if (err == null && amt != null) pop(amt);
            }}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            style={{ flex: 1, fontSize: 16, paddingVertical: 4, color: c.textPrimary }}
          />
        </View>
      </View>
      <Text style={{ fontSize: 12, marginTop: 4, marginHorizontal: 16, color: errorText != null ? AppColors.error : c.textSecondary }}>
        {errorText ?? helperText}
      </Text>
      <View style={{ height: 24 }} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center' }}>
        <Pressable onPress={() => pop()} style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
          <Text style={{ fontWeight: '700', color: AppColors.primaryDark }}>Cancel</Text>
        </Pressable>
        <View style={{ width: 8 }} />
        <_ThemedElevatedButton
          label={confirmLabel}
          onPress={() => {
            const amt = parse(text);
            const err = validator(amt);
            setErrorText(err);
            if (err == null && amt != null) pop(amt);
          }}
        />
      </View>
    </View>
  );
}

/** Port of _WeeklyChartPainter: smoothed line, gradient fill, end dot. */
function _WeeklyChart({ values, style }: { values: number[]; style: ViewStyle }) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const { width, height } = size;
  const ready = values.length > 0 && width > 0 && height > 0;

  let linePath = '';
  let fillPath = '';
  let last = { x: 0, y: 0 };
  if (ready) {
    const step = width / (values.length - 1);
    const points = values.map((v, i) => ({ x: step * i, y: height * (1 - v) }));
    linePath = `M ${points[0].x} ${points[0].y}`;
    for (let i = 0; i < points.length - 1; i++) {
      const current = points[i];
      const next = points[i + 1];
      const mid = { x: (current.x + next.x) / 2, y: (current.y + next.y) / 2 };
      linePath += ` Q ${current.x} ${current.y} ${mid.x} ${mid.y}`;
    }
    last = points[points.length - 1];
    linePath += ` L ${last.x} ${last.y}`;
    fillPath = `${linePath} L ${last.x} ${height} L ${points[0].x} ${height} Z`;
  }

  return (
    <View style={style} onLayout={(e) => setSize({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}>
      {ready && (
        <Svg width={width} height={height} style={{ overflow: 'visible' }}>
          <Defs>
            <SvgLinearGradient id="weeklyFill" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={Colors.white} stopOpacity={0.25} />
              <Stop offset="1" stopColor={Colors.white} stopOpacity={0} />
            </SvgLinearGradient>
          </Defs>
          <Path d={fillPath} fill="url(#weeklyFill)" />
          <Path d={linePath} stroke={Colors.white} strokeWidth={2.5} strokeLinecap="round" fill="none" />
          <Circle cx={last.x} cy={last.y} r={4.5} fill={Colors.white} />
          <Circle cx={last.x} cy={last.y} r={7} fill={withAlpha(Colors.white, 0.35)} />
        </Svg>
      )}
    </View>
  );
}
