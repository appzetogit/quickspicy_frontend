import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { router } from '../../../../ui/router';
import { useProviderRef, useWatch } from '../../../../core/state/riverpod';
import { useAppTheme } from '../../../../presentation/branding/app_theme';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { AppColors } from '../../../../config/theme/app_colors';
import { ApiException } from '../../../../core/network/api_exception';
import { financeRepositoryProvider } from '../../../finance/data/finance_repository';
import { subscriptionInvoicesControllerProvider } from '../../../finance/presentation/controllers/finance_controller';
import { openCashfreeCheckout } from '../../../../core/payment/cashfree_checkout';

type Json = Record<string, any>;
const num = (v: unknown): number => (typeof v === 'number' ? v : Number(v ?? 0) || 0);
const rupees = (v: number) => `₹${v.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

/**
 * The restaurant's subscription billing, read-only: this month's GMV and the
 * plan it falls into, the plan catalogue, outstanding dues and the monthly
 * invoices. Everything comes from GET /food/restaurant/subscription/overview
 * and /subscription/invoices; nothing here is computed or assumed.
 */
export function SubscriptionScreen() {
  const ref = useProviderRef();
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const invoicesAsync = useWatch(subscriptionInvoicesControllerProvider);
  const onSurface = theme.colorScheme.onSurface;
  const secondary = theme.isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight;

  const [overview, setOverview] = useState<Json | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  const load = useCallback(async () => {
    try {
      const data = await ref.read(financeRepositoryProvider).getSubscriptionOverview();
      if (!mounted.current) return;
      setOverview(data);
      setError(null);
    } catch (e) {
      if (!mounted.current) return;
      setError(e instanceof ApiException ? e.message : 'Failed to load subscription details.');
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, [ref]);

  useEffect(() => {
    void load();
  }, [load]);

  const [payingId, setPayingId] = useState<string | null>(null);

  /** Pays one invoice's due through Cashfree; the server confirms it with Cashfree. */
  const payInvoice = async (invoiceId: string) => {
    if (payingId) return;
    setPayingId(invoiceId);
    const repo = ref.read(financeRepositoryProvider);
    try {
      const data = await repo.paySubscriptionInvoice(invoiceId);
      const cashfree = data['cashfree'] as Json | undefined;
      const shown = await openCashfreeCheckout({
        paymentSessionId: String(cashfree?.['paymentSessionId'] ?? ''),
        environment: cashfree?.['environment'],
      });
      try {
        await repo.verifySubscriptionPayment(String(cashfree?.['orderId'] ?? ''));
        Alert.alert('Payment received', 'Thank you! Your subscription due is updated.');
        await Promise.all([load(), ref.read(subscriptionInvoicesControllerProvider.notifier).refresh()]);
      } catch (e) {
        if (shown !== 'cancelled') Alert.alert('Payment', e instanceof ApiException ? e.message : 'Payment failed. Please try again.');
      }
    } catch (e) {
      Alert.alert('Payment', e instanceof ApiException ? e.message : 'Could not start the payment.');
    } finally {
      if (mounted.current) setPayingId(null);
    }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([load(), ref.read(subscriptionInvoicesControllerProvider.notifier).refresh()]);
    if (mounted.current) setRefreshing(false);
  };

  const card = (children: React.ReactNode) => (
    <View
      style={{
        backgroundColor: theme.cardColor,
        borderRadius: 16,
        borderWidth: theme.card.borderWidth,
        borderColor: theme.card.borderColor,
        padding: 16,
      }}
    >
      {children}
    </View>
  );

  const row = (label: string, value: string, strong = false) => (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 }}>
      <Text style={{ color: secondary, fontSize: 13, flexShrink: 1 }}>{label}</Text>
      <Text style={{ color: onSurface, fontSize: strong ? 15 : 13, fontWeight: strong ? '700' : '600', marginLeft: 12 }}>
        {value}
      </Text>
    </View>
  );

  const sectionTitle = (t: string) => (
    <Text style={{ color: onSurface, fontWeight: '700', fontSize: 16, marginTop: 24, marginBottom: 12 }}>{t}</Text>
  );

  const body = () => {
    if (loading) {
      return (
        <View style={{ paddingTop: 48, alignItems: 'center' }}>
          <ActivityIndicator color={AppColors.primary} />
        </View>
      );
    }
    if (error != null || overview == null) {
      return (
        <View style={{ paddingTop: 48, alignItems: 'center' }}>
          <Text style={{ color: onSurface, textAlign: 'center' }}>{error ?? 'Subscription details are unavailable.'}</Text>
          <Pressable onPress={() => void load()} style={{ marginTop: 12, padding: 8 }}>
            <Text style={{ color: AppColors.primary, fontWeight: '700' }}>Retry</Text>
          </Pressable>
        </View>
      );
    }

    const enabled = overview['featureEnabled'] !== false;
    const month: Json = overview['currentMonth'] ?? {};
    const outstanding: Json = overview['outstanding'] ?? {};
    const plans: Json[] = Array.isArray(month['planCatalog']) ? month['planCatalog'] : [];
    const estimatedPlan = month['estimatedPlan'] as string | null;
    const totalDue = num(outstanding['totalDue']);

    return (
      <>
        {!enabled ? (
          <View
            style={{
              padding: 12,
              borderRadius: 12,
              backgroundColor: withAlpha(Colors.orange, 0.1),
              marginBottom: 16,
              flexDirection: 'row',
              alignItems: 'center',
            }}
          >
            <Icon name="info_outline" color={Colors.orange} size={20} />
            <Text style={{ marginLeft: 8, flex: 1, color: onSurface, fontSize: 13 }}>
              Subscription billing is currently switched off by Quick Spicy. Nothing is being charged.
            </Text>
          </View>
        ) : null}

        {card(
          <>
            <Text style={{ color: secondary, fontSize: 12 }}>{`This month · ${month['label'] ?? ''}`}</Text>
            <View style={{ height: 6 }} />
            <Text style={{ color: onSurface, fontSize: 20, fontWeight: '800' }}>
              {month['estimatedPlanLabel'] != null ? `${month['estimatedPlanLabel']} plan` : 'No plan yet'}
            </Text>
            <Text style={{ color: secondary, fontSize: 12, marginBottom: 8 }}>
              {month['estimatedPlanLabel'] != null
                ? 'Estimated from your sales so far; billed at month end.'
                : 'No sales this month yet, so there is no fee for this month so far.'}
            </Text>
            {row('Sales (GMV) so far', rupees(num(month['gmv'])))}
            {row('Orders', `${Math.trunc(num(month['orderCount']))}`)}
            {row('Plan fee', rupees(num(month['estimatedPlanAmount'])))}
            {row('GST', rupees(num(month['estimatedGst'])))}
            {row('Estimated total', rupees(num(month['estimatedTotal'])), true)}
          </>,
        )}

        {sectionTitle('Billing status')}
        {card(
          totalDue > 0 ? (
            <>
              {row('Outstanding dues', rupees(totalDue), true)}
              {String(outstanding['lockedMonths'] ?? '').length > 0 ? row('For', String(outstanding['lockedMonths'])) : null}
              {num(outstanding['lockedAmount']) > 0
                ? row('Held from your wallet', rupees(num(outstanding['lockedAmount'])))
                : null}
              <Text style={{ color: secondary, fontSize: 12, marginTop: 6 }}>
                Dues are settled from your payout balance.
              </Text>
            </>
          ) : (
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Icon name="check_circle_outline" color={Colors.green} size={20} />
              <Text style={{ marginLeft: 8, color: onSurface }}>No outstanding subscription dues</Text>
            </View>
          ),
        )}

        {plans.length > 0 ? (
          <>
            {sectionTitle('Plans')}
            {plans.map((p, i) => {
              const current = p['id'] === estimatedPlan;
              const max = p['gmvMax'];
              const band =
                max == null ? `Monthly sales above ${rupees(Math.floor(num(p['gmvMin'])))}` : `Monthly sales up to ${rupees(num(max))}`;
              return (
                <View
                  key={`${p['id'] ?? i}`}
                  style={{
                    marginBottom: 10,
                    padding: 14,
                    borderRadius: 14,
                    backgroundColor: current ? withAlpha(AppColors.primary, 0.08) : theme.cardColor,
                    borderWidth: current ? 1.5 : theme.card.borderWidth,
                    borderColor: current ? AppColors.primary : theme.card.borderColor,
                    flexDirection: 'row',
                    alignItems: 'center',
                  }}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: onSurface, fontWeight: '700', fontSize: 15 }}>
                      {`${p['label'] ?? p['id']}${current ? '  · this month' : ''}`}
                    </Text>
                    <Text style={{ color: secondary, fontSize: 12 }}>{band}</Text>
                  </View>
                  <Text style={{ color: current ? AppColors.primary : onSurface, fontWeight: '800', fontSize: 15 }}>
                    {`${rupees(num(p['basePrice']))}/mo`}
                  </Text>
                </View>
              );
            })}
            <Text style={{ color: secondary, fontSize: 11 }}>Plan fees are plus GST.</Text>
          </>
        ) : null}

        {sectionTitle('Invoices')}
        {invoicesAsync.when({
          loading: () => <ActivityIndicator color={AppColors.primary} />,
          error: (e) => (
            <Text style={{ color: onSurface }}>
              {e instanceof ApiException ? e.message : 'Failed to load subscription invoices.'}
            </Text>
          ),
          data: (invoices) =>
            invoices.length === 0 ? (
              <Text style={{ color: secondary }}>No subscription invoices yet.</Text>
            ) : (
              card(
                invoices.map((inv, i) => {
                  const color =
                    inv.status === 'settled'
                      ? Colors.green
                      : inv.status === 'partially_settled'
                        ? Colors.orange
                        : inv.status === 'waived'
                          ? Colors.blueGrey
                          : AppColors.primary;
                  return (
                    <View
                      key={`${inv.id}-${i}`}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        paddingVertical: 10,
                        borderTopWidth: i === 0 ? 0 : 1,
                        borderTopColor: withAlpha(onSurface, 0.08),
                      }}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={{ color: onSurface, fontWeight: '700' }}>{inv.billingMonthLabel}</Text>
                        <Text style={{ color: secondary, fontSize: 12 }}>
                          {inv.outstandingAmount > 0
                            ? `${inv.planName} · ${rupees(inv.outstandingAmount)} due`
                            : inv.planName}
                        </Text>
                      </View>
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={{ color: onSurface, fontWeight: '700' }}>{rupees(inv.totalAmount)}</Text>
                        <Text style={{ color, fontSize: 11, fontWeight: '700', textTransform: 'capitalize' }}>
                          {inv.status.replace(/_/g, ' ')}
                        </Text>
                        {inv.outstandingAmount > 0 && (inv.status === 'pending' || inv.status === 'partially_settled') && (
                          <Pressable
                            onPress={() => void payInvoice(inv.id)}
                            disabled={payingId != null}
                            style={{ marginTop: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, backgroundColor: AppColors.primary, opacity: payingId != null ? 0.6 : 1 }}
                          >
                            {payingId === inv.id ? (
                              <ActivityIndicator size="small" color="#fff" />
                            ) : (
                              <Text style={{ color: '#fff', fontSize: 12, fontWeight: '700' }}>{`Pay ${rupees(inv.outstandingAmount)}`}</Text>
                            )}
                          </Pressable>
                        )}
                      </View>
                    </View>
                  );
                }),
              )
            ),
        })}
      </>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.scaffoldBackgroundColor }}>
      <View style={{ paddingTop: insets.top, backgroundColor: theme.scaffoldBackgroundColor }}>
        <View style={{ height: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4 }}>
          <Pressable
            onPress={() => {
              if (router.canPop()) router.pop();
            }}
            style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name="arrow_back" color={onSurface} />
          </Pressable>
          <View style={{ width: 12 }} />
          <Text style={{ color: onSurface, fontWeight: '700', fontSize: 18 }}>Subscription</Text>
        </View>
      </View>
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 24 + insets.bottom }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void onRefresh()}
            colors={[AppColors.primary]}
            tintColor={AppColors.primary}
          />
        }
      >
        {body()}
      </ScrollView>
    </View>
  );
}
