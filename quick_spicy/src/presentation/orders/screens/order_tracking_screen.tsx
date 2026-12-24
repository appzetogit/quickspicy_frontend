import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useIsFocused } from '@react-navigation/native';
import { orderPlacedSound } from '../../../core/utils/order_placed_sound';
import { useListen, useProviderRef, useWatch } from '../../../core/state/riverpod';
import { dialIndian } from '../../../core/utils/indian_phone';
import { Haptics } from '../../../core/utils/haptics';
import type { OrderDelay, OrderModel } from '../../../data/models/order_model';
import type { PromoBannerModel } from '../../../data/models/promo_banner_model';
import { Icon } from '../../../ui/Icon';
import { router } from '../../../ui/router';
import { showModalBottomSheet } from '../../../ui/overlay';
import { Text } from '../../../ui/Text';
import { AppColors, Colors, usePalette, withAlpha, type Palette } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import { ChatUnreadBadge } from '../../chat/widgets/chat_unread_badge';
import { ChatArgs } from '../../chat/screens/chat_screen';
import { useAppRefreshControl } from '../../common_widgets/app_refresh_indicator';
import { AppSnackbar } from '../../common_widgets/app_snackbar';
import { ImageCategory, SmartImage } from '../../common_widgets/smart_image';
import { trackingBannersProvider } from '../../home/viewmodels/banners_viewmodel';
import { PromoBannerCarousel } from '../../home/widgets/promo_banner_carousel';
import { RouteNames } from '../../navigation/route_names';
import { orderTrackingProvider } from '../viewmodels/order_tracking_viewmodel';
import { LiveTrackingMap } from '../widgets/live_tracking_map';
import { OrderTimelineCard } from '../widgets/order_timeline_card';
import { PriceDetailsCard } from '../widgets/price_details_card';
import { TrackingAdKind, TrackingAdSlot } from '../widgets/tracking_ad_slot';
import { leaveCancelledOrder } from '../utils/cancelled_order_exit';
import { CancelButton, CancelWindow, showCancelOrderDialog } from '../widgets/cancel_order';
import { leaveOrderDetails } from '../widgets/order_details_header';
import { usePopScope } from '../../../ui/pop_scope';

export interface OrderTrackingScreenProps {
  orderId: string;
  /** Just placed: checkout lands here, and back goes to the order list. */
  isNewOrder?: boolean;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatTime(at: Date | null | undefined): string {
  if (at == null) return '—';
  const h = at.getHours() % 12 === 0 ? 12 : at.getHours() % 12;
  const m = String(at.getMinutes()).padStart(2, '0');
  const period = at.getHours() >= 12 ? 'PM' : 'AM';
  return `${h}:${m} ${period}`;
}

function formatDate(at: Date | null | undefined): string {
  if (at == null) return '—';
  return `${String(at.getDate()).padStart(2, '0')} ${MONTHS[at.getMonth()]} ${at.getFullYear()}`;
}

function formatDeliveryWindow(order: OrderModel | null): string {
  if (order == null) return '—';
  if (order.deliveredAt != null) {
    return `Delivered at ${formatTime(order.deliveredAt)}`;
  }
  // The server's ETA counts from now (the rider's live position), not from
  // when the order was placed.
  const mins = order.etaMinutes;
  if (mins != null && mins > 0) {
    // An estimate (prep time + ride), so it reads as one.
    return `Around ${formatTime(new Date(Date.now() + mins * 60000))}`;
  }
  return '—';
}

/**
 * Which of the four tracking steps the order has reached, or -1 before the
 * restaurant accepts (the "placed" moment is a notification, not a step).
 *   0 Accepted, being prepared   1 Ready   2 Picked up, on the way   3 Delivered
 */
function getStepIndex(status: string): number {
  switch (status.toLowerCase()) {
    case 'confirmed':
    case 'preparing':
      return 0;
    case 'ready_for_pickup':
    case 'reached_pickup':
      return 1;
    case 'picked_up':
    case 'out_for_delivery':
    case 'en_route_to_delivery':
    case 'reached_drop':
    case 'at_drop':
      return 2;
    case 'delivered':
    case 'completed':
      return 3;
    default:
      return -1;
  }
}

/** BoxShadow(black 3%, blur 6/8, offset (0, 2)). */
const softShadow = (blur: number, opacity = 0.03) => ({
  shadowColor: '#000000',
  shadowOpacity: opacity,
  shadowRadius: blur / 2,
  shadowOffset: { width: 0, height: 2 },
  elevation: 1,
});

export function OrderTrackingScreen({ orderId, isNewOrder = false }: OrderTrackingScreenProps) {
  const { height: screenHeight } = useWindowDimensions();
  const theme = useAppTheme();
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const ref = useProviderRef();
  const isDark = theme.isDark;
  const navigatedToDelivered = useRef(false);
  const mounted = useRef(true);
  const [mapTouched, setMapTouched] = useState(false);

  useEffect(() => {
    mounted.current = true;
    // Opens the socket tracking room, fetches the order + route, and starts
    // the rider position stream. Deferred so it runs after the first frame.
    return () => {
      mounted.current = false;
    };
  }, []);

  // On every return to this page, not once: another order may have been
  // tracked in between. Nothing happens when this one is still live.
  const focused = useIsFocused();
  useEffect(() => {
    if (!focused) return;
    const raf = requestAnimationFrame(() => {
      const now = ref.read(orderTrackingProvider).order;
      const ours = now != null && (now.id === orderId || now.orderNumber === orderId);
      if (ours && !now.isActive) return;
      void ref.read(orderTrackingProvider.notifier).start(orderId);
    });
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused, orderId]);

  const t = useWatch(orderTrackingProvider);
  // The provider outlives this screen: until start() reloads it, it still
  // holds the last order tracked, and a delivered one sent a brand-new order
  // straight to the "Delivered" page.
  const order = t.order != null && (t.order.id === orderId || t.order.orderNumber === orderId) ? t.order : null;

  /**
   * Once the order flips to delivered, replace this screen with the rating
   * screen — `go` (not `push`) so there is nothing stale left to pop back to.
   */
  useEffect(() => {
    if (navigatedToDelivered.current || order == null || !order.isDelivered) return;
    navigatedToDelivered.current = true;
    requestAnimationFrame(() => {
      if (mounted.current) router.go(`/orders/delivered/${orderId}`);
    });
  }, [order, orderId]);

  // An order placed while its payment was still being confirmed.
  const trackedStatus = order?.orderStatus ?? '';
  useEffect(() => orderPlacedSound.onStatus(orderId, trackedStatus), [orderId, trackedStatus]);

  // The poll behind this screen notices a cancellation even when the socket
  // is down, so this is what actually gets the customer off a tracking screen
  // that will never move again. Only on the change to cancelled.
  useListen(
    orderTrackingProvider.select((s) => s.order),
    (previous, next) => {
      if (next == null || !next.isCancelled) return;
      if (previous == null || previous.isCancelled) return;
      leaveCancelledOrder({ orderId, message: next.cancellationReason, status: next.orderStatus });
    },
  );

  const refreshControl = useAppRefreshControl(async () => {
    const tracking = ref.read(orderTrackingProvider.notifier);
    if (ref.read(orderTrackingProvider).order == null) await tracking.start(orderId);
    await tracking.refresh();
  });

  // A just-placed order goes back to the order list, never the checkout.
  usePopScope({
    canPop: !isNewOrder && router.canPop(),
    onPopInvoked: (didPop) => {
      if (!didPop) router.go(RouteNames.orders);
    },
  });

  /** `canOpenURL` answers false for `tel:` on some devices, so it is not asked. */
  const makeCall = async (phone: string) => {
    const cleanPhone = phone.replace(/[^\d+]/g, '');
    if (cleanPhone.length === 0) {
      if (mounted.current) AppSnackbar.error('No contact number for this order');
      return;
    }
    // Always +91: a bare 10 digits could dial as a local number.
    if (!(await dialIndian(cleanPhone))) {
      if (mounted.current) AppSnackbar.error('Could not open the dialer');
    }
  };

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: isDark ? AppColors.backgroundDark : palette.bg('#FAFDFF'),
        paddingTop: insets.top,
        paddingBottom: insets.bottom,
      }}
    >
      {/* 1. Top Header Row: Back button, Title, Support Headset Icon */}
      <TopHeader orderId={orderId} palette={palette} isNewOrder={isNewOrder} />

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingHorizontal: 16 }}
        refreshControl={refreshControl}
        alwaysBounceVertical
        scrollEnabled={!mapTouched}
      >
        <View style={{ height: 12 }} />

        {order == null && t.error != null && (
          <View style={{ marginBottom: 12, padding: 12, borderRadius: 12, backgroundColor: palette.bg('#FEF2F2') }}>
            <Text style={{ fontSize: 12.5, fontWeight: '600', color: palette.fg('#B91C1C') }}>
              {`Could not load this order. ${t.error}`}
            </Text>
          </View>
        )}

        {/* Live map first and large: what the customer opens this page for. */}
        <View
          style={{
            height: Math.round(screenHeight * 0.42),
            borderRadius: 20,
            borderWidth: 1,
            borderColor: palette.line('#E2E8F0'),
            ...softShadow(8, 0.04),
          }}
        >
          <View style={{ flex: 1, borderRadius: 19, overflow: 'hidden' }}>
            {!t.hasRiderFix && t.restaurantLat == null && t.customerLat == null ? (
              <View
                style={{ flex: 1, backgroundColor: palette.bg('#F1F5F9'), alignItems: 'center', justifyContent: 'center' }}
              >
                <Icon name="location_searching_rounded" size={28} color={withAlpha(AppColors.primary, 0.5)} />
                <View style={{ height: 8 }} />
                <Text style={{ textAlign: 'center', fontSize: 11.5, color: palette.fg('#64748B'), fontWeight: '600' }}>
                  {t.isLocatingRider ? 'Locating your rider…' : 'Live tracking starts once your order is picked up.'}
                </Text>
              </View>
            ) : (
              <LiveTrackingMap
                riderLat={t.riderLat}
                riderLng={t.riderLng}
                heading={t.heading}
                restaurantLat={t.restaurantLat}
                restaurantLng={t.restaurantLng}
                customerLat={t.customerLat}
                customerLng={t.customerLng}
                routePoints={t.routePoints}
                onGestureActive={setMapTouched}
              />
            )}
          </View>
        </View>

        <View style={{ height: 16 }} />

        {/* 2. Main Status Header ("Your order is on the way!" + ETA Box) */}
        <MainStatusHeader order={order} palette={palette} />

        <View style={{ height: 16 }} />

        {order?.delay != null && order.isActive && <RunningLateBanner delay={order.delay} />}

        {/* 2b. Handover OTP, once the rider has the order */}
        <HandoverOtpCard order={order} otp={t.dropOtp} palette={palette} />

        {/* 3. Dynamic Step Tracker Stepper Card */}
        <StepTrackerCard order={order} palette={palette} />

        <View style={{ height: 16 }} />

        {/* 4. Live Status Announcement Banner */}
        <AnnouncementBanner order={order} palette={palette} />

        {/* Paid slot 1, near the top. */}
        <TrackingBanner slot={0} />

        <View style={{ height: 16 }} />

        {/* 6. Delivery Partner Card */}
        <DeliveryPartnerCard order={order} orderId={orderId} palette={palette} onCall={(p) => void makeCall(p)} />

        {/* Order for someone else: the receiver, kept apart from the rider card so the name is never read as the rider's. */}
        {order?.isForSomeoneElse && (order.recipientName.length > 0 || order.recipientPhone.length > 0) && (
          <>
            <View style={{ height: 16 }} />
            <RecipientOrderCard order={order} palette={palette} />
          </>
        )}

        {/* Ad slot (AdMob, Meta via mediation): banner / video. */}
        <TrackingAdSlot kind={TrackingAdKind.banner} />

        <View style={{ height: 16 }} />

        {/* 7. Restaurant Details & Order ID Card */}
        <RestaurantDetailsCard order={order} orderId={orderId} palette={palette} />

        {/* Delivery address and the bill on this page itself, so nothing needs
            a second "View Details" page (QA #236). The cards carry their own
            16px side margin, which this list already has. */}
        {order != null && (
          <View style={{ marginHorizontal: -16 }}>
            <OrderTimelineCard order={order} />
            <PriceDetailsCard order={order} />
          </View>
        )}

        <View style={{ height: 16 }} />

        {/* 8. Estimated Delivery Time & Need Help Card */}
        <EstimatedDeliveryCard order={order} orderId={orderId} palette={palette} />

        <View style={{ height: 16 }} />

        {/* 9. Paid slot 2, lower down: every remaining banner. */}
        <TrackingBanner slot={1} />

        {/* Savings Highlight Banner Card (rendered only when savings > 0) */}
        <SavingsCard order={order} palette={palette} />

        {/* Ad slot: native ad that plays video inline. */}
        <TrackingAdSlot kind={TrackingAdKind.nativeVideo} />

        <View style={{ height: 24 }} />
      </ScrollView>

      {/* Cancel, for the minute after placing. */}
      {order?.isActive === true && order.canCancel && (
        <CancelWindow
          order={order}
          builder={(left) =>
            left > 0 ? (
              <View style={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: 6 }}>
                <CancelButton left={left} onPressed={() => showCancelOrderDialog(ref, orderId, () => mounted.current)} />
              </View>
            ) : (
              <></>
            )
          }
        />
      )}
    </View>
  );
}

/** 1. Top Navigation Header Row */
function TopHeader({ orderId, palette, isNewOrder }: { orderId: string; palette: Palette; isNewOrder: boolean }) {
  const circle = {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: palette.bg(Colors.white),
    borderWidth: 1,
    borderColor: palette.line('#E2E8F0'),
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    ...softShadow(6),
  };
  return (
    <View
      style={{
        paddingHorizontal: 16,
        paddingVertical: 12,
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
      }}
    >
      {/* Circular Back Button */}
      <Pressable
        onPress={() => {
          Haptics.light();
          leaveOrderDetails({ isNewOrder });
        }}
      >
        <View style={circle}>
          <Icon name="arrow_back_rounded" color={palette.fg('#0F172A')} size={20} />
        </View>
      </Pressable>

      <View style={{ flex: 1, alignItems: 'center' }}>
        <Text
          numberOfLines={1}
          style={{ fontSize: 18, fontWeight: '900', color: palette.fg('#0F172A'), letterSpacing: -0.3 }}
        >
          Order Tracking
        </Text>
      </View>

      {/* Keeps the title centred; support is in the Need help card below. */}
      <View style={{ width: 38 }} />
    </View>
  );
}

/**
 * The admin's tracking-page banners: slot 0 shows the first, slot 1 the
 * rest. Nothing at all when there are none for that slot.
 */
function TrackingBanner({ slot }: { slot: number }) {
  const all = useWatch(trackingBannersProvider).value ?? [];
  const banners = slot === 0 ? all.slice(0, 1) : all.slice(1);
  if (banners.length === 0) return null;
  return (
    <View style={{ paddingTop: 16 }}>
      <PromoBannerCarousel
        banners={banners}
        compact
        autoScroll={banners.length > 1}
        onBannerTap={(banner: PromoBannerModel) => {
          const dest = banner.destination;
          if (dest == null) return;
          if (dest.startsWith('http')) {
            void Linking.openURL(dest);
          } else {
            void router.push(dest);
          }
        }}
      />
    </View>
  );
}

/** 2. Main Status Header */
function MainStatusHeader({ order, palette }: { order: OrderModel | null; palette: Palette }) {
  const headline = order?.statusLabel ?? 'Tracking your order…';
  const etaMinutes = order?.etaMinutes;

  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 18, fontWeight: '900', color: palette.fg('#0F172A'), letterSpacing: -0.4 }}>
          {headline}
        </Text>
        <View style={{ height: 2 }} />
        <Text style={{ fontSize: 12, color: palette.fg('#64748B'), fontWeight: '500' }}>
          {order == null
            ? 'Fetching the latest update…'
            : order.isDelivered
              ? 'Your order has been delivered successfully.'
              : ['ready_for_pickup', 'reached_pickup'].includes(order.orderStatus)
                ? 'Your food is ready and waiting for the rider.'
                : 'Sit tight, your delicious food is on the way.'}
        </Text>
      </View>
      <View style={{ width: 12 }} />
      <View
        style={{
          paddingHorizontal: 12,
          paddingVertical: 8,
          backgroundColor: palette.bg(Colors.white),
          borderRadius: 14,
          borderWidth: 1,
          borderColor: palette.line('#E2E8F0'),
          flexDirection: 'row',
          alignItems: 'center',
          ...softShadow(6),
        }}
      >
        <Icon name="access_time_rounded" color={AppColors.primary} size={18} />
        <View style={{ width: 8 }} />
        <View>
          <Text style={{ fontSize: 9.5, color: palette.fg('#64748B'), fontWeight: '600' }}>
            {order?.isDelivered === true ? 'Status' : 'Arriving in'}
          </Text>
          <Text style={{ fontSize: 13, fontWeight: '900', color: AppColors.primary }}>
            {order?.isDelivered === true
              ? 'Done'
              : etaMinutes != null
                ? `${order!.etaIsEstimate ? '~' : ''}${etaMinutes} min${etaMinutes === 1 ? '' : 's'}`
                : '—'}
          </Text>
        </View>
      </View>
    </View>
  );
}

/** 3. Dynamic Step Tracker Stepper Card */
function StepTrackerCard({ order, palette }: { order: OrderModel | null; palette: Palette }) {
  const status = order?.orderStatus ?? 'created';
  const activeStep = getStepIndex(status);

  const historyMap: Record<string, Date> = {};
  if (order != null) {
    for (const event of order.statusHistory) {
      if (event.at != null) historyMap[event.to.toLowerCase()] = event.at;
    }
  }

  // Each step shows when it happened.
  const step0Time = formatTime(historyMap['confirmed'] ?? historyMap['preparing']);
  const step1Time = formatTime(historyMap['ready_for_pickup']);
  const step2Time = formatTime(historyMap['picked_up'] ?? historyMap['out_for_delivery']);
  const step3Time = formatTime(order?.deliveredAt ?? historyMap['delivered']);

  return (
    <View
      style={{
        paddingHorizontal: 14,
        paddingVertical: 16,
        backgroundColor: palette.bg(Colors.white),
        borderRadius: 20,
        borderWidth: 1,
        borderColor: palette.line('#E2E8F0'),
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        ...softShadow(8),
      }}
    >
      {/* A step is green once reached; the next one is highlighted. */}
      <TrackerStep
        palette={palette}
        icon="restaurant_rounded"
        isCompleted={activeStep >= 0}
        isActive={activeStep === -1}
        title="Accepted"
        time={step0Time}
      />
      <DashedConnector isCompleted={activeStep >= 1} />
      <TrackerStep
        palette={palette}
        icon="shopping_bag_rounded"
        isCompleted={activeStep >= 1}
        isActive={activeStep === 0}
        title="Ready"
        time={step1Time}
      />
      <DashedConnector isCompleted={activeStep >= 2} />
      <TrackerStep
        palette={palette}
        icon="two_wheeler_rounded"
        isCompleted={activeStep >= 2}
        isActive={activeStep === 1}
        title="On the way"
        time={step2Time}
      />
      <DashedConnector isCompleted={activeStep >= 3} />
      <TrackerStep
        palette={palette}
        icon="task_alt_rounded"
        isCompleted={activeStep >= 3}
        isActive={activeStep === 2}
        title="Delivered"
        time={step3Time}
      />
    </View>
  );
}

function TrackerStep({
  palette,
  icon,
  isCompleted,
  isActive,
  title,
  time,
}: {
  palette: Palette;
  icon: string | null;
  isCompleted: boolean;
  isActive: boolean;
  title: string;
  time: string;
}) {
  const stepIcon = icon ?? 'check';
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <View
        style={[
          {
            width: 34,
            height: 34,
            borderRadius: 17,
            backgroundColor: isCompleted ? palette.bg('#16A34A') : isActive ? '#F7EBE6' : '#F8FAFC',
            borderWidth: isActive ? 2.5 : 1.2,
            borderColor: isCompleted ? palette.line('#16A34A') : isActive ? AppColors.primary : '#CBD5E1',
            alignItems: 'center',
            justifyContent: 'center',
          },
          isActive && {
            shadowColor: AppColors.primary,
            shadowOpacity: 0.25,
            shadowRadius: 6,
            shadowOffset: { width: 0, height: 0 },
            elevation: 4,
          },
        ]}
      >
        <Icon
          name={isCompleted ? 'check' : stepIcon}
          color={isCompleted ? Colors.white : isActive ? AppColors.primary : '#94A3B8'}
          size={isCompleted ? 18 : 16}
        />
      </View>
      <View style={{ height: 8 }} />
      <Text
        numberOfLines={2}
        style={{
          textAlign: 'center',
          fontSize: 10,
          fontWeight: isActive || isCompleted ? '900' : '500',
          color: isActive || isCompleted ? palette.fg('#0F172A') : palette.fg('#94A3B8'),
          lineHeight: 10 * 1.1,
        }}
      >
        {title}
      </Text>
      <View style={{ height: 2 }} />
      <Text numberOfLines={1} style={{ textAlign: 'center', fontSize: 9.5, color: palette.fg('#64748B'), fontWeight: '500' }}>
        {time}
      </Text>
    </View>
  );
}

/** Fixed-width dashed connector (dash 3, gap 2, stroke 2). */
function DashedConnector({ isCompleted }: { isCompleted: boolean }) {
  const color = isCompleted ? '#16A34A' : '#CBD5E1';
  const dashes: number[] = [];
  for (let x = 0; x < 14; x += 5) dashes.push(x);
  return (
    <View style={{ width: 14, height: 2, marginBottom: 24, flexDirection: 'row', overflow: 'hidden' }}>
      {dashes.map((x) => (
        <View key={x} style={{ position: 'absolute', left: x, top: 0, width: 3, height: 2, backgroundColor: color }} />
      ))}
    </View>
  );
}

/** 4. Live Status Announcement Banner Box */
function AnnouncementBanner({ order, palette }: { order: OrderModel | null; palette: Palette }) {
  let bannerTitle = 'Order in progress';
  let bannerSubtitle = 'We are tracking your order status.';
  let emoji = '🛵';

  if (order != null) {
    // Same moments, same words as the order notifications.
    const st = order.orderStatus;
    if (order.isDelivered) {
      bannerTitle = 'Yay! Your order has been delivered';
      bannerSubtitle = `Enjoy your meal from ${order.restaurantName}.`;
      emoji = '🎉';
    } else if (order.isOutForDelivery || st === 'picked_up' || st === 'reached_drop') {
      bannerTitle = 'Your order is picked up and on the way';
      bannerSubtitle = 'Our delivery partner is on the way to you.';
      emoji = '🛵';
    } else if (st === 'ready_for_pickup' || st === 'reached_pickup') {
      bannerTitle = 'Your order is marked ready by the restaurant';
      bannerSubtitle = 'It will be picked up shortly.';
      emoji = '🛍️';
    } else if (st === 'confirmed' || st === 'preparing') {
      bannerTitle = `Order accepted by ${order.restaurantName}`;
      bannerSubtitle = 'It is being prepared.';
      emoji = '🍳';
    } else if (st === 'created') {
      bannerTitle = 'Waiting for the restaurant to accept';
      bannerSubtitle = `${order.restaurantName} has received your order.`;
      emoji = '📝';
    } else if (order.isCancelled) {
      bannerTitle = 'Order Cancelled';
      bannerSubtitle = order.cancellationReason.length > 0 ? order.cancellationReason : 'This order was cancelled.';
      emoji = '❌';
    }
  }

  return (
    <View
      style={{
        padding: 12,
        backgroundColor: palette.bg('#F7EBE6'),
        borderRadius: 16,
        borderWidth: 1,
        borderColor: withAlpha(AppColors.primary, 0.2),
        flexDirection: 'row',
        alignItems: 'center',
      }}
    >
      <View
        style={{
          width: 36,
          height: 36,
          backgroundColor: palette.bg('#DCFCE7'),
          borderRadius: 10,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={{ fontSize: 20 }}>{emoji}</Text>
      </View>
      <View style={{ width: 12 }} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 13, fontWeight: '900', color: palette.fg('#0F172A') }}>{bannerTitle}</Text>
        <View style={{ height: 1 }} />
        <Text style={{ fontSize: 11, color: palette.fg('#64748B'), fontWeight: '500' }}>{bannerSubtitle}</Text>
      </View>
    </View>
  );
}

/**
 * Handover OTP. The backend generates it at pickup, pushes it on
 * `delivery_drop_otp` and serves it from `GET /food/orders/:orderId/drop-otp`;
 * without this card the rider asked for a code the customer could not read.
 */
export function HandoverOtpCard({ order, otp, palette }: { order: OrderModel | null; otp: string | null; palette: Palette }) {
  if (order == null || !order.showDropOtp) return null;

  return (
    <View
      style={{
        marginBottom: 16,
        padding: 14,
        backgroundColor: palette.bg('#F7EBE6'),
        borderRadius: 16,
        borderWidth: 1,
        borderColor: withAlpha(AppColors.primary, 0.35),
        flexDirection: 'row',
        alignItems: 'center',
      }}
    >
      <View
        style={{
          width: 36,
          height: 36,
          backgroundColor: palette.bg('#DCFCE7'),
          borderRadius: 10,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name="lock_outline_rounded" size={20} color={AppColors.primary} />
      </View>
      <View style={{ width: 12 }} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 13, fontWeight: '900', color: palette.fg('#0F172A') }}>Delivery OTP</Text>
        <View style={{ height: 1 }} />
        <Text style={{ fontSize: 11, color: palette.fg('#64748B'), fontWeight: '500' }}>
          {otp == null ? 'Fetching your code…' : 'Share this code with your delivery partner'}
        </Text>
      </View>
      <View style={{ width: 8 }} />
      {otp == null ? (
        <View style={{ width: 18, height: 18, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator size="small" color={AppColors.primary} style={{ transform: [{ scale: 0.9 }] }} />
        </View>
      ) : (
        // Tapping copies it — reading four digits aloud in a noisy doorway is
        // exactly where this goes wrong.
        <Pressable
          style={{ flexShrink: 1 }}
          onPress={() => {
            Haptics.light();
            void Clipboard.setStringAsync(otp);
            AppSnackbar.success('Delivery OTP copied');
          }}
        >
          <View style={{ flexDirection: 'row' }}>
            {otp.split('').map((digit, i) => (
              <View
                key={i}
                style={{
                  marginLeft: 4,
                  width: 25,
                  height: 30,
                  backgroundColor: palette.bg(Colors.white),
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: withAlpha(AppColors.primary, 0.4),
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text style={{ fontSize: 15, fontWeight: '900', color: AppColors.primary }}>{digit}</Text>
              </View>
            ))}
          </View>
        </Pressable>
      )}
    </View>
  );
}

/** 5b. Recipient Card for "Ordering for someone else" */
function RecipientOrderCard({ order, palette }: { order: OrderModel; palette: Palette }) {
  return (
    <View
      style={{
        padding: 14,
        backgroundColor: palette.bg(Colors.white),
        borderRadius: 20,
        borderWidth: 1,
        borderColor: palette.line('#E2E8F0'),
        flexDirection: 'row',
        alignItems: 'center',
        ...softShadow(8),
      }}
    >
      <View
        style={{
          width: 44,
          height: 44,
          borderRadius: 22,
          backgroundColor: palette.bg('#FEF3C7'),
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name="card_giftcard" color={palette.fg('#D97706')} size={22} />
      </View>
      <View style={{ width: 12 }} />
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text style={{ fontSize: 11, color: palette.fg('#D97706'), fontWeight: '700', textTransform: 'uppercase' }}>
            Order for someone else
          </Text>
        </View>
        <View style={{ height: 2 }} />
        <Text numberOfLines={1} style={{ fontSize: 14, fontWeight: '700', color: palette.fg('#0F172A') }}>
          {`Receiver: ${order.receiverName}`}
        </Text>
        <View style={{ height: 1 }} />
        <Text numberOfLines={1} style={{ fontSize: 11, color: palette.fg('#64748B'), fontWeight: '500' }}>
          {order.recipientPhone.length > 0
            ? `${order.recipientPhone} · The delivery partner will call them`
            : 'The delivery partner will call them'}
        </Text>
      </View>
    </View>
  );
}

/** 6. Delivery Partner Card */
function DeliveryPartnerCard({
  order,
  orderId,
  palette,
  onCall,
}: {
  order: OrderModel | null;
  orderId: string;
  palette: Palette;
  onCall: (phone: string) => void;
}) {
  const partner = order?.deliveryPartner;

  // Delivery partner details are only shown once a rider has actually accepted the order.
  if (!order?.hasRider || partner == null) {
    if (order?.isDelivered || order?.isCancelled) return null;
    return (
      <View
        style={{
          padding: 14,
          backgroundColor: palette.bg(Colors.white),
          borderRadius: 20,
          borderWidth: 1,
          borderColor: palette.line('#E2E8F0'),
          flexDirection: 'row',
          alignItems: 'center',
          ...softShadow(8),
        }}
      >
        <View
          style={{
            width: 44,
            height: 44,
            borderRadius: 22,
            backgroundColor: palette.bg('#FEF3C7'),
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <ActivityIndicator size="small" color={AppColors.primary} />
        </View>
        <View style={{ width: 12 }} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 14, fontWeight: '800', color: palette.fg('#0F172A') }}>
            Assigning Delivery Partner
          </Text>
          <View style={{ height: 2 }} />
          <Text style={{ fontSize: 11, color: palette.fg('#64748B'), fontWeight: '500' }}>
            We're assigning a nearby delivery partner to pick up your order.
          </Text>
        </View>
      </View>
    );
  }

  const action = {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: palette.bg('#F7EBE6'),
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  };

  return (
    <View
      style={{
        padding: 12,
        backgroundColor: palette.bg(Colors.white),
        borderRadius: 20,
        borderWidth: 1,
        borderColor: palette.line('#E2E8F0'),
        flexDirection: 'row',
        alignItems: 'center',
        ...softShadow(8),
      }}
    >
      {/* Driver Avatar Photo */}
      <View>
        <View
          style={{
            width: 48,
            height: 48,
            borderRadius: 24,
            backgroundColor: palette.bg('#E2E8F0'),
            borderWidth: 2,
            borderColor: palette.line(Colors.white),
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden',
          }}
        >
          <Icon name="person_rounded" color={palette.fg('#64748B')} size={30} />
        </View>
        <View
          style={{
            position: 'absolute',
            bottom: 0,
            right: 0,
            width: 12,
            height: 12,
            borderRadius: 6,
            backgroundColor: palette.bg('#16A34A'),
            borderWidth: 2,
            borderColor: palette.line(Colors.white),
          }}
        />
      </View>

      <View style={{ width: 12 }} />

      {/* Driver Details Column */}
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text
            numberOfLines={1}
            style={{ flexShrink: 1, fontSize: 15, fontWeight: '900', color: palette.fg('#0F172A') }}
          >
            {partner.name}
          </Text>
          <View style={{ width: 6 }} />
          <View
            style={{
              paddingHorizontal: 5,
              paddingVertical: 1.5,
              backgroundColor: palette.bg('#DCFCE7'),
              borderRadius: 6,
              flexDirection: 'row',
              alignItems: 'center',
            }}
          >
            <Icon name="star_rounded" color={palette.fg('#16A34A')} size={11} />
            <View style={{ width: 2 }} />
            <Text style={{ color: palette.fg('#16A34A'), fontSize: 10, fontWeight: '700' }}>
              {/* An unrated partner shows a dash, never a made-up score. */}
              {partner.rating > 0 ? partner.rating.toFixed(1) : '—'}
            </Text>
          </View>
        </View>
        <View style={{ height: 2 }} />
        <Text style={{ fontSize: 11, color: palette.fg('#64748B'), fontWeight: '500' }}>Your Delivery Partner</Text>
        {partner.hasVehicleInfo && (
          <>
            <View style={{ height: 2 }} />
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Icon name="two_wheeler_rounded" size={12} color={palette.fg('#64748B')} />
              <View style={{ width: 4 }} />
              <Text style={{ fontSize: 11, fontWeight: '700', color: palette.fg('#475569') }}>
                {partner.vehicleNumber}
              </Text>
            </View>
          </>
        )}
      </View>

      {/* Call & Chat Action Buttons */}
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Pressable
          onPress={() => {
            Haptics.light();
            if (partner.phone.length > 0) {
              onCall(partner.phone);
            } else {
              AppSnackbar.error('Driver phone number not available.');
            }
          }}
        >
          <View style={action}>
            <Icon name="call_rounded" color={AppColors.primary} size={18} />
          </View>
        </Pressable>
        <View style={{ width: 8 }} />
        <ChatUnreadBadge
          orderId={orderId}
          peerRole="DELIVERY_PARTNER"
          child={
            <Pressable
              onPress={() => {
                Haptics.light();
                void router.push(
                  RouteNames.chat,
                  new ChatArgs({
                    orderId,
                    peerId: partner.id,
                    peerName: partner.name.length > 0 ? partner.name : 'Delivery Partner',
                    peerRole: 'DELIVERY_PARTNER',
                  }),
                );
              }}
            >
              <View style={action}>
                <Icon name="chat_bubble_outline_rounded" color={AppColors.primary} size={18} />
              </View>
            </Pressable>
          }
        />
      </View>
    </View>
  );
}

/** 7. Restaurant Details & Order ID Card */
function RestaurantDetailsCard({
  order,
  orderId,
  palette,
}: {
  order: OrderModel | null;
  orderId: string;
  palette: Palette;
}) {
  return (
    <View
      style={{
        padding: 12,
        backgroundColor: palette.bg(Colors.white),
        borderRadius: 20,
        borderWidth: 1,
        borderColor: palette.line('#E2E8F0'),
        flexDirection: 'row',
        alignItems: 'center',
        ...softShadow(8),
      }}
    >
      <View style={{ width: 52, height: 52, borderRadius: 10, overflow: 'hidden' }}>
        <SmartImage
          url={order?.restaurantImage ?? ''}
          category={ImageCategory.restaurant}
          width={52}
          height={52}
          fit="cover"
        />
      </View>
      <View style={{ width: 12 }} />
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={{ fontSize: 14, fontWeight: '900', color: palette.fg('#0F172A') }}>
          {order?.restaurantName ?? '—'}
        </Text>
        {(order?.restaurantAddress ?? '').length > 0 && (
          <>
            <View style={{ height: 2 }} />
            <Text numberOfLines={1} style={{ fontSize: 11, color: palette.fg('#64748B'), fontWeight: '500' }}>
              {order!.restaurantAddress}
            </Text>
          </>
        )}
        <View style={{ height: 2 }} />
        <Pressable
          onPress={() => {
            Haptics.light();
            const num = order?.orderNumber ?? orderId;
            void Clipboard.setStringAsync(num);
            AppSnackbar.success(`Order ID copied: ${num}`);
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            {/* Falls back to the raw 24-character id when an order has no short
                number, which overran this row with nothing able to give. */}
            <Text
              numberOfLines={1}
              style={{ flexShrink: 1, fontSize: 11, color: palette.fg('#64748B'), fontWeight: '600' }}
            >
              {`Order ID: ${order?.orderNumber ?? orderId}`}
            </Text>
            <View style={{ width: 4 }} />
            <Icon name="copy_rounded" size={12} color={palette.fg('#94A3B8')} />
          </View>
        </Pressable>
      </View>

    </View>
  );
}

/** 8. Estimated Delivery Time & Need Help Card */
function EstimatedDeliveryCard({
  order,
  orderId,
  palette,
}: {
  order: OrderModel | null;
  orderId: string;
  palette: Palette;
}) {
  const windowLabel = formatDeliveryWindow(order);
  const dateLabel = formatDate(order?.createdAt);

  return (
    <View
      style={{
        padding: 14,
        backgroundColor: palette.bg('#F0FDF4'),
        borderRadius: 16,
        borderWidth: 1,
        borderColor: withAlpha(AppColors.primary, 0.2),
        flexDirection: 'row',
        alignItems: 'center',
      }}
    >
      <View
        style={{
          width: 38,
          height: 38,
          borderRadius: 19,
          backgroundColor: palette.bg('#DCFCE7'),
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name="access_time_rounded" color={AppColors.primary} size={20} />
      </View>
      <View style={{ width: 12 }} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 11.5, color: palette.fg('#64748B'), fontWeight: '600' }}>Estimated Delivery</Text>
        <View style={{ height: 2 }} />
        <Text style={{ fontSize: 14, fontWeight: '900', color: AppColors.primary }}>{windowLabel}</Text>
        <View style={{ height: 1 }} />
        <Text style={{ fontSize: 10.5, color: palette.fg('#64748B'), fontWeight: '500' }}>{dateLabel}</Text>
      </View>

      {/* Need Help: this order's help options (not straight into a chat). */}
      <Pressable
        onPress={() => {
          Haptics.light();
          void showOrderHelpSheet(order, orderId);
        }}
      >
        <View
          style={{
            paddingHorizontal: 12,
            paddingVertical: 7,
            backgroundColor: palette.bg(Colors.white),
            borderRadius: 12,
            borderWidth: 1.2,
            borderColor: AppColors.primary,
          }}
        >
          <Text style={{ fontSize: 11.5, fontWeight: '800', color: AppColors.primary }}>Need Help?</Text>
        </View>
      </Pressable>
    </View>
  );
}

/**
 * "Need help?" — what can be done about this order: talk to support, talk to
 * the rider (once one has accepted), or read the help centre / FAQs.
 */
function showOrderHelpSheet(order: OrderModel | null, orderId: string) {
  return showModalBottomSheet<void>({
    isScrollControlled: true,
    backgroundColor: 'transparent',
    builder: (close) => <OrderHelpSheet order={order} orderId={orderId} close={close} />,
  });
}

function OrderHelpSheet({ order, orderId, close }: { order: OrderModel | null; orderId: string; close: () => void }) {
  const theme = useAppTheme();
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const isDark = theme.isDark;
  const ink = palette.fg('#0F172A');
  const muted = palette.fg('#64748B');
  const partner = order?.deliveryPartner;
  const go = (fn: () => void) => () => {
    Haptics.light();
    close();
    fn();
  };
  const row = (icon: string, title: string, subtitle: string, onPress: () => void) => (
    <Pressable
      key={title}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 14,
        borderBottomWidth: 1,
        borderBottomColor: palette.line('#F1F5F9'),
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <View
        style={{
          width: 40,
          height: 40,
          borderRadius: 20,
          backgroundColor: withAlpha(AppColors.primary, 0.1),
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name={icon} color={AppColors.primary} size={20} />
      </View>
      <View style={{ width: 12 }} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 14.5, fontWeight: '700', color: ink }}>{title}</Text>
        <Text style={{ fontSize: 12, color: muted, marginTop: 1 }}>{subtitle}</Text>
      </View>
      <Icon name="chevron_right_rounded" color={muted} size={22} />
    </Pressable>
  );
  return (
    <View
      style={{
        backgroundColor: isDark ? AppColors.surfaceDark : Colors.white,
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
        paddingHorizontal: 20,
        paddingTop: 18,
        paddingBottom: 16 + insets.bottom,
      }}
    >
      <Text style={{ fontSize: 18, fontWeight: '900', color: ink }}>Need help with this order?</Text>
      {order != null && order.orderNumber.length > 0 && (
        <Text style={{ fontSize: 12.5, color: muted, marginTop: 2 }}>{`Order #${order.orderNumber}`}</Text>
      )}
      <View style={{ height: 6 }} />
      {row(
        'support_agent_rounded',
        'Chat with support',
        'Late, missing or wrong items, payment or refund',
        go(() => void router.push(RouteNames.chat, new ChatArgs({ orderId, peerName: 'Support', peerRole: 'ADMIN' }))),
      )}
      {order?.hasRider === true &&
        partner != null &&
        row(
          'two_wheeler_rounded',
          'Chat with delivery partner',
          'Directions, gate code or handover',
          go(
            () =>
              void router.push(
                RouteNames.chat,
                new ChatArgs({
                  orderId,
                  peerId: partner.id,
                  peerName: partner.name.length > 0 ? partner.name : 'Delivery Partner',
                  peerRole: 'DELIVERY_PARTNER',
                }),
              ),
          ),
        )}
      {row(
        'receipt_long_rounded',
        'View order details',
        'Items, bill and delivery address',
        go(() => void router.push(`/orders/details/${orderId}`)),
      )}
      {row('help_outline_rounded', 'Help centre & FAQs', 'Answers to common questions, support numbers', go(() => void router.push(RouteNames.helpSupport)))}
    </View>
  );
}

/** 9. Savings Highlight Banner Card */
function SavingsCard({ order, palette }: { order: OrderModel | null; palette: Palette }) {
  if (order == null) return null;
  const savings = order.couponDiscount + order.deliveryDiscount + order.walletUsed + order.rewardDiscount;
  if (savings <= 0) return null;

  return (
    <View
      style={{
        padding: 14,
        backgroundColor: palette.bg('#FFFBEB'),
        borderRadius: 16,
        borderWidth: 1,
        borderColor: palette.line('#FDE68A'),
        flexDirection: 'row',
        alignItems: 'center',
      }}
    >
      <View
        style={{
          width: 36,
          height: 36,
          backgroundColor: palette.bg('#FEF3C7'),
          borderRadius: 10,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={{ fontSize: 20 }}>🎉</Text>
      </View>
      <View style={{ width: 12 }} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 13, fontWeight: '900', color: palette.fg('#0F172A') }}>
          {`You saved ₹${savings.toFixed(0)} on this order!`}
        </Text>
        <View style={{ height: 2 }} />
        <Text style={{ fontSize: 11, color: palette.fg('#64748B'), fontWeight: '500' }}>
          Thanks for choosing Quick Spicy 💚
        </Text>
      </View>
    </View>
  );
}

/** "Running about 10 min late · Heavy traffic · new arrival 8:40 pm", while the order is live. */
function RunningLateBanner({ delay }: { delay: OrderDelay }) {
  const eta = delay.newEta?.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) ?? null;
  const head = delay.extraMinutes > 0 ? `Running about ${delay.extraMinutes} min late` : 'Your order is running late';
  return (
    <View
      style={{
        marginBottom: 16,
        padding: 12,
        borderRadius: 14,
        backgroundColor: '#FFF7E6',
        borderWidth: 1,
        borderColor: '#F5C26B',
        flexDirection: 'row',
        alignItems: 'flex-start',
      }}
    >
      <Icon name="schedule_rounded" size={20} color="#B45309" />
      <View style={{ width: 10 }} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 13.5, fontWeight: '700', color: '#92400E' }}>{head}</Text>
        <Text style={{ fontSize: 12, color: '#92400E', marginTop: 2 }}>
          {[delay.reasonLabel, delay.note, eta != null ? `New arrival ${eta}` : null].filter((x) => x != null && x.length > 0).join(' · ')}
        </Text>
        <Text style={{ fontSize: 11.5, color: '#B45309', marginTop: 4 }}>Sorry for the wait. Your rider is on it.</Text>
      </View>
    </View>
  );
}
