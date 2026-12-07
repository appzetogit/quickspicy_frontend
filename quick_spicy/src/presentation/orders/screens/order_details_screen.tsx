import React, { useEffect, useRef, useState } from 'react';
import { Dimensions, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import ConfettiCannon from 'react-native-confetti-cannon';
import Svg, { Circle } from 'react-native-svg';
import { useListen, useProviderRef, useWatch } from '../../../core/state/riverpod';
import { Haptics } from '../../../core/utils/haptics';
import { OrderModel } from '../../../data/models/order_model';
import { Icon } from '../../../ui/Icon';
import { showDialog, showModalBottomSheet } from '../../../ui/overlay';
import { usePopScope } from '../../../ui/pop_scope';
import { buildLocation, router } from '../../../ui/router';
import { Text, TextInput } from '../../../ui/Text';
import { AppColors, Colors, usePalette, withAlpha } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import { useAppRefreshControl } from '../../common_widgets/app_refresh_indicator';
import { AppSnackbar } from '../../common_widgets/app_snackbar';
import { EmptyStateWidget } from '../../common_widgets/empty_state_widget';
import { SkeletonOrderTracking } from '../../common_widgets/skeleton_loading';
import { RouteNames } from '../../navigation/route_names';
import { reorderIntoCart } from '../utils/reorder';
import { OrderStatusCard, RefundSummaryCard } from '../widgets/order_status_card';
import { orderDetailProvider, ordersViewModelProvider } from '../viewmodels/orders_viewmodel';
import { CelebrationEffect } from '../widgets/celebration_painter';
import { OrderDetailsHeader, leaveOrderDetails } from '../widgets/order_details_header';
import { OrderBillScreen, downloadInvoice } from './order_bill_screen';
import { OrderTimelineCard } from '../widgets/order_timeline_card';
import { PriceDetailsCard } from '../widgets/price_details_card';
import { PreviousConversationsCard } from '../widgets/previous_conversations_card';
import { leaveCancelledOrder } from '../utils/cancelled_order_exit';

export interface OrderDetailsScreenProps {
  orderId: string;
  isNewOrder?: boolean;
}

const CONFETTI_COLORS = ['#E64100', '#FFB703', '#E63946', '#8E44AD', '#2ECC71', '#FF007F'];

export function OrderDetailsScreen({ orderId, isNewOrder = false }: OrderDetailsScreenProps) {
  const theme = useAppTheme();
  const palette = usePalette();
  const ref = useProviderRef();
  const { width } = useWindowDimensions();
  const isDark = theme.isDark;
  const mounted = useRef(true);

  const [showCelebration] = useState(isNewOrder);
  const [showBanner, setShowBanner] = useState(isNewOrder);
  const [downloading, setDownloading] = useState(false);
  const confettiTop = useRef<ConfettiCannon>(null);
  const confettiLeft = useRef<ConfettiCannon>(null);
  const confettiRight = useRef<ConfettiCannon>(null);

  useEffect(() => {
    mounted.current = true;
    if (isNewOrder) {
      // _triggerCelebration: post-frame
      requestAnimationFrame(() => {
        Haptics.success();
        confettiTop.current?.start();
        confettiLeft.current?.start();
        confettiRight.current?.start();
      });
    }
    return () => {
      mounted.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const orderAsync = useWatch(orderDetailProvider(orderId));

  // Cancelled while open — by support, the restaurant, or the timeout — so
  // there is nothing left to do here. Only on the change, so opening an order
  // that was cancelled long ago still shows it.
  useListen(orderDetailProvider(orderId), (previous, next) => {
    const was = previous?.value;
    const now = next.value;
    if (was == null || now == null) return;
    if (was.isCancelled || !now.isCancelled) return;
    leaveCancelledOrder({ orderId, message: now.cancellationReason });
  });

  // A just-placed order goes back to the order list, never the checkout it
  // came from. Anything else goes back one step.
  usePopScope({
    // Nothing behind it (opened from a link): Orders, not out of the app.
    canPop: !isNewOrder && router.canPop(),
    onPopInvoked: (didPop) => {
      if (!didPop) router.go(RouteNames.orders);
    },
  });

  const refreshControl = useAppRefreshControl(async () => {
    ref.invalidate(orderDetailProvider(orderId));
    await ref.read(orderDetailProvider(orderId).future);
  });

  const showCancelDialog = () => {
    let reason = '';
    void showDialog<void>({
      builder: (close) => (
        <CancelOrderDialog
          onReasonChanged={(t) => (reason = t)}
          onKeep={() => close()}
          onCancel={async () => {
            close();
            const err = await ref.read(ordersViewModelProvider.notifier).cancelOrder(orderId, { reason });
            if (mounted.current) {
              if (err != null) {
                AppSnackbar.error(err);
              } else {
                leaveCancelledOrder({ orderId, message: 'Order cancelled successfully.', byCustomer: true });
              }
            }
          }}
        />
      ),
    });
  };

  const handleReorder = async (order: OrderModel) => {
    Haptics.medium();
    const added = await reorderIntoCart(order, ref);
    if (!mounted.current || !added) return;
    void router.push(RouteNames.cart);
  };

  const scaffoldBg = isDark ? AppColors.backgroundDark : '#F4F5F7';
  const barFg = isDark ? Colors.white : palette.fg(AppColors.textPrimaryLight);
  const barBg = isDark ? AppColors.backgroundDark : palette.bg(AppColors.surfaceLight);

  return (
    <View style={{ flex: 1, backgroundColor: scaffoldBg }}>
      {orderAsync.when({
        // Background refreshes can fail on a flaky network; keep showing the
        // last good copy rather than replacing the screen with an error.
        skipError: orderAsync.hasValue,
        loading: () => (
          <View style={{ flex: 1, backgroundColor: scaffoldBg }}>
            <PlainAppBar
              backgroundColor={barBg}
              foreground={barFg}
              onBack={() => leaveOrderDetails({ isNewOrder })}
            />
            <SkeletonOrderTracking />
          </View>
        ),
        error: () => (
          <View style={{ flex: 1, backgroundColor: scaffoldBg }}>
            <PlainAppBar
              backgroundColor={barBg}
              foreground={barFg}
              title="Order Details"
              onBack={() => leaveOrderDetails({ isNewOrder })}
            />
            <EmptyStateWidget
              icon="receipt_long_rounded"
              title="Order details unavailable"
              subtitle="We couldn't load this order right now. Please check your connection and try again."
            />
          </View>
        ),
        data: (order) => {
          const mainScaffold = (
            <View style={{ flex: 1, backgroundColor: scaffoldBg }}>
              <OrderDetailsHeader order={order} isNewOrder={isNewOrder} />
              <ScrollView style={{ flex: 1 }} refreshControl={refreshControl} alwaysBounceVertical>
                {showBanner && !order.isDelivered && !order.isCancelled && (
                  <>
                    <View style={{ paddingLeft: 16, paddingTop: 12, paddingRight: 16 }}>
                      <LinearGradient
                        colors={[AppColors.primary, withAlpha(AppColors.primary, 0.85)]}
                        start={{ x: 0, y: 0.5 }}
                        end={{ x: 1, y: 0.5 }}
                        style={{
                          paddingHorizontal: 16,
                          paddingVertical: 12,
                          borderRadius: 16,
                          flexDirection: 'row',
                          alignItems: 'center',
                          shadowColor: AppColors.primary,
                          shadowOpacity: 0.35,
                          shadowRadius: 5,
                          shadowOffset: { width: 0, height: 4 },
                          elevation: 5,
                        }}
                      >
                        <View style={{ padding: 8, backgroundColor: Colors.white24, borderRadius: 999 }}>
                          <Text style={{ fontSize: 22 }}>🎉</Text>
                        </View>
                        <View style={{ width: 12 }} />
                        <View style={{ flex: 1 }}>
                          <Text style={{ color: Colors.white, fontWeight: '900', fontSize: 15 }}>
                            Order Placed Successfully!
                          </Text>
                          <View style={{ height: 2 }} />
                          <Text style={{ color: 'rgba(255,255,255,0.902)', fontSize: 12, fontWeight: '500' }}>
                            {order.isAwaitingAcceptance
                              ? 'Waiting for the restaurant to accept your order'
                              : 'The restaurant has accepted your order'}
                          </Text>
                        </View>
                        <Pressable onPress={() => setShowBanner(false)}>
                          <Icon name="close_rounded" color={Colors.white70} size={20} />
                        </Pressable>
                      </LinearGradient>
                    </View>
                    <View style={{ height: 4 }} />
                  </>
                )}

                {/* Who cancelled, why, and where the refund went — or, while
                    the order is live, its status and ETA (QA #136). */}
                {(order.isCancelled || order.isActive) && (
                  <View style={{ paddingHorizontal: 16, paddingTop: 12, marginBottom: -12 }}>
                    <OrderStatusCard order={order} />
                    {order.isCancelled && <RefundSummaryCard order={order} />}
                  </View>
                )}

                {/* Top Restaurant & Delivery Address Timeline Card */}
                <OrderTimelineCard order={order} />

                <View style={{ height: 16 }} />

                {/* Bill Details Card */}
                <View style={{ paddingHorizontal: 16 }}>
                  <PriceDetailsCard order={order} />
                </View>

                {/* The customer's copy of the bill — only once the order is
                    delivered; before that it would read "payment pending" for a
                    cash order still on its way. */}
                {order.isDelivered && (
                  <View style={{ paddingLeft: 16, paddingTop: 8, paddingRight: 16, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' }}>
                    <Pressable
                      onPress={() => {
                        Haptics.light();
                        openOrderBill(order);
                      }}
                      style={{
                        height: 40,
                        paddingLeft: 12,
                        paddingRight: 16,
                        borderRadius: 20,
                        flexDirection: 'row',
                        alignItems: 'center',
                      }}
                    >
                      <Icon name="receipt_long_rounded" color={AppColors.primary} size={18} />
                      <View style={{ width: 8 }} />
                      <Text style={{ color: AppColors.primary, fontWeight: '700', fontSize: 16, letterSpacing: 0.5 }}>
                        View bill
                      </Text>
                    </Pressable>
                    <Pressable
                      disabled={downloading}
                      onPress={async () => {
                        Haptics.light();
                        setDownloading(true);
                        await downloadInvoice(order.id, order.orderNumber);
                        setDownloading(false);
                      }}
                      style={{
                        height: 40,
                        paddingLeft: 12,
                        paddingRight: 16,
                        borderRadius: 20,
                        flexDirection: 'row',
                        alignItems: 'center',
                        opacity: downloading ? 0.5 : 1,
                      }}
                    >
                      <Icon name="file_download_outlined" color={AppColors.primary} size={18} />
                      <View style={{ width: 8 }} />
                      <Text style={{ color: AppColors.primary, fontWeight: '700', fontSize: 16, letterSpacing: 0.5 }}>
                        {downloading ? 'Downloading…' : 'Download invoice'}
                      </Text>
                    </Pressable>
                  </View>
                )}

                <View style={{ height: 16 }} />

                {/* Previous Conversations Threads Section */}
                <View style={{ paddingHorizontal: 16 }}>
                  <PreviousConversationsCard orderId={order.id} />
                </View>

                <View style={{ height: 40 }} />
              </ScrollView>

              {/* Bottom Action Bar */}
              <BottomActionBar
                order={order}
                isDark={isDark}
                onCancel={showCancelDialog}
                onReorder={() => void handleReorder(order)}
              />
            </View>
          );

          return (
            <View style={{ flex: 1 }}>
              {showCelebration ? <CelebrationEffect child={mainScaffold} /> : mainScaffold}
            </View>
          );
        },
      })}

      {/* RN: confetti package → react-native-confetti-cannon; one burst per
          cannon (Flutter emitted for 2s at the same origins). */}
      {isNewOrder && (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} pointerEvents="none">
          {/* Top Center Confetti Rain */}
          <ConfettiCannon
            ref={confettiTop}
            count={36}
            origin={{ x: width / 2, y: -10 }}
            autoStart={false}
            fadeOut
            explosionSpeed={350}
            fallSpeed={3000}
            colors={[...CONFETTI_COLORS, Colors.white]}
          />
          {/* Top Left Confetti Cannon */}
          <ConfettiCannon
            ref={confettiLeft}
            count={24}
            origin={{ x: 0, y: -10 }}
            autoStart={false}
            fadeOut
            explosionSpeed={350}
            fallSpeed={2600}
            colors={CONFETTI_COLORS}
          />
          {/* Top Right Confetti Cannon */}
          <ConfettiCannon
            ref={confettiRight}
            count={24}
            origin={{ x: width, y: -10 }}
            autoStart={false}
            fadeOut
            explosionSpeed={350}
            fallSpeed={2600}
            colors={CONFETTI_COLORS}
          />
        </View>
      )}
    </View>
  );
}

/**
 * RN: Dart pushed `OrderBillScreen` with Navigator.push(MaterialPageRoute).
 * Until it has a router entry it is shown as a full-height sheet.
 */
function openOrderBill(order: OrderModel) {
  void router.push(buildLocation(`/orders/bill/${order.id}`, { orderNumber: order.orderNumber }));
}

function PlainAppBar({
  backgroundColor,
  foreground,
  title,
  onBack,
}: {
  backgroundColor: string;
  foreground: string;
  title?: string;
  onBack: () => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: insets.top, backgroundColor }}>
      <View style={{ height: 56, flexDirection: 'row', alignItems: 'center' }}>
        <Pressable onPress={onBack} style={{ width: 56, height: 56, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="arrow_back_rounded" color={foreground} size={24} />
        </Pressable>
        <View style={{ flex: 1, alignItems: 'center' }}>
          {title != null && (
            <Text numberOfLines={1} style={{ fontSize: 18, fontWeight: '800', color: foreground }}>
              {title}
            </Text>
          )}
        </View>
        <View style={{ width: 56 }} />
      </View>
    </View>
  );
}

function BottomActionBar({
  order,
  isDark,
  onCancel,
  onReorder,
}: {
  order: OrderModel;
  isDark: boolean;
  onCancel: () => void;
  onReorder: () => void;
}) {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  // Reorder is offered only for a delivered order; a cancelled one gets no bar.
  if (!order.isActive && !order.isDelivered) return null;
  return (
    <View
      style={{
        paddingHorizontal: 16,
        paddingTop: 10,
        paddingBottom: 10 + insets.bottom,
        backgroundColor: isDark ? AppColors.surfaceDark : palette.bg(AppColors.surfaceLight),
        borderTopWidth: 1,
        borderTopColor: isDark ? AppColors.borderDark : palette.line(AppColors.borderLight),
      }}
    >
      {order.isActive ? (
        // Rebuilt every second while the cancel window is open, so the
        // countdown runs and the button leaves on time.
        <CancelWindow
          order={order}
          builder={(left) => (
            <View style={{ flexDirection: 'row' }}>
              {order.canCancel && (
                <>
                  <View style={{ flex: 1 }}>
                    <CancelButton left={left} onPressed={onCancel} />
                  </View>
                  <View style={{ width: 12 }} />
                </>
              )}
              <View style={{ flex: 2 }}>
                <Pressable
                  onPress={() => {
                    Haptics.medium();
                    void router.push(`/orders/track/${order.id}`);
                  }}
                  style={{
                    // Same height as the cancel button beside it.
                    height: 52,
                    borderRadius: 24,
                    backgroundColor: AppColors.primary,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Text style={{ color: Colors.white, fontWeight: '700', fontSize: 15, letterSpacing: 0.5 }}>
                    TRACK LIVE
                  </Text>
                </Pressable>
              </View>
            </View>
          )}
        />
      ) : (
        <Pressable
          onPress={onReorder}
          style={{ height: 44, width: '100%', alignItems: 'center', justifyContent: 'center', borderRadius: 22 }}
        >
          <Text style={{ color: AppColors.primary, fontSize: 16, fontWeight: '800', letterSpacing: 0.8 }}>REORDER</Text>
        </Pressable>
      )}
    </View>
  );
}

/**
 * Rebuilds [builder] every second while [order]'s cancel window is open,
 * with the time left, so the CANCEL countdown ticks and the button drops out
 * the moment the minute is up. Idle once the window has closed.
 */
function CancelWindow({ order, builder }: { order: OrderModel; builder: (leftMs: number) => React.ReactElement }) {
  const [, setTick] = useState(0);
  const orderRef = useRef(order);
  orderRef.current = order;
  useEffect(() => {
    const timer = setInterval(() => {
      setTick((n) => n + 1);
      if (orderRef.current.cancelTimeLeft === 0) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, []);
  return builder(order.cancelTimeLeft);
}

const RED = '#DC2626';

/**
 * Cancel, with the minute it is open for: a ring that empties as the time
 * runs out and "0:45 left" under the label. Same height and pill shape as
 * the Track Live button beside it.
 */
function CancelButton({ left, onPressed }: { left: number; onPressed: () => void }) {
  const palette = usePalette();
  const fraction = Math.max(0, Math.min(1, left / OrderModel.cancelWindow));
  const totalSeconds = Math.floor(left / 1000);
  const clock = `${Math.floor(totalSeconds / 60)}:${String(totalSeconds % 60).padStart(2, '0')}`;

  const size = 22;
  const stroke = 2.5;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;

  return (
    <Pressable
      onPress={onPressed}
      style={{
        height: 52,
        borderRadius: 26,
        overflow: 'hidden',
        backgroundColor: palette.bg('#FEF2F2'),
        borderWidth: 1,
        borderColor: palette.line('#FCA5A5'),
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Svg width={size} height={size}>
        <Circle cx={size / 2} cy={size / 2} r={radius} stroke={withAlpha(RED, 0.15)} strokeWidth={stroke} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={RED}
          strokeWidth={stroke}
          fill="none"
          strokeDasharray={`${circumference} ${circumference}`}
          strokeDashoffset={circumference * (1 - fraction)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      <View style={{ width: 8 }} />
      <View style={{ flexShrink: 1 }}>
        <Text numberOfLines={1} style={{ color: RED, fontSize: 14, fontWeight: '800', lineHeight: 14 * 1.1 }}>
          Cancel
        </Text>
        <Text
          numberOfLines={1}
          style={{ color: withAlpha(RED, 0.75), fontSize: 11, fontWeight: '600', fontVariant: ['tabular-nums'] }}
        >
          {`${clock} left`}
        </Text>
      </View>
    </Pressable>
  );
}

/** AlertDialog('Cancel Order') with an optional reason field. */
function CancelOrderDialog({
  onReasonChanged,
  onKeep,
  onCancel,
}: {
  onReasonChanged: (t: string) => void;
  onKeep: () => void;
  onCancel: () => void;
}) {
  const theme = useAppTheme();
  const [reason, setReason] = useState('');
  const [focused, setFocused] = useState(false);
  const labelColor = focused ? theme.colorScheme.primary : theme.hintColor;
  const floating = focused || reason.length > 0;

  return (
    <View>
      <Text style={{ fontSize: 24, fontWeight: '400', color: theme.colorScheme.onSurface }}>Cancel Order</Text>
      <View style={{ height: 16 }} />
      <Text>Are you sure you want to cancel this order?</Text>
      <View style={{ height: 12 }} />
      <View>
        <TextInput
          value={reason}
          onChangeText={(t) => {
            setReason(t);
            onReasonChanged(t);
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={{
            fontSize: 16,
            borderWidth: focused ? 2 : 1,
            borderColor: focused ? theme.colorScheme.primary : theme.colorScheme.outline,
            borderRadius: 4,
            paddingHorizontal: 12,
            paddingVertical: 16,
          }}
        />
        <View
          pointerEvents="none"
          style={
            floating
              ? { position: 'absolute', left: 8, top: -9, paddingHorizontal: 4, backgroundColor: theme.isDark ? '#2B2930' : '#FFFFFF' }
              : { position: 'absolute', left: 12, top: 0, bottom: 0, right: 12, justifyContent: 'center' }
          }
        >
          <Text numberOfLines={1} style={{ fontSize: floating ? 12 : 16, color: labelColor }}>
            Reason for cancellation (optional)
          </Text>
        </View>
      </View>
      <View style={{ height: 24 }} />
      {/* The theme's ElevatedButton minimumSize is (infinity, 56), so the
          OverflowBar stacks the actions, end-aligned. */}
      <View style={{ alignItems: 'flex-end' }}>
        <Pressable onPress={onKeep} style={{ height: 40, paddingHorizontal: 12, justifyContent: 'center' }}>
          <Text style={{ color: theme.colorScheme.primary, fontSize: 16, fontWeight: '600', letterSpacing: 0.5 }}>
            NO, KEEP ORDER
          </Text>
        </Pressable>
        <View style={{ height: 8 }} />
        <Pressable
          onPress={onCancel}
          style={{
            alignSelf: 'stretch',
            height: 56,
            borderRadius: 24,
            backgroundColor: Colors.redAccent,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ color: Colors.white, fontSize: 16, fontWeight: '600', letterSpacing: 0.5 }}>CANCEL ORDER</Text>
        </Pressable>
      </View>
    </View>
  );
}
