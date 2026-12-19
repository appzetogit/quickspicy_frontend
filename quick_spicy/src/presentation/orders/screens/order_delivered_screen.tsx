import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useProviderRef, useWatch } from '../../../core/state/riverpod';
import { Haptics } from '../../../core/utils/haptics';
import { Failure } from '../../../core/error/failures';
import type { OrderModel } from '../../../data/models/order_model';
import { orderRemoteDataSourceProvider } from '../../../di/order_providers';
import { Icon } from '../../../ui/Icon';
import { usePopScope } from '../../../ui/pop_scope';
import { router } from '../../../ui/router';
import { h, r, sp, w } from '../../../ui/screen_util';
import { Text } from '../../../ui/Text';
import { AppColors, Colors, usePalette, withAlpha } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import { useAppRefreshControl } from '../../common_widgets/app_refresh_indicator';
import { AppSnackbar } from '../../common_widgets/app_snackbar';
import { tipConfigProvider } from '../../checkout/viewmodels/checkout_viewmodel';
import { RouteNames } from '../../navigation/route_names';
import { RateOrderSheet } from '../widgets/rate_order_sheet';
import { walletViewModelProvider } from '../../wallet/viewmodels/wallet_viewmodel';
import { orderDetailProvider, ordersViewModelProvider } from '../viewmodels/orders_viewmodel';
import { PreviousConversationsCard } from '../widgets/previous_conversations_card';
import { referralDetailsProvider } from '../../referral/viewmodels/referral_viewmodel';
import { ReviewService } from '../../../core/services/review_service';
import { reorderIntoCart } from '../utils/reorder';

export interface OrderDeliveredScreenProps {
  orderId: string;
}

/** intl `DateFormat('hh:mm a')` in local time. */
function formatTime(d: Date): string {
  const h12 = d.getHours() % 12 === 0 ? 12 : d.getHours() % 12;
  return `${String(h12).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} ${d.getHours() >= 12 ? 'PM' : 'AM'}`;
}

export function OrderDeliveredScreen({ orderId }: OrderDeliveredScreenProps) {
  const theme = useAppTheme();
  const palette = usePalette();
  const ref = useProviderRef();
  const insets = useSafeAreaInsets();
  const isDark = theme.isDark;
  const mounted = useRef(true);

  const [deliveryRating, setDeliveryRating] = useState(0);
  const [, setIsSubmittingRating] = useState(false);
  const submittingRef = useRef(false);

  useEffect(() => {
    mounted.current = true;
    const raf = requestAnimationFrame(() => {
      void ref.read(ordersViewModelProvider.notifier).refresh({ isRefresh: true });
    });
    return () => {
      mounted.current = false;
      cancelAnimationFrame(raf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * Rates the delivery partner from this screen and goes home.
   *
   * This screen is about the delivery, so it submits the partner's stars on
   * their own. The restaurant is rated separately from order history; the
   * server accepts each side independently.
   */
  const submitDeliveryRating = async (rating: number, order: OrderModel) => {
    // The server accepts one delivery rating per order, so a second tap on an
    // already-rated delivery could only come back as an error.
    if (rating === 0 || submittingRef.current || order.hasRatedDelivery) return;
    submittingRef.current = true;
    setDeliveryRating(rating);
    setIsSubmittingRating(true);
    Haptics.medium();

    const error = await ref
      .read(ordersViewModelProvider.notifier)
      .submitRating(order.id, { deliveryPartnerRating: rating });

    if (!mounted.current) return;
    submittingRef.current = false;
    setIsSubmittingRating(false);

    if (error != null) {
      AppSnackbar.error(error);
      return;
    }

    void ReviewService.requestReviewIfQualified(rating);
    AppSnackbar.success('Thanks for rating your delivery partner!');
    void ref.read(ordersViewModelProvider.notifier).refresh({ isRefresh: true });
    router.go(RouteNames.home);
  };

  /**
   * Pull-to-refresh: re-reads this order in the background. Invalidating keeps
   * the current order on screen while the new one loads.
   */
  const refreshOrder = async () => {
    try {
      const provider = orderDetailProvider(orderId);
      ref.invalidate(provider);
      await ref.read(provider.future);
    } catch {
      if (mounted.current) AppSnackbar.error('Unable to refresh. Please try again.');
    } finally {
      // The order list is what Orders shows next; kept fresh, never waited on.
      void ref.read(ordersViewModelProvider.notifier).refresh({ isRefresh: true });
    }
  };
  const refreshControl = useAppRefreshControl(refreshOrder);

  const rateFood = async (order: OrderModel) => {
    const rated = await RateOrderSheet.show(order);
    if (rated && mounted.current) void refreshOrder();
  };

  const [reordering, setReordering] = useState(false);
  const handleReorder = async (order: OrderModel) => {
    if (reordering) return;
    Haptics.medium();
    setReordering(true);
    try {
      const added = await reorderIntoCart(order, ref);
      if (mounted.current && added) void router.push(RouteNames.cart);
    } finally {
      if (mounted.current) setReordering(false);
    }
  };

  const orderAsync = useWatch(orderDetailProvider(orderId));
  const scaffoldBg = isDark ? AppColors.backgroundDark : '#F6F8FA';

  // Delivered/rating is a dead end, not a step back into a now-stale
  // tracking screen — back always goes straight to home.
  usePopScope({
    canPop: false,
    onPopInvoked: (didPop) => {
      if (!didPop) router.go(RouteNames.home);
    },
  });

  const primaryBar = (
    <View style={{ paddingTop: insets.top, backgroundColor: AppColors.primary }}>
      <View style={{ height: 56, flexDirection: 'row', alignItems: 'center' }}>
        <Pressable
          onPress={() => router.go(RouteNames.home)}
          style={{ width: 56, height: 56, alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon name="arrow_back_rounded" color={Colors.white} size={24} />
        </Pressable>
      </View>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: scaffoldBg }}>
      {orderAsync.when({
        // Once the order is on screen it stays there: only the very first load,
        // with nothing to show yet, uses the spinner / error page.
        skipLoadingOnReload: true,
        skipError: orderAsync.hasValue,
        loading: () => (
          <View style={{ flex: 1, backgroundColor: scaffoldBg }}>
            {primaryBar}
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
              <ActivityIndicator size="large" color={theme.colorScheme.primary} />
            </View>
          </View>
        ),
        error: () => (
          <View style={{ flex: 1, backgroundColor: scaffoldBg }}>
            {primaryBar}
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: isDark ? Colors.white : palette.fg(AppColors.textPrimaryLight) }}>
                Could not load order details.
              </Text>
            </View>
          </View>
        ),
        data: (order) => {
          const deliveredTime = order.deliveredAt ?? order.createdAt;
          const timeStr = deliveredTime != null ? formatTime(deliveredTime) : '';
          const totalItems = order.items.reduce((sum, i) => sum + i.quantity, 0);
          const itemsCountText = totalItems === 1 ? '1 Item' : `${totalItems} Items`;

          const partnerName =
            (order.deliveryPartner?.name.length ?? 0) > 0 ? order.deliveryPartner!.name : 'Delivery partner';
          // Staff closed the order by hand: there is no rider to rate or tip,
          // and the server refuses both.
          const hasPartner = (order.deliveryPartner?.id ?? '').length > 0;

          return (
            <View style={{ flex: 1 }}>
              {/* FIXED STICKY TOP HEADER - DOES NOT MOVE ON PULL TO REFRESH */}
              <GreenDeliveredHeader order={order} timeStr={timeStr} itemsCountText={itemsCountText} />

              {/* SCROLLABLE BODY CONTENT BELOW HEADER (REFRESHES INDEPENDENTLY) */}
              <ScrollView
                key={`order_delivered_${orderId}`}
                style={{ flex: 1 }}
                refreshControl={refreshControl}
                // Clamping (not bouncing) in Flutter; RN keeps the bounce on iOS
                // because RefreshControl needs it there.
                overScrollMode="never"
                alwaysBounceVertical
              >
                {/* FLOATING RATING CARD BELOW HEADER */}
                {hasPartner && (
                  <View style={{ transform: [{ translateY: -h(18) }] }}>
                    <View style={{ paddingHorizontal: w(16) }}>
                      <DeliveryRatingCard
                        order={order}
                        partnerName={partnerName}
                        deliveryRating={deliveryRating > 0 ? deliveryRating : Math.trunc(order.deliveryRating)}
                        onRate={(rating) => void submitDeliveryRating(rating, order)}
                      />
                    </View>
                  </View>
                )}

                {/* BODY CONTENT */}
                <View style={{ paddingLeft: w(16), paddingTop: hasPartner ? h(0) : h(16), paddingRight: w(16), paddingBottom: h(40) }}>
                  {/* TIP YOUR DELIVERY PARTNER */}
                  {hasPartner && (
                    <>
                      <TipDeliveryPartnerCard order={order} />
                      <View style={{ height: h(16) }} />
                    </>
                  )}

                  {!hasPartner && !order.hasRatedRestaurant && (
                    <>
                      <Pressable
                        onPress={() => void rateFood(order)}
                        style={{ height: 48, borderRadius: 14, backgroundColor: AppColors.primary, alignItems: 'center', justifyContent: 'center' }}
                      >
                        <Text style={{ fontSize: 14, fontWeight: '800', color: Colors.white }}>Rate your food</Text>
                      </Pressable>
                      <View style={{ height: h(16) }} />
                    </>
                  )}

                  {/* ORDER SUMMARY DOTTED HEADER */}
                  <OrderSummaryDottedHeader />

                  <View style={{ height: h(16) }} />

                  {/* ORDER SUMMARY LOCATIONS CARD */}
                  <OrderSummaryLocationsCard order={order} />

                  <View style={{ height: h(16) }} />

                  {/* Same reorder as Orders and order details (QA #116). */}
                  <Pressable
                    disabled={reordering}
                    onPress={() => void handleReorder(order)}
                    style={{
                      height: 48,
                      borderRadius: 24,
                      borderWidth: 1.5,
                      borderColor: AppColors.primary,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {reordering ? (
                      <ActivityIndicator size="small" color={AppColors.primary} />
                    ) : (
                      <Text style={{ color: AppColors.primary, fontSize: sp(15), fontWeight: '800', letterSpacing: 0.8 }}>REORDER</Text>
                    )}
                  </Pressable>

                  <View style={{ height: h(16) }} />

                  {/* REFERRAL BANNER */}
                  <ReferralBannerCard />

                  <View style={{ height: h(16) }} />

                  {/* ALL CONVERSATION THREADS CARD */}
                  <PreviousConversationsCard orderId={order.id} />
                </View>
              </ScrollView>
            </View>
          );
        },
      })}
    </View>
  );
}

// ─────────────────────────────────────────────────────────── Green Header
function GreenDeliveredHeader({
  order,
  timeStr,
  itemsCountText,
}: {
  order: OrderModel;
  timeStr: string;
  itemsCountText: string;
}) {
  const insets = useSafeAreaInsets();
  const titleText = order.restaurantName.length > 0 ? order.restaurantName : 'Your order';
  const subtitleText = [timeStr, itemsCountText].filter((s) => s.length > 0).join(' • ');

  return (
    <View
      style={{
        width: '100%',
        paddingLeft: w(16),
        paddingTop: insets.top + h(12),
        paddingRight: w(16),
        paddingBottom: h(36),
        backgroundColor: AppColors.primary,
        flexDirection: 'row',
        alignItems: 'center',
      }}
    >
      <CircleHeaderButton icon="arrow_back_rounded" onTap={() => router.go(RouteNames.home)} />
      <View style={{ flex: 1, alignItems: 'center' }}>
        <Text numberOfLines={1} style={{ color: Colors.white, fontSize: sp(18), fontWeight: '700' }}>
          {titleText}
        </Text>
        {subtitleText.length > 0 && (
          <>
            <View style={{ height: h(2) }} />
            <Text style={{ color: withAlpha(Colors.white, 0.85), fontSize: sp(12), fontWeight: '500' }}>
              {subtitleText}
            </Text>
          </>
        )}
      </View>
      <View style={{ width: w(36) }} />
    </View>
  );
}

function CircleHeaderButton({ icon, onTap }: { icon: string; onTap: () => void }) {
  const palette = usePalette();
  return (
    <Pressable onPress={onTap} style={{ borderRadius: r(20) }}>
      <View
        style={{
          width: w(36),
          height: h(36),
          borderRadius: 999,
          backgroundColor: withAlpha(palette.bg(Colors.white), 0.22),
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name={icon} color={Colors.white} size={sp(20)} />
      </View>
    </Pressable>
  );
}

// ─────────────────────────────────────────────────────────── Rating Card
function DeliveryRatingCard({
  order,
  partnerName,
  deliveryRating,
  onRate,
}: {
  order: OrderModel;
  partnerName: string;
  deliveryRating: number;
  onRate: (rating: number) => void;
}) {
  const isDark = useAppTheme().isDark;
  const palette = usePalette();
  const cardBg = isDark ? AppColors.surfaceDark : Colors.white;
  const primaryTextColor = isDark ? AppColors.textPrimaryDark : '#1E1E1E';
  const secondaryTextColor = isDark ? AppColors.textSecondaryDark : '#6B7280';

  return (
    <View
      style={{
        width: '100%',
        padding: r(20),
        backgroundColor: cardBg,
        borderRadius: r(20),
        shadowColor: '#000000',
        shadowOpacity: 0.05,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 4 },
        elevation: 8,
      }}
    >
      {/* Partner Name & Verified Checkmark Badge */}
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text style={{ color: secondaryTextColor, fontSize: sp(13.5), fontWeight: '600' }}>Delivered by </Text>
        <Text style={{ color: AppColors.primary, fontSize: sp(13.5), fontWeight: '700' }}>
          {partnerName.toUpperCase()}
        </Text>
        <View style={{ width: w(5) }} />
        <Icon name="check_circle_rounded" color={AppColors.primary} size={sp(17)} />
      </View>
      <View style={{ height: h(8) }} />
      <Text style={{ color: primaryTextColor, fontSize: sp(16), fontWeight: '700' }}>
        {order.hasRatedDelivery ? 'Thanks for rating your delivery' : 'How was your delivery experience?'}
      </Text>
      <View style={{ height: h(20) }} />

      {/* 5-Star Rating Row */}
      <View style={{ flexDirection: 'row', justifyContent: 'space-around' }}>
        {Array.from({ length: 5 }, (_, index) => {
          const starIndex = index + 1;
          const isSelected = starIndex <= deliveryRating;
          return (
            <Pressable
              key={index}
              disabled={order.hasRatedDelivery}
              onPress={() => onRate(starIndex)}
              style={{ borderRadius: r(20), padding: r(4) }}
            >
              <Icon
                name={isSelected ? 'star_rounded' : 'star_outline_rounded'}
                color={isSelected ? palette.fg('#FFB01D') : isDark ? 'rgba(255,255,255,0.3)' : '#C4C4C4'}
                size={sp(34)}
              />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

// ─────────────────────────────────────────────────────────── Section Header
function OrderSummaryDottedHeader() {
  const isDark = useAppTheme().isDark;
  const palette = usePalette();
  const dotColor = isDark ? 'rgba(255,255,255,0.3)' : '#E2E8F0';

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <DottedRule color={dotColor} />
      <View style={{ paddingHorizontal: w(14) }}>
        <Text
          style={{
            color: isDark ? AppColors.textSecondaryDark : palette.fg('#64748B'),
            fontSize: sp(12),
            fontWeight: '700',
            letterSpacing: 0.8,
          }}
        >
          ORDER SUMMARY
        </Text>
      </View>
      <DottedRule color={dotColor} />
    </View>
  );
}

/** Expanded + LayoutBuilder: floor(maxWidth / 6) dashes spread across the width. */
function DottedRule({ color }: { color: string }) {
  const [width, setWidth] = useState(0);
  const count = Math.floor(width / 6);
  return (
    <View
      style={{ flex: 1, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
    >
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={{ width: w(3), height: h(1.5), backgroundColor: color }} />
      ))}
    </View>
  );
}

// ─────────────────────────────────────────────────────────── Locations Summary
function OrderSummaryLocationsCard({ order }: { order: OrderModel }) {
  const isDark = useAppTheme().isDark;
  const cardBg = isDark ? AppColors.surfaceDark : Colors.white;
  const primaryTextColor = isDark ? AppColors.textPrimaryDark : '#1E1E1E';
  const secondaryTextColor = isDark ? AppColors.textSecondaryDark : '#64748B';
  const dividerColor = isDark ? AppColors.borderDark : '#F1F5F9';

  const restaurantName = order.restaurantName.length > 0 ? order.restaurantName : 'Restaurant';
  const customerName = order.receiverName.length > 0 ? order.receiverName : 'You';

  const iconCircle = (icon: string) => (
    <View
      style={{
        width: w(44),
        height: h(44),
        borderRadius: 999,
        backgroundColor: withAlpha(AppColors.primary, 0.1),
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Icon name={icon} color={AppColors.primary} size={sp(22)} />
    </View>
  );

  return (
    <View
      style={{
        width: '100%',
        padding: r(18),
        backgroundColor: cardBg,
        borderRadius: r(20),
        shadowColor: '#000000',
        shadowOpacity: 0.04,
        shadowRadius: 5,
        shadowOffset: { width: 0, height: 2 },
        elevation: 5,
      }}
    >
      {/* Restaurant Pickup Location Row */}
      <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
        {iconCircle('storefront_rounded')}
        <View style={{ width: w(14) }} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: primaryTextColor, fontSize: sp(15), fontWeight: '700' }}>{restaurantName}</Text>
          <View style={{ height: h(3) }} />
          <Text numberOfLines={2} style={{ color: secondaryTextColor, fontSize: sp(12), lineHeight: sp(12) * 1.3 }}>
            {order.restaurantAddress}
          </Text>
        </View>
      </View>

      <View style={{ height: h(14) }} />
      <View style={{ height: 16, justifyContent: 'center' }}>
        <View style={{ height: 1, backgroundColor: dividerColor }} />
      </View>
      <View style={{ height: h(14) }} />

      {/* Drop-off Location Row */}
      <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
        {iconCircle('home_rounded')}
        <View style={{ width: w(14) }} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: primaryTextColor, fontSize: sp(15), fontWeight: '700' }}>
            {`Delivered to ${customerName}`}
          </Text>
          <View style={{ height: h(3) }} />
          <Text numberOfLines={2} style={{ color: secondaryTextColor, fontSize: sp(12), lineHeight: sp(12) * 1.3 }}>
            {order.deliveryAddress.length > 0 ? order.deliveryAddress : 'Delivery address details'}
          </Text>
        </View>
      </View>
    </View>
  );
}

// ─────────────────────────────────────────────────────────── Referral Banner
function ReferralBannerCard() {
  const palette = usePalette();
  // The admin-set referral reward; no amount is promised until it loads.
  const reward = useWatch(referralDetailsProvider).value?.rewardAmount ?? 0;
  return (
    <Pressable
      onPress={() => {
        Haptics.medium();
        void router.push(RouteNames.referral);
      }}
      style={{ borderRadius: r(20) }}
    >
      <View
        style={{
          width: '100%',
          paddingHorizontal: w(16),
          paddingVertical: h(14),
          backgroundColor: AppColors.primary,
          borderRadius: r(20),
          flexDirection: 'row',
          alignItems: 'center',
        }}
      >
        <View
          style={{
            width: w(44),
            height: h(44),
            borderRadius: 999,
            backgroundColor: withAlpha(palette.bg(Colors.white), 0.2),
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="card_giftcard_rounded" color={Colors.white} size={sp(24)} />
        </View>
        <View style={{ width: w(12) }} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: Colors.white, fontSize: sp(13), fontWeight: '600' }}>Refer Friends &</Text>
          <Text style={{ color: Colors.white, fontSize: sp(17), fontWeight: '900' }}>
            {reward > 0 ? `Earn ₹${reward.toFixed(0)}` : 'Earn rewards'}
          </Text>
        </View>
        <View
          style={{
            paddingHorizontal: w(14),
            paddingVertical: h(9),
            backgroundColor: palette.bg(Colors.white),
            borderRadius: r(20),
            flexDirection: 'row',
            alignItems: 'center',
          }}
        >
          <Text style={{ color: AppColors.primary, fontSize: sp(12.5), fontWeight: '700' }}>Refer Now</Text>
          <View style={{ width: w(3) }} />
          <Icon name="chevron_right_rounded" color={palette.fg('#007A3D')} size={sp(18)} />
        </View>
      </View>
    </Pressable>
  );
}

// ─────────────────────────────────────────────────────── Tip Delivery Partner
/**
 * Post-delivery tipping, paid from the wallet (the order is already settled,
 * so a second card payment for ₹20 isn't worth it). Hidden entirely when
 * `GET /food/tips/config` says tipping is off — same rule as checkout.
 */
function TipDeliveryPartnerCard({ order }: { order: OrderModel }) {
  const isDark = useAppTheme().isDark;
  const palette = usePalette();
  const ref = useProviderRef();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  // `.value`, not `.asData`: keeps the last config on screen while it reloads.
  const config = useWatch(tipConfigProvider).value;
  const balance = useWatch(walletViewModelProvider).wallet.balance;

  const tip = async (amount: number) => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setIsSubmitting(true);
    Haptics.medium();

    try {
      await ref.read(orderRemoteDataSourceProvider).tipOrder(order.id, amount);
      if (!mounted.current) return;
      AppSnackbar.success('Thanks — your tip has been added');
      ref.invalidate(orderDetailProvider(order.id));
      void ref.read(walletViewModelProvider.notifier).loadWallet({ isRefresh: true });
    } catch (e) {
      if (!mounted.current) return;
      if (e instanceof Failure) {
        // Server-refusal messages are worded for the customer already.
        if (e.message.toLowerCase().includes('insufficient wallet balance')) {
          AppSnackbar.error(e.message);
          void router.push(RouteNames.wallet);
        } else {
          AppSnackbar.error(e.message);
        }
      } else {
        AppSnackbar.error('Could not add your tip. Please try again.');
      }
    } finally {
      submittingRef.current = false;
      if (mounted.current) setIsSubmitting(false);
    }
  };

  if (config == null || !config.enabled || config.presets.length === 0) return null;

  const alreadyTipped = order.driverTip;
  const muted = isDark ? '#94A3B8' : '#64748B';

  return (
    <View
      style={{
        padding: 16,
        backgroundColor: isDark ? palette.bg('#1E293B') : palette.bg(Colors.white),
        borderRadius: 16,
        borderWidth: 1,
        borderColor: isDark ? palette.line('#334155') : palette.line('#E2E8F0'),
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Icon name="volunteer_activism_rounded" color={AppColors.primary} size={20} />
        <View style={{ width: 8 }} />
        <Text
          style={{ flex: 1, fontSize: 14, fontWeight: '900', color: isDark ? Colors.white : palette.fg('#0F172A') }}
        >
          Tip your delivery partner
        </Text>
      </View>
      <View style={{ height: 4 }} />
      <Text style={{ fontSize: 11.5, color: muted, fontWeight: '500' }}>
        {alreadyTipped > 0
          ? `You've tipped ₹${alreadyTipped.toFixed(0)} on this order · Wallet balance ₹${balance.toFixed(0)}`
          : `Goes to them in full · Wallet balance ₹${balance.toFixed(0)}`}
      </Text>
      <View style={{ height: 12 }} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {config.presets.map((amount: number) => (
          <Pressable
            key={amount}
            disabled={isSubmitting}
            onPress={() => void tip(amount)}
            style={{
              height: 32,
              paddingHorizontal: 12,
              borderRadius: 8,
              borderWidth: 1,
              borderColor: withAlpha(chipOutline(isDark), isSubmitting ? 0.12 : 1),
              justifyContent: 'center',
              opacity: isSubmitting ? 0.38 : 1,
            }}
          >
            <Text
              style={{
                fontSize: 16,
                fontWeight: '600',
                letterSpacing: 0.5,
                color: isDark ? AppColors.textPrimaryDark : AppColors.textPrimaryLight,
              }}
            >
              {`₹${amount}`}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** ActionChip's default side colour (colorScheme.outline / outlineVariant). */
function chipOutline(isDark: boolean): string {
  return isDark ? '#938F99' : '#79747E';
}
