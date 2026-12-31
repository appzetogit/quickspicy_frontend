import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useProviderRef, useWatch } from '../../../core/state/riverpod';
import { Haptics } from '../../../core/utils/haptics';
import type { OrderModel } from '../../../data/models/order_model';
import { offerRows } from '../../../data/models/order_pricing';
import { Icon } from '../../../ui/Icon';
import { usePopScope } from '../../../ui/pop_scope';
import { router } from '../../../ui/router';
import { Text } from '../../../ui/Text';
import { AppColors, Colors, parseColor, toCss, usePalette, withAlpha } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import { RouteNames } from '../../navigation/route_names';
import { reorderIntoCart } from '../utils/reorder';
import { activeOrderViewModelProvider } from '../viewmodels/active_order_viewmodel';
import { orderDetailProvider, ordersViewModelProvider } from '../viewmodels/orders_viewmodel';
import { CelebrationEffect } from '../widgets/celebration_painter';
import { leaveCancelledOrder } from '../utils/cancelled_order_exit';

// ---------------------------------------------------------------------------
// Curves (sampled so Animated.interpolate reproduces Flutter's exactly)
// ---------------------------------------------------------------------------

const SAMPLES = 40;
const easeOutBack = Easing.out(Easing.back(1.70158));
/** Flutter's Curves.elasticOut (period 0.4). */
function elasticOut(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const period = 0.4;
  const s = period / 4.0;
  return Math.pow(2.0, -10 * t) * Math.sin(((t - s) * (Math.PI * 2.0)) / period) + 1.0;
}

/** CurvedAnimation(parent, Interval(start, end, curve: easeOutBack)). */
function intervalCurve(parent: Animated.Value, start: number, end: number) {
  const input: number[] = [0];
  const output: number[] = [0];
  for (let i = 0; i <= SAMPLES; i++) {
    const t = i / SAMPLES;
    const x = start + (end - start) * t;
    if (x <= input[input.length - 1]) continue;
    input.push(x);
    output.push(easeOutBack(t));
  }
  if (input[input.length - 1] < 1) {
    input.push(1);
    output.push(1);
  }
  return { input, output, value: parent.interpolate({ inputRange: input, outputRange: output }) };
}

export interface OrderSuccessScreenProps {
  orderId: string;
}

export function OrderSuccessScreen({ orderId }: OrderSuccessScreenProps) {
  const theme = useAppTheme();
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const ref = useProviderRef();
  const isDark = theme.isDark;

  const [, setTick] = useState(0);
  const navigatedAway = useRef(false);
  const mounted = useRef(true);
  const pollTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const countdownTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const stagger = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    mounted.current = true;
    // Precise Haptics on Entry (post-frame)
    const raf = requestAnimationFrame(() => {
      Haptics.medium();
      setTimeout(() => {
        if (mounted.current) Haptics.success();
      }, 300);
      Animated.timing(stagger, { toValue: 1, duration: 1800, easing: Easing.linear, useNativeDriver: true }).start();
      void ref.read(activeOrderViewModelProvider.notifier).fetchActiveOrder({ isRefresh: true });
      void ref.read(ordersViewModelProvider.notifier).refresh({ isRefresh: true });
    });

    pollTimer.current = setInterval(() => {
      ref.invalidate(orderDetailProvider(orderId));
      void ref.read(activeOrderViewModelProvider.notifier).fetchActiveOrder({ isRefresh: true });
      void ref.read(ordersViewModelProvider.notifier).refresh({ isRefresh: true });
    }, 3000);
    countdownTimer.current = setInterval(() => {
      if (mounted.current) setTick((n) => n + 1);
    }, 1000);

    return () => {
      mounted.current = false;
      cancelAnimationFrame(raf);
      if (pollTimer.current) clearInterval(pollTimer.current);
      if (countdownTimer.current) clearInterval(countdownTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const continueShopping = () => {
    Haptics.light();
    router.go(RouteNames.home);
  };

  const trackOrder = () => {
    Haptics.light();
    void router.push(`/orders/track/${orderId}`);
  };

  const handleStatus = (order: OrderModel) => {
    if (navigatedAway.current || !mounted.current) return;

    if (order.isCancelled) {
      navigatedAway.current = true;
      if (pollTimer.current) clearInterval(pollTimer.current);
      if (countdownTimer.current) clearInterval(countdownTimer.current);
      leaveCancelledOrder({
        orderId,
        status: order.orderStatus,
        message:
          order.cancellationReason.length > 0
            ? order.cancellationReason
            : 'The restaurant was unable to accept this order.',
      });
      return;
    }

    if (!order.isAwaitingAcceptance) {
      navigatedAway.current = true;
      if (pollTimer.current) clearInterval(pollTimer.current);
      if (countdownTimer.current) clearInterval(countdownTimer.current);
      Haptics.success();
      void router.push(`/orders/track/${orderId}`);
    }
  };

  const async = useWatch(orderDetailProvider(orderId));

  // async.whenData(... addPostFrameCallback(_handleStatus))
  useEffect(() => {
    if (async.kind !== 'data') return;
    const order = async.value as OrderModel;
    const raf = requestAnimationFrame(() => handleStatus(order));
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [async]);

  usePopScope({
    canPop: false,
    onPopInvoked: (didPop) => {
      if (!didPop) continueShopping();
    },
  });

  const interval = (start: number, end: number) => intervalCurve(stagger, start, end);

  return (
    <View style={{ flex: 1, backgroundColor: theme.scaffoldBackgroundColor }}>
      {async.when({
        loading: () => (
          <SuccessScaffold>
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
              <ActivityIndicator size="large" color={theme.colorScheme.primary} />
            </View>
          </SuccessScaffold>
        ),
        error: () => (
          <SuccessScaffold>
            <MinimalSuccess onContinue={continueShopping} onTrack={trackOrder} />
          </SuccessScaffold>
        ),
        data: (order) => (
          <CelebrationEffect
            child={
              <LinearGradient
                colors={
                  isDark
                    ? [AppColors.backgroundDark, AppColors.backgroundDark]
                    : [withAlpha(AppColors.primary, 0.08), '#F4F5F7']
                }
                locations={[0.0, 0.4]}
                start={{ x: 0.5, y: 0 }}
                end={{ x: 0.5, y: 1 }}
                style={{ flex: 1 }}
              >
                <View style={{ flex: 1, paddingTop: insets.top, paddingBottom: insets.bottom }}>
                  <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingLeft: 20, paddingTop: 24, paddingRight: 20, paddingBottom: 20 }}>
                    <View style={{ alignItems: 'center' }}>
                      <FadeScaleSwitcher
                        childKey={order.isAwaitingAcceptance ? 'waiting' : 'success'}
                        render={(key) => (key === 'waiting' ? <WaitingAnimation /> : <SuccessBadge />)}
                      />
                      <View style={{ height: 24 }} />
                      <Staggered animation={interval(0.1, 0.4)}>
                        <Text
                          style={{
                            fontSize: 28,
                            fontWeight: '900',
                            color: isDark ? Colors.white : palette.fg(AppColors.textPrimaryLight),
                          }}
                        >
                          {order.isAwaitingAcceptance ? 'Order placed!' : 'Order confirmed!'}
                        </Text>
                      </Staggered>
                      <View style={{ height: 8 }} />
                      <Staggered animation={interval(0.2, 0.5)}>
                        <Text style={{ fontSize: 15, color: AppColors.primary, fontWeight: '600', textAlign: 'center' }}>
                          {order.isAwaitingAcceptance
                            ? 'Waiting for restaurant confirmation...'
                            : (order.etaLabel ?? 'Your food is being prepared')}
                        </Text>
                      </Staggered>
                      {order.isAwaitingAcceptance && order.confirmationEtaLabel != null && (
                        <>
                          <View style={{ height: 6 }} />
                          <Staggered animation={interval(0.3, 0.6)}>
                            <Text
                              style={{
                                fontSize: 13,
                                color: isDark ? AppColors.textSecondaryDark : palette.fg(AppColors.textSecondaryLight),
                              }}
                            >
                              {order.confirmationEtaLabel}
                            </Text>
                          </Staggered>
                        </>
                      )}
                      <View style={{ height: 32 }} />
                      <Staggered animation={interval(0.4, 0.7)} fill>
                        <OrderInfoCard order={order} />
                      </Staggered>
                      <View style={{ height: 16 }} />
                      <Staggered animation={interval(0.5, 0.8)} fill>
                        <ItemsCard order={order} />
                      </Staggered>
                      <View style={{ height: 16 }} />
                      <Staggered animation={interval(0.6, 0.9)} fill>
                        <ReorderButton order={order} />
                      </Staggered>
                    </View>
                  </ScrollView>
                  <Staggered animation={interval(0.7, 1.0)} beginOffset={0.5} fill>
                    <BottomActions onContinue={continueShopping} onTrack={trackOrder} />
                  </Staggered>
                </View>
              </LinearGradient>
            }
          />
        ),
      })}
    </View>
  );
}

function Staggered({
  animation,
  beginOffset = 30.0,
  fill = false,
  children,
}: {
  animation: { input: number[]; output: number[]; value: Animated.AnimatedInterpolation<number> };
  beginOffset?: number;
  fill?: boolean;
  children: React.ReactNode;
}) {
  const opacity = animation.value.interpolate({
    inputRange: [-10, 0, 1, 10],
    outputRange: [0, 0, 1, 1],
    extrapolate: 'clamp',
  });
  const translateY = animation.value.interpolate({
    inputRange: [0, 1],
    outputRange: [beginOffset, 0],
    extrapolate: 'extend',
  });
  return (
    <Animated.View style={[fill && { alignSelf: 'stretch' }, { opacity, transform: [{ translateY }] }]}>
      {children}
    </Animated.View>
  );
}

/** AnimatedSwitcher(duration: 500ms) with a Fade + Scale transition. */
function FadeScaleSwitcher({ childKey, render }: { childKey: string; render: (key: string) => React.ReactNode }) {
  const [current, setCurrent] = useState(childKey);
  const [previous, setPrevious] = useState<string | null>(null);
  const inAnim = useRef(new Animated.Value(1)).current;
  const outAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (childKey === current) return;
    setPrevious(current);
    setCurrent(childKey);
    inAnim.setValue(0);
    outAnim.setValue(1);
    Animated.parallel([
      Animated.timing(inAnim, { toValue: 1, duration: 500, easing: Easing.linear, useNativeDriver: true }),
      Animated.timing(outAnim, { toValue: 0, duration: 500, easing: Easing.linear, useNativeDriver: true }),
    ]).start(() => setPrevious(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [childKey]);

  return (
    <View style={{ alignItems: 'center', justifyContent: 'center' }}>
      {previous != null && (
        <Animated.View
          key={`prev-${previous}`}
          style={{ position: 'absolute', opacity: outAnim, transform: [{ scale: outAnim }] }}
        >
          {render(previous)}
        </Animated.View>
      )}
      <Animated.View key={current} style={{ opacity: inAnim, transform: [{ scale: inAnim }] }}>
        {render(current)}
      </Animated.View>
    </View>
  );
}

function WaitingAnimation() {
  const controller = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(controller, { toValue: 1, duration: 1000, easing: Easing.linear, useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [controller]);

  const ring = (i: number) => {
    // t = (value + i/3) % 1
    const o = i / 3;
    const t =
      o === 0
        ? controller
        : controller.interpolate({
            inputRange: [0, 1 - o, 1 - o + 0.0001, 1],
            outputRange: [o, 1, 0, o],
          });
    const scale = t.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1.0] });
    const opacity = t.interpolate({ inputRange: [0, 1], outputRange: [1, 0], extrapolate: 'clamp' });
    return (
      <Animated.View
        key={i}
        style={{
          position: 'absolute',
          width: 100,
          height: 100,
          borderRadius: 50,
          borderWidth: 2,
          borderColor: withAlpha(AppColors.primary, 0.5),
          opacity,
          transform: [{ scale }],
        }}
      />
    );
  };

  return (
    <View style={{ width: 100, height: 100, alignItems: 'center', justifyContent: 'center' }}>
      {[0, 1, 2].map(ring)}
      <View
        style={{
          width: 68,
          height: 68,
          borderRadius: 34,
          backgroundColor: AppColors.primary,
          alignItems: 'center',
          justifyContent: 'center',
          shadowColor: AppColors.primary,
          shadowOpacity: 0.4,
          shadowRadius: 7,
          shadowOffset: { width: 0, height: 0 },
          elevation: 6,
        }}
      >
        <Icon name="restaurant_rounded" color={Colors.white} size={34} />
      </View>
    </View>
  );
}

function SuccessBadge() {
  const t = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(t, { toValue: 1, duration: 1200, easing: Easing.linear, useNativeDriver: false }).start();
  }, [t]);

  const input = Array.from({ length: SAMPLES + 1 }, (_, i) => i / SAMPLES);
  const curved = t.interpolate({ inputRange: input, outputRange: input.map(elasticOut) });
  const success = parseColor(AppColors.success);
  const bg = curved.interpolate({
    inputRange: [0, 1],
    outputRange: [toCss({ ...success, a: 0 }), toCss({ ...success, a: 0.12 })],
    extrapolate: 'clamp',
  });
  const glow = curved.interpolate({ inputRange: [0, 0.8, 1.8], outputRange: [0, 0, 0.3], extrapolate: 'clamp' });

  return (
    <Animated.View
      style={{
        width: 100,
        height: 100,
        borderRadius: 50,
        backgroundColor: bg,
        alignItems: 'center',
        justifyContent: 'center',
        shadowColor: AppColors.success,
        shadowOpacity: glow,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 0 },
        transform: [{ scale: curved }],
      }}
    >
      <View
        style={{
          width: 68,
          height: 68,
          borderRadius: 34,
          backgroundColor: AppColors.success,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name="check_rounded" color={Colors.white} size={40} />
      </View>
    </Animated.View>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  const isDark = useAppTheme().isDark;
  const palette = usePalette();
  return (
    <View
      style={[
        {
          width: '100%',
          padding: 20,
          backgroundColor: isDark ? AppColors.cardDark : palette.bg(Colors.white),
          borderRadius: 20,
        },
        !isDark && {
          shadowColor: '#000000',
          shadowOpacity: 0.078,
          shadowRadius: 10,
          shadowOffset: { width: 0, height: 8 },
          elevation: 10,
        },
      ]}
    >
      {children}
    </View>
  );
}

function paymentLabel(method: string): string {
  switch (method) {
    case 'cash':
      return 'Cash on Delivery';
    case 'razorpay':
      return 'UPI / Card';
    case 'razorpay_qr':
      return 'Pay on delivery (QR)';
    case 'wallet':
      return 'Quick Spicy Wallet';
    default:
      return method;
  }
}

function OrderInfoCard({ order }: { order: OrderModel }) {
  const isDark = useAppTheme().isDark;
  const textColor = isDark ? Colors.white : AppColors.textPrimaryLight;
  const secondary = isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight;

  const row = (icon: string, label: string, value: string) => (
    <View key={label} style={{ paddingVertical: 10, flexDirection: 'row', alignItems: 'flex-start' }}>
      <View style={{ padding: 8, backgroundColor: withAlpha(AppColors.primary, 0.1), borderRadius: 10 }}>
        <Icon name={icon} size={18} color={AppColors.primary} />
      </View>
      <View style={{ width: 14 }} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 12, color: secondary }}>{label}</Text>
        <View style={{ height: 4 }} />
        <Text style={{ fontSize: 14, fontWeight: '700', color: textColor }}>{value}</Text>
      </View>
    </View>
  );

  const rows: React.ReactNode[] = [];
  if (order.orderNumber.length > 0) rows.push(row('receipt_long_outlined', 'Order ID', `#${order.orderNumber}`));
  if (order.restaurantName.length > 0) rows.push(row('storefront_outlined', 'Restaurant', order.restaurantName));
  if (order.paymentMethod.length > 0) rows.push(row('payments_outlined', 'Payment', paymentLabel(order.paymentMethod)));
  if (order.deliveryAddress.length > 0) rows.push(row('location_on_outlined', 'Delivering to', order.deliveryAddress));
  if (rows.length === 0) return null;
  return (
    <Card>
      <View>{rows}</View>
    </Card>
  );
}

function fmt(val: number): string {
  if (val % 1 === 0) return `₹${Math.trunc(val)}`;
  return `₹${val.toFixed(2)}`;
}

/** Dart `rate % 1 == 0 ? rate.toInt() : rate`. */
function rateLabel(rate: number): string {
  return rate % 1 === 0 ? `${Math.trunc(rate)}` : `${rate}`;
}

function ItemsCard({ order }: { order: OrderModel }) {
  const theme = useAppTheme();
  if (order.items.length === 0) return null;
  const isDark = theme.isDark;
  const textColor = isDark ? Colors.white : AppColors.textPrimaryLight;
  const secondary = isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight;
  const itemTotalVal = order.effectiveItemTotal;

  const divider = (
    <View style={{ paddingVertical: 8 }}>
      <View style={{ height: 16, justifyContent: 'center' }}>
        <View style={{ height: 1, backgroundColor: theme.dividerColor }} />
      </View>
    </View>
  );

  const billRow = (label: string, value: string, valueColor: string, labelColor: string) => (
    <View
      key={label}
      style={{ paddingVertical: 4, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}
    >
      <Text style={{ fontSize: 13, color: labelColor }}>{label}</Text>
      <Text style={{ fontSize: 13, fontWeight: '600', color: valueColor }}>{value}</Text>
    </View>
  );

  return (
    <Card>
      <Text style={{ fontSize: 13, fontWeight: '800', letterSpacing: 0.5, color: secondary }}>YOUR ORDER</Text>
      <View style={{ height: 16 }} />
      {order.items.map((item, idx) => (
        <View key={idx} style={{ paddingBottom: 12, flexDirection: 'row', alignItems: 'flex-start' }}>
          <View
            style={{
              paddingHorizontal: 8,
              paddingVertical: 4,
              backgroundColor: withAlpha(AppColors.primary, 0.1),
              borderRadius: 6,
            }}
          >
            <Text style={{ fontWeight: '700', color: AppColors.primary, fontSize: 13 }}>{`${item.quantity}×`}</Text>
          </View>
          <View style={{ width: 12 }} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 14, fontWeight: '600', color: textColor }}>
              {item.variants.length === 0 ? item.name : `${item.name} (${item.variants.join(', ')})`}
            </Text>
            {item.addons.map((addon, i) => (
              <React.Fragment key={i}>
                <View style={{ height: 2 }} />
                <Text style={{ fontSize: 12, color: secondary }}>{`+ ${addon}`}</Text>
              </React.Fragment>
            ))}
          </View>
          <Text style={{ fontSize: 14, fontWeight: '600', color: textColor }}>{fmt(item.lineTotal)}</Text>
        </View>
      ))}
      {divider}
      <Text style={{ fontSize: 14, fontWeight: '800', color: textColor }}>Bill Details</Text>
      <View style={{ height: 12 }} />
      {billRow('Item Total', fmt(itemTotalVal), textColor, secondary)}
      {order.addonTotal > 0 && billRow('Add-ons', fmt(order.addonTotal), textColor, secondary)}
      {order.packingCharge > 0 && billRow('Packing Charges', fmt(order.packingCharge), textColor, secondary)}
      {order.deliveryCharge + order.deliveryDiscount > 0 && billRow('Delivery Fee', fmt(order.deliveryCharge + order.deliveryDiscount), textColor, secondary)}
      {order.platformFee > 0 && billRow('Platform Fee', fmt(order.platformFee), textColor, secondary)}
      {order.itemTax > 0 && billRow(order.gstRate > 0 ? `GST (${rateLabel(order.gstRate)}%)` : 'GST', fmt(order.itemTax), textColor, secondary)}
      {order.deliveryFeeGst > 0 &&
        billRow(order.deliveryFeeGstRate > 0 ? `Taxes (${rateLabel(order.deliveryFeeGstRate)}%)` : 'Taxes', fmt(order.deliveryFeeGst), textColor, secondary)}
      {order.rewardDiscount > 0 && billRow('Discount', `-${fmt(order.rewardDiscount)}`, AppColors.success, secondary)}
      {offerRows(order.appliedOffers, order.couponDiscount).map((row) => (
        <React.Fragment key={row.label}>{billRow(row.label, `-${fmt(row.amount)}`, AppColors.success, secondary)}</React.Fragment>
      ))}
      {order.walletUsed > 0 && billRow('Wallet Discount', `-${fmt(order.walletUsed)}`, AppColors.success, secondary)}
      {order.driverTip > 0 && billRow('Tip', fmt(order.driverTip), textColor, secondary)}
      {order.roundOff > 0 && billRow('Round off', `-${fmt(order.roundOff)}`, textColor, secondary)}
      {divider}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={{ fontSize: 16, fontWeight: '700', color: textColor }}>Total Paid</Text>
        <Text style={{ fontSize: 18, fontWeight: '900', color: AppColors.primary }}>{fmt(order.total)}</Text>
      </View>
    </Card>
  );
}

function ReorderButton({ order }: { order: OrderModel }) {
  const ref = useProviderRef();
  const [isPressed, setIsPressed] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const mounted = useRef(true);
  const pressAnim = useRef(new Animated.Value(0)).current;
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );
  useEffect(() => {
    Animated.timing(pressAnim, {
      toValue: isPressed ? 1 : 0,
      duration: 150,
      easing: Easing.linear,
      useNativeDriver: false,
    }).start();
  }, [isPressed, pressAnim]);

  if (order.items.length === 0 || !order.isDelivered) return null;

  const onTap = async () => {
    Haptics.medium();
    setIsLoading(true);
    try {
      const added = await reorderIntoCart(order, ref);
      if (!mounted.current || !added) return;
      void router.push(RouteNames.cart);
    } finally {
      if (mounted.current) setIsLoading(false);
    }
  };

  const primary = parseColor(AppColors.primary);
  const bg = pressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [toCss({ ...primary, a: 0 }), toCss({ ...primary, a: 0.05 })],
  });

  return (
    <Pressable
      onPressIn={() => setIsPressed(true)}
      onPressOut={() => setIsPressed(false)}
      onPress={isLoading ? undefined : () => void onTap()}
    >
      <Animated.View
        style={{
          width: '100%',
          paddingVertical: 16,
          backgroundColor: bg,
          borderRadius: 16,
          borderWidth: 1.5,
          borderColor: withAlpha(AppColors.primary, 0.3),
        }}
      >
        {isLoading ? (
          <View style={{ alignItems: 'center', justifyContent: 'center', height: 20 }}>
            <ActivityIndicator size="small" color={AppColors.primary} />
          </View>
        ) : (
          <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center' }}>
            <Icon name="replay_rounded" color={AppColors.primary} size={20} />
            <View style={{ width: 8 }} />
            <Text style={{ color: AppColors.primary, fontWeight: '700', fontSize: 15 }}>Reorder these items</Text>
          </View>
        )}
      </Animated.View>
    </Pressable>
  );
}

function PulseButton({ children }: { children: React.ReactNode }) {
  const ctrl = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(ctrl, { toValue: 1, duration: 2000, easing: Easing.linear, useNativeDriver: true }),
        Animated.timing(ctrl, { toValue: 0, duration: 2000, easing: Easing.linear, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [ctrl]);
  const scale = ctrl.interpolate({ inputRange: [0, 1], outputRange: [1.0, 1.03] });
  return <Animated.View style={{ transform: [{ scale }] }}>{children}</Animated.View>;
}

function BottomActions({ onContinue, onTrack }: { onContinue: () => void; onTrack: () => void }) {
  const isDark = useAppTheme().isDark;
  const palette = usePalette();
  return (
    <View
      style={{
        paddingLeft: 20,
        paddingTop: 16,
        paddingRight: 20,
        paddingBottom: 24,
        backgroundColor: isDark ? AppColors.cardDark : palette.bg(Colors.white),
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
        shadowColor: '#000000',
        shadowOpacity: isDark ? 0.26 : 0.078,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: -5 },
        elevation: 10,
        flexDirection: 'row',
        alignItems: 'center',
      }}
    >
      <View style={{ flex: 1 }}>
        <Pressable
          onPress={onContinue}
          style={{
            paddingVertical: 16,
            minHeight: 40,
            borderRadius: 16,
            borderWidth: 1.5,
            borderColor: isDark ? AppColors.borderDark : palette.line(AppColors.borderLight),
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text
            numberOfLines={1}
            style={{
              color: isDark ? Colors.white : palette.fg(AppColors.textPrimaryLight),
              fontWeight: '700',
              fontSize: 14,
            }}
          >
            Continue Shopping
          </Text>
        </Pressable>
      </View>
      <View style={{ width: 12 }} />
      <View style={{ flex: 1 }}>
        <PulseButton>
          <Pressable
            onPress={onTrack}
            style={{
              minHeight: 56,
              paddingVertical: 16,
              borderRadius: 16,
              backgroundColor: AppColors.primary,
              alignItems: 'center',
              justifyContent: 'center',
              shadowColor: AppColors.primary,
              shadowOpacity: 0.5,
              shadowRadius: 4,
              shadowOffset: { width: 0, height: 2 },
              elevation: 4,
            }}
          >
            <Text style={{ color: Colors.white, fontWeight: '700', fontSize: 15, letterSpacing: 0.5 }}>Track Order</Text>
          </Pressable>
        </PulseButton>
      </View>
    </View>
  );
}

function MinimalSuccess({ onContinue, onTrack }: { onContinue: () => void; onTrack: () => void }) {
  const palette = usePalette();
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <View style={{ flex: 1 }} />
      <SuccessBadge />
      <View style={{ height: 24 }} />
      <Text style={{ fontSize: 28, fontWeight: '900' }}>Order placed!</Text>
      <View style={{ height: 8 }} />
      <Text style={{ fontSize: 15, color: palette.fg(AppColors.textSecondaryLight) }}>
        Your order was placed successfully.
      </Text>
      <View style={{ flex: 1 }} />
      <View style={{ alignSelf: 'stretch' }}>
        <BottomActions onContinue={onContinue} onTrack={onTrack} />
      </View>
    </View>
  );
}

function SuccessScaffold({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[StyleSheet.absoluteFill, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>{children}</View>
  );
}
