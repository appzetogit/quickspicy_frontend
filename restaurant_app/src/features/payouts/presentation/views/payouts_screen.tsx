import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppColors } from '../../../../config/theme/app_colors';
import { ApiException } from '../../../../core/network/api_exception';
import { useProviderRef, useWatch } from '../../../../core/state/riverpod';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { useAppTheme, type AppThemeData } from '../../../../presentation/branding/app_theme';
import { Icon } from '../../../../ui/Icon';
import { showDialog, showSnackBar } from '../../../../ui/overlay';
import { router } from '../../../../ui/router';
import { Text, TextInput } from '../../../../ui/Text';
import type { FinanceModel, FinanceOrderRow } from '../../../finance/domain/finance_model';
import type { SubscriptionInvoiceModel } from '../../../finance/domain/subscription_invoice_model';
import type { WithdrawalModel } from '../../../finance/domain/withdrawal_model';
import {
  financeControllerProvider,
  subscriptionInvoicesControllerProvider,
  withdrawalsControllerProvider,
} from '../../../finance/presentation/controllers/finance_controller';
import { restaurantProfileControllerProvider } from '../../../restaurant_profile/presentation/controllers/restaurant_profile_controller';
import { useFloatingNavClearance } from '../../../../core/widgets/floating_nav_clearance';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** DateFormat('d MMM yyyy • h:mm a'). */
function dateFormat(d: Date): string {
  const h = d.getHours() % 12 || 12;
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()} • ${h}:${mm} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
}

function Loader({ padding }: { padding: number }) {
  return (
    <View style={{ padding, alignItems: 'center' }}>
      <ActivityIndicator color={AppColors.primary} />
    </View>
  );
}

function _showSnack(message: string, { isError = false }: { isError?: boolean } = {}) {
  showSnackBar({ message, backgroundColor: isError ? AppColors.error : undefined });
}

function _openEarningHistory() {
  // Ad-hoc Navigator.push(EarningHistoryScreen) in Flutter.
  void router.push('/earning-history');
}

export interface PayoutsScreenProps {
  initialTab?: string;
}

export function PayoutsScreen({ initialTab = 'invoices' }: PayoutsScreenProps) {
  // The floating nav overlays this screen; keeps the last row reachable.
  const navClearance = useFloatingNavClearance();
  const theme = useAppTheme();
  const ref = useProviderRef();
  const insets = useSafeAreaInsets();
  const [isPayoutsTab, setIsPayoutsTab] = useState(initialTab === 'payouts');
  // Eye toggle on the wallet card; the icon was decoration with no handler.
  const [balanceHidden, setBalanceHidden] = useState(false);
  // The tab stays mounted, so a later go('/payouts', 'payouts') (e.g. a
  // withdrawal notification tap) has to switch it here, and refresh history.
  useEffect(() => {
    setIsPayoutsTab(initialTab === 'payouts');
    if (initialTab === 'payouts') void ref.read(withdrawalsControllerProvider.notifier).refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialTab]);
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  const restaurant = useWatch(restaurantProfileControllerProvider).value;
  const financeAsync = useWatch(financeControllerProvider);
  const withdrawalsAsync = useWatch(withdrawalsControllerProvider);
  const invoicesAsync = useWatch(subscriptionInvoicesControllerProvider);

  const onSurface = theme.colorScheme.onSurface;
  const secondaryText = theme.isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight;

  // ---------------------------------------------------------------- app bar
  const buildAppBar = () => {
    // Same code admin shows (REST + last 6 of the id); the old fallback
    // printed the FIRST 6 characters, which matched nothing in admin.
    const displayId = restaurant != null && restaurant.displayCode.length > 0 ? restaurant.displayCode : '--';

    return (
      <View style={{ paddingTop: insets.top }}>
        <View style={{ minHeight: 90, flexDirection: 'row', alignItems: 'center', paddingLeft: 16 }}>
          {/* Name on the left with the room it needs: centred between two
              132-wide slots it was cut to a few letters on 360dp phones. */}
          <View style={{ flex: 1, minWidth: 0, paddingVertical: 8 }}>
            <Text numberOfLines={2} style={{ ...theme.textTheme.titleLarge, fontWeight: '900', fontSize: 20, lineHeight: 26 }}>
              {restaurant?.restaurantName ?? '—'}
            </Text>
            <View style={{ height: 4 }} />
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text
                selectable
                style={{ ...theme.textTheme.bodySmall, color: withAlpha(onSurface, 0.6), fontWeight: '600' }}
              >
                {`ID: ${displayId} `}
              </Text>
              <View style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: AppColors.primary }} />
            </View>
          </View>
          <View style={{ paddingRight: 12, paddingLeft: 8 }}>
            <Image
              source={
                isPayoutsTab
                  ? require('../../../../../assets/images/wallet.webp')
                  : require('../../../../../assets/images/calculator.webp')
              }
              style={{ width: 96, height: 76 }}
              contentFit="contain"
            />
          </View>
        </View>
      </View>
    );
  };

  // ------------------------------------------------------------------- tabs
  const buildTabButton = (label: string, icon: string, isSelected: boolean, onTap: () => void) => (
    <Pressable
      onPress={onTap}
      style={{
        flex: 1,
        paddingVertical: 12,
        backgroundColor: isSelected ? withAlpha(AppColors.primary, 0.1) : theme.scaffoldBackgroundColor,
        borderRadius: 30,
        borderWidth: 1.5,
        borderColor: isSelected ? AppColors.primary : withAlpha(theme.dividerColor, 0.2),
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Icon name={icon} color={isSelected ? AppColors.primary : withAlpha(onSurface, 0.4)} size={20} />
      <View style={{ width: 8 }} />
      <Text
        numberOfLines={1}
        style={{
          flexShrink: 1,
          ...theme.textTheme.titleSmall,
          color: isSelected ? AppColors.primary : withAlpha(onSurface, 0.5),
          fontWeight: 'bold',
        }}
      >
        {label}
      </Text>
    </Pressable>
  );

  const buildTopTabs = () => (
    <View style={{ paddingHorizontal: 16, paddingVertical: 8, flexDirection: 'row' }}>
      {buildTabButton('Payouts', 'account_balance_wallet_outlined', isPayoutsTab, () => setIsPayoutsTab(true))}
      <View style={{ width: 12 }} />
      {buildTabButton('Invoices & Taxes', 'receipt_long_outlined', !isPayoutsTab, () => setIsPayoutsTab(false))}
    </View>
  );

  // --------------------------------------------------------------- invoices
  const buildSummaryGridItem = (title: string, value: string, icon: string, color: string) => (
    <View
      style={{
        flex: 1,
        padding: 16,
        backgroundColor: theme.scaffoldBackgroundColor,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: withAlpha(theme.dividerColor, 0.1),
      }}
    >
      <View style={{ position: 'absolute', right: -5 + 16, bottom: -4 + 16 }}>
        <Icon name={icon} size={50} color={withAlpha(color, 0.3)} />
      </View>
      <View style={{ alignSelf: 'flex-start', padding: 8, backgroundColor: withAlpha(color, 0.1), borderRadius: 999 }}>
        <Icon name={icon} color={color} size={16} />
      </View>
      <View style={{ height: 12 }} />
      <Text style={{ color: withAlpha(onSurface, 0.6), fontSize: 13, fontWeight: '600' }}>{title}</Text>
      <View style={{ height: 4 }} />
      <Text style={{ fontWeight: 'bold', fontSize: 18, color: onSurface }}>{value}</Text>
    </View>
  );

  const buildInvoiceDetailRow = (order: FinanceOrderRow, key: string) => (
    <Pressable key={key} onPress={() => void router.push(`/order-details/${order.orderId}`)}>
      <View
        style={{
          padding: 16,
          backgroundColor: theme.scaffoldBackgroundColor,
          borderRadius: 12,
          shadowColor: Colors.black,
          shadowOpacity: 0.02,
          shadowRadius: 2,
          shadowOffset: { width: 0, height: 2 },
          elevation: 1,
          borderWidth: 1,
          borderColor: withAlpha(theme.dividerColor, 0.1),
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', flexShrink: 1 }}>
          <View style={{ padding: 10, backgroundColor: withAlpha(AppColors.primary, 0.1), borderRadius: 999 }}>
            <Icon name="receipt_long" color={AppColors.primary} size={20} />
          </View>
          <View style={{ width: 12 }} />
          <View style={{ flexShrink: 1 }}>
            <Text style={{ fontWeight: 'bold', fontSize: 13, color: onSurface }}>{`Order: ${order.orderId}`}</Text>
            <View style={{ height: 4 }} />
            <View style={{ flexDirection: 'row' }}>
              <Text style={{ color: withAlpha(onSurface, 0.5), fontSize: 12 }}>{`${order.paymentMethod} | `}</Text>
              <Text style={{ color: Colors.green, fontSize: 12, fontWeight: 'bold' }}>{order.orderStatus}</Text>
            </View>
          </View>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={{ fontWeight: 'bold', fontSize: 14, color: onSurface }}>{`₹${order.totalAmount.toFixed(2)}`}</Text>
          <View style={{ height: 4 }} />
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text style={{ color: withAlpha(onSurface, 0.5), fontSize: 12 }}>Total</Text>
            <View style={{ width: 4 }} />
            <Icon name="chevron_right" size={14} color={withAlpha(onSurface, 0.5)} />
          </View>
        </View>
      </View>
    </Pressable>
  );

  const buildSubscriptionInvoiceRow = (invoice: SubscriptionInvoiceModel) => {
    const statusColor =
      invoice.status === 'settled'
        ? Colors.green
        : invoice.status === 'partially_settled'
          ? Colors.blue
          : invoice.status === 'waived'
            ? Colors.grey
            : AppColors.warning;
    return (
      <View
        style={{
          padding: 14,
          backgroundColor: theme.cardColor,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: withAlpha(theme.dividerColor, 0.3),
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <View style={{ flexShrink: 1 }}>
          <Text style={{ fontWeight: 'bold', color: onSurface }}>{invoice.billingMonthLabel}</Text>
          <View style={{ height: 4 }} />
          <Text style={{ fontSize: 12, color: withAlpha(onSurface, 0.6) }}>{invoice.planName}</Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={{ fontWeight: 'bold', color: onSurface }}>{`₹${invoice.totalAmount.toFixed(2)}`}</Text>
          <View style={{ height: 4 }} />
          <View style={{ paddingHorizontal: 8, paddingVertical: 2, backgroundColor: withAlpha(statusColor, 0.1), borderRadius: 8 }}>
            <Text style={{ color: statusColor, fontSize: 11, fontWeight: 'bold' }}>{invoice.status}</Text>
          </View>
        </View>
      </View>
    );
  };

  const buildSubscriptionInvoicesSection = () => (
    <View style={{ paddingTop: 24 }}>
      <Text style={{ fontWeight: 'bold', fontSize: 16, color: onSurface }}>Subscription invoices</Text>
      <View style={{ height: 16 }} />
      {invoicesAsync.when({
        loading: () => <Loader padding={0} />,
        error: (error) => (
          <Text>{error instanceof ApiException ? error.message : 'Failed to load subscription invoices.'}</Text>
        ),
        data: (invoices) =>
          invoices.length === 0 ? (
            <Text style={{ color: secondaryText }}>No subscription invoices yet.</Text>
          ) : (
            <View>
              {invoices.map((invoice, i) => (
                <React.Fragment key={`${invoice.id}-${i}`}>
                  {buildSubscriptionInvoiceRow(invoice)}
                  <View style={{ height: 12 }} />
                </React.Fragment>
              ))}
            </View>
          ),
      })}
    </View>
  );

  const buildInvoicesView = () =>
    financeAsync.when({
      loading: () => <Loader padding={48} />,
      error: (error) => (
        <View style={{ padding: 24 }}>
          <Text>{error instanceof ApiException ? error.message : 'Failed to load finance data.'}</Text>
        </View>
      ),
      data: (finance) => (
        <View style={{ paddingHorizontal: 16 }}>
          <View
            style={{
              padding: 20,
              backgroundColor: theme.cardColor,
              borderRadius: 16,
              borderWidth: 1,
              borderColor: withAlpha(theme.dividerColor, 0.3),
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ padding: 10, backgroundColor: withAlpha(AppColors.primary, 0.1), borderRadius: 12 }}>
                <Icon name="show_chart_rounded" color={AppColors.primary} size={24} />
              </View>
              <View style={{ width: 16 }} />
              <View style={{ flexShrink: 1 }}>
                <Text style={{ fontWeight: 'bold', fontSize: 18, color: onSurface }}>Invoices & Taxes Summary</Text>
                <View style={{ height: 2 }} />
                <Text style={{ fontSize: 13, color: withAlpha(onSurface, 0.6) }}>Overview of your earnings & taxes</Text>
              </View>
            </View>
            <View style={{ height: 20 }} />
            <View style={{ flexDirection: 'row' }}>
              {buildSummaryGridItem('Orders', `${finance.invoiceCount}`, 'shopping_bag_outlined', AppColors.primary)}
              <View style={{ width: 16 }} />
              {buildSummaryGridItem(
                'Subtotal',
                `₹${finance.invoiceSubtotal.toFixed(2)}`,
                'account_balance_wallet_outlined',
                Colors.green,
              )}
            </View>
            <View style={{ height: 16 }} />
            <View style={{ flexDirection: 'row' }}>
              {buildSummaryGridItem(
                'Commission',
                finance.invoiceCommission == null ? '—' : `₹${finance.invoiceCommission.toFixed(2)}`,
                'receipt_outlined',
                Colors.purple,
              )}
              <View style={{ width: 16 }} />
              {buildSummaryGridItem(
                'Gross amount',
                `₹${finance.invoiceGross.toFixed(2)}`,
                'monetization_on_outlined',
                Colors.blue,
              )}
            </View>
          </View>
          <View style={{ height: 24 }} />
          {finance.subscriptionDueAmount > 0 ? (
            <View
              style={{
                marginBottom: 24,
                padding: 16,
                backgroundColor: withAlpha(AppColors.primary, 0.08),
                borderRadius: 16,
                borderWidth: 1,
                borderColor: withAlpha(AppColors.primary, 0.3),
              }}
            >
              <Text style={{ color: AppColors.primaryDark, fontWeight: '600', fontSize: 13 }}>
                {`Subscription due: ₹${finance.subscriptionDueAmount.toFixed(2)}` +
                  (finance.lockedMonths.length > 0 ? ` (${finance.lockedMonths})` : '')}
              </Text>
            </View>
          ) : null}
          <View
            style={{
              padding: 20,
              backgroundColor: theme.cardColor,
              borderRadius: 16,
              borderWidth: 1,
              borderColor: withAlpha(theme.dividerColor, 0.3),
            }}
          >
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', flexShrink: 1 }}>
                <Icon name="receipt_long_outlined" color={withAlpha(AppColors.primary, 0.8)} size={24} />
                <View style={{ width: 12 }} />
                <Text style={{ flexShrink: 1, fontWeight: 'bold', fontSize: 18, color: onSurface }}>Order invoice details</Text>
              </View>
              <Pressable
                accessibilityLabel="Earning history by date"
                onPress={_openEarningHistory}
                style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
              >
                <Icon name="filter_alt_outlined" size={20} color={onSurface} />
              </Pressable>
            </View>
            <View style={{ height: 20 }} />
            {finance.orders.length === 0 ? (
              <View style={{ paddingVertical: 16 }}>
                <Text style={{ color: secondaryText }}>No orders yet.</Text>
              </View>
            ) : (
              finance.orders.map((o, i) => (
                <React.Fragment key={`${o.orderId}-${i}`}>
                  {buildInvoiceDetailRow(o, `row-${i}`)}
                  {i < finance.orders.length - 1 ? <View style={{ height: 20 }} /> : null}
                </React.Fragment>
              ))
            )}
          </View>
          {buildSubscriptionInvoicesSection()}
        </View>
      ),
    });

  // ---------------------------------------------------------------- payouts
  const showWithdrawDialog = async (netAvailable: number) => {
    const result = await showDialog<number | null>({
      builder: (close) => <WithdrawDialog netAvailable={netAvailable} close={close} theme={theme} />,
    });

    if (result == null) return;
    if (!mounted.current) return;
    if (result <= 0) {
      _showSnack('Enter a valid amount.', { isError: true });
      return;
    }
    if (result > netAvailable) {
      _showSnack(`Amount exceeds your available balance of ₹${netAvailable.toFixed(2)}.`, { isError: true });
      return;
    }

    const profile = ref.read(restaurantProfileControllerProvider).value;
    try {
      await ref.read(withdrawalsControllerProvider.notifier).requestWithdrawal({
        amount: result,
        bankDetails: {
          accountNumber: profile?.accountNumber ?? '',
          ifscCode: profile?.ifscCode ?? '',
          accountHolderName: profile?.accountHolderName ?? '',
        },
      });
      if (mounted.current) {
        _showSnack('Withdrawal request submitted.');
      }
    } catch (e) {
      if (mounted.current) {
        const message = e instanceof ApiException ? e.message : 'Failed to submit withdrawal request.';
        _showSnack(message, { isError: true });
      }
    }
  };

  const buildWalletCard = (finance: FinanceModel) => (
    <View style={{ paddingHorizontal: 16 }}>
      <View
        style={{
          borderRadius: 24,
          shadowColor: AppColors.primary,
          shadowOpacity: 0.3,
          shadowRadius: 6,
          shadowOffset: { width: 0, height: 6 },
          elevation: 6,
        }}
      >
        <LinearGradient
          colors={[AppColors.primaryLight, AppColors.primary]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={{ padding: 24, borderRadius: 24 }}
        >
          <Text
            style={{
              position: 'absolute',
              right: -30 + 24,
              top: -10 + 24,
              fontSize: 160,
              lineHeight: 190,
              fontWeight: '900',
              color: withAlpha(Colors.white, 0.1),
            }}
          >
            ₹
          </Text>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={{ color: withAlpha(Colors.white, 0.9), fontSize: 14 }}>Available to withdraw</Text>
            <Pressable
              onPress={() => setBalanceHidden((v) => !v)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={balanceHidden ? 'Show balance' : 'Hide balance'}
              style={{ padding: 8, backgroundColor: withAlpha(Colors.white, 0.2), borderRadius: 999 }}
            >
              <Icon name={balanceHidden ? 'visibility_outlined' : 'visibility_off_outlined'} color={Colors.white} size={20} />
            </Pressable>
          </View>
          <View style={{ height: 8 }} />
          {/* Tapping the balance opens what it is made of. */}
          <Pressable onPress={_openEarningHistory} style={{ alignSelf: 'flex-start' }}>
            <Text style={{ color: Colors.white, fontSize: 40, fontWeight: 'bold' }}>{balanceHidden ? '₹ ••••••' : `₹ ${finance.netAvailable.toFixed(2)}`}</Text>
            <Text
              style={{
                color: withAlpha(Colors.white, 0.9),
                fontSize: 13,
                fontWeight: '600',
                textDecorationLine: 'underline',
                textDecorationColor: withAlpha(Colors.white, 0.9),
              }}
            >
              View earning history ›
            </Text>
          </Pressable>
          {finance.lockedAmount > 0 ? (
            <>
              <View style={{ height: 8 }} />
              <Text style={{ color: withAlpha(Colors.white, 0.85), fontSize: 12 }}>
                {`${balanceHidden ? '₹ ••••' : `₹${finance.lockedAmount.toFixed(2)}`} locked against subscription dues${
                  finance.lockedMonths.length > 0 ? ` (${finance.lockedMonths})` : ''
                }`}
              </Text>
            </>
          ) : null}
          <View style={{ height: 32 }} />
          <Pressable
            onPress={() => void showWithdrawDialog(finance.netAvailable)}
            style={({ pressed }) => ({
              minHeight: 56,
              paddingVertical: 16,
              borderRadius: 12,
              backgroundColor: pressed ? '#F2F2F2' : Colors.white,
              justifyContent: 'center',
            })}
          >
            <View style={{ paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center' }}>
              <Icon name="account_balance" color={AppColors.primary} size={24} />
              <View style={{ width: 16 }} />
              <Text style={{ fontWeight: 'bold', fontSize: 16, letterSpacing: 0.5, color: AppColors.primary }}>Withdraw</Text>
              <View style={{ flex: 1 }} />
              <Icon name="chevron_right" color={AppColors.primary} size={24} />
            </View>
          </Pressable>
        </LinearGradient>
      </View>
    </View>
  );

  const buildEmptyWithdrawals = () => (
    <View
      style={{
        paddingVertical: 40,
        marginHorizontal: 16,
        backgroundColor: theme.scaffoldBackgroundColor,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: withAlpha(theme.dividerColor, 0.1),
        alignItems: 'center',
      }}
    >
      <Image source={require('../../../../../assets/images/notification.webp')} style={{ width: 100, height: 100 }} contentFit="contain" />
      <View style={{ height: 20 }} />
      <Text style={{ fontWeight: 'bold', fontSize: 16 }}>No withdrawal requests yet.</Text>
      <View style={{ height: 8 }} />
      <Text style={{ color: withAlpha(onSurface, 0.6), fontSize: 13 }}>Your withdrawal history will appear here.</Text>
    </View>
  );

  const buildRequestsList = (withdrawals: readonly WithdrawalModel[]) => (
    <View>
      {withdrawals.map((withdrawal, index) => {
        const isPending = withdrawal.status === 'pending';
        const isRejected = withdrawal.status === 'rejected';
        const color = isRejected ? Colors.red : isPending ? AppColors.warning : Colors.green;
        return (
          <React.Fragment key={`${withdrawal.id}-${index}`}>
            {index > 0 ? <View style={{ height: 1, backgroundColor: withAlpha(theme.dividerColor, 0.2) }} /> : null}
            <View style={{ paddingHorizontal: 20, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', minHeight: 72 }}>
              <View style={{ padding: 10, backgroundColor: withAlpha(color, 0.1), borderRadius: 999 }}>
                <Icon
                  name={isPending ? 'pending_actions' : isRejected ? 'cancel_outlined' : 'check_circle_outline'}
                  color={color}
                />
              </View>
              <View style={{ width: 16 }} />
              <View style={{ flex: 1 }}>
                <Text style={{ ...theme.textTheme.titleSmall, fontWeight: 'bold' }}>Withdrawal to Bank</Text>
                <View style={{ paddingTop: 4 }}>
                  <Text style={{ ...theme.textTheme.bodySmall, color: withAlpha(onSurface, 0.6) }}>
                    {dateFormat(withdrawal.createdAt)}
                  </Text>
                </View>
              </View>
              <View style={{ width: 16 }} />
              <View style={{ alignItems: 'flex-end', justifyContent: 'center' }}>
                <Text style={{ ...theme.textTheme.titleSmall, fontWeight: 'bold' }}>{`- ₹ ${withdrawal.amount.toFixed(2)}`}</Text>
                <View style={{ height: 4 }} />
                <Text style={{ ...theme.textTheme.bodySmall, color, fontWeight: 'bold' }}>{withdrawal.status}</Text>
              </View>
            </View>
          </React.Fragment>
        );
      })}
    </View>
  );

  const buildPayoutsView = () => (
    <View>
      <View style={{ paddingHorizontal: 16 }}>
        <Pressable
          onPress={() => void router.push('/subscription')}
          style={{
            padding: 16,
            backgroundColor: withAlpha(AppColors.primary, 0.05),
            borderRadius: 16,
            borderWidth: 1,
            borderColor: withAlpha(AppColors.primary, 0.1),
            flexDirection: 'row',
            alignItems: 'center',
          }}
        >
          <View style={{ padding: 12, backgroundColor: withAlpha(AppColors.primary, 0.15), borderRadius: 999 }}>
            <Icon name="account_balance_wallet_rounded" color={AppColors.primary} size={28} />
          </View>
          <View style={{ width: 16 }} />
          <View style={{ flex: 1 }}>
            <Text style={{ ...theme.textTheme.titleSmall, fontWeight: 'bold' }}>Subscription based model</Text>
            <View style={{ height: 4 }} />
            <Text style={{ ...theme.textTheme.bodySmall, color: withAlpha(onSurface, 0.7) }}>
              You are on a subscription plan. Payouts are processed monthly.
            </Text>
            <Text style={{ ...theme.textTheme.bodySmall, color: AppColors.primary, fontWeight: '700', marginTop: 4 }}>
              View plan & dues ›
            </Text>
          </View>
          <View style={{ width: 8 }} />
          <Image source={require('../../../../../assets/images/calendar.webp')} style={{ width: 80, height: 80 }} contentFit="contain" />
        </Pressable>
      </View>
      <View style={{ height: 24 }} />
      <View style={{ paddingHorizontal: 16 }}>
        <Text style={{ ...theme.textTheme.titleLarge, fontWeight: 'bold' }}>Wallet balance</Text>
      </View>
      <View style={{ height: 16 }} />
      {financeAsync.when({
        loading: () => <Loader padding={24} />,
        error: (error) => (
          <View style={{ paddingHorizontal: 16 }}>
            <Text>{error instanceof ApiException ? error.message : 'Failed to load wallet.'}</Text>
          </View>
        ),
        data: (finance) => buildWalletCard(finance),
      })}
      <View style={{ height: 24 }} />
      <View style={{ paddingHorizontal: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={{ ...theme.textTheme.titleLarge, fontWeight: 'bold' }}>Withdrawal requests</Text>
        <View
          style={{
            paddingHorizontal: 12,
            paddingVertical: 6,
            backgroundColor: theme.scaffoldBackgroundColor,
            borderRadius: 20,
            borderWidth: 1,
            borderColor: withAlpha(theme.dividerColor, 0.2),
            flexDirection: 'row',
            alignItems: 'center',
          }}
        >
          <Icon name="filter_alt_outlined" size={16} color={onSurface} />
          <View style={{ width: 4 }} />
          <Text style={{ fontWeight: 'bold', fontSize: 13, color: onSurface }}>Filter</Text>
        </View>
      </View>
      <View style={{ height: 16 }} />
      {withdrawalsAsync.when({
        loading: () => <Loader padding={24} />,
        error: (error) => (
          <View style={{ paddingHorizontal: 16 }}>
            <Text>{error instanceof ApiException ? error.message : 'Failed to load withdrawal requests.'}</Text>
          </View>
        ),
        data: (withdrawals) => (withdrawals.length === 0 ? buildEmptyWithdrawals() : buildRequestsList(withdrawals)),
      })}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: theme.scaffoldBackgroundColor }}>
      <LinearGradient
        colors={[withAlpha(AppColors.primary, 0.15), withAlpha(theme.scaffoldBackgroundColor, 0.0)]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 300 }}
      />
      {buildAppBar()}
      <ScrollView contentContainerStyle={{ paddingBottom: navClearance }}>
        {buildTopTabs()}
        <View style={{ height: 16 }} />
        {isPayoutsTab ? buildPayoutsView() : buildInvoicesView()}
      </ScrollView>
    </View>
  );
}

/** The AlertDialog of `_showWithdrawDialog`; resolves with the typed amount or null. */
function WithdrawDialog({
  netAvailable,
  close,
  theme,
}: {
  netAvailable: number;
  close: (result?: number | null) => void;
  theme: AppThemeData;
}) {
  const [amountText, setAmountText] = useState('');
  return (
    <View style={{ paddingTop: 24, paddingHorizontal: 24, paddingBottom: 16 }}>
      <Text style={{ fontSize: 24, fontWeight: '400', color: theme.colorScheme.onSurface }}>Withdraw funds</Text>
      <View style={{ height: 16 }} />
      <Text style={{ color: theme.colorScheme.onSurface }}>{`Available to withdraw: ₹${netAvailable.toFixed(2)}`}</Text>
      <View style={{ height: 16 }} />
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: theme.input.fillColor,
          borderRadius: 30,
          paddingHorizontal: 24,
        }}
      >
        <Text style={{ fontSize: 16, color: theme.colorScheme.onSurface }}>₹ </Text>
        <TextInput
          value={amountText}
          // FilteringTextInputFormatter.allow(RegExp(r'^\d*\.?\d*'))
          onChangeText={(t) => setAmountText(t.match(/^\d*\.?\d*/)?.[0] ?? '')}
          keyboardType="numeric"
          placeholder="Amount"
          placeholderTextColor={theme.input.hintColor}
          style={{ flex: 1, paddingVertical: 18, fontSize: 16, color: theme.colorScheme.onSurface }}
        />
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginTop: 24 }}>
        <Pressable onPress={() => close(null)} style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
          <Text style={{ fontSize: 16, fontWeight: '600', letterSpacing: 0.5, color: AppColors.primary }}>Cancel</Text>
        </Pressable>
        <Pressable
          onPress={() => {
            const t = amountText.trim();
            const amount = t === '' ? NaN : Number(t);
            close(Number.isNaN(amount) ? null : amount);
          }}
          style={{ paddingHorizontal: 12, paddingVertical: 10 }}
        >
          <Text style={{ fontSize: 16, fontWeight: '600', letterSpacing: 0.5, color: AppColors.primary }}>Withdraw</Text>
        </Pressable>
      </View>
    </View>
  );
}
