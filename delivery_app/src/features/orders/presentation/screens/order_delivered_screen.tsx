import React, { useState } from 'react';
import { Linking, Pressable, ScrollView, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import * as Clipboard from 'expo-clipboard';
import Svg, { Line } from 'react-native-svg';

import { Text, TextInput } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { h, r, sp, w } from '../../../../ui/screen_util';
import { router } from '../../../../ui/router';
import { showDialog, showSnackBar } from '../../../../ui/overlay';
import { useProviderRef } from '../../../../core/state/riverpod';
import { useIsDarkMode } from '../../../../presentation/branding/app_theme';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { AppColors } from '../../../../core/theme/app_colors';
import { AppConstants } from '../../../../core/constants/app_constants';
import { HapticService } from '../../../../core/services/haptic_service';
import { indianPhone } from '../../../../core/utils/indian_phone';
import type { DeliveryOrder } from '../../data/models/delivery_order';
import { showOrderProductsSheet } from '../widgets/order_products_sheet';
import { activeTripVisibilityControllerProvider } from '../../application/active_trip_visibility_controller';

const PURPLE_ACCENT = '#E040FB';

// RN: the Flutter screen hardcoded tints of the old teal brand (B2EBF2,
// F0FAF8, B2DFDB, 00695C); they are drawn from the brand colour instead.
const BANNER_BORDER = withAlpha(AppColors.primary, 0.15);
const ITEMS_PILL_BG = withAlpha(AppColors.primary, 0.05);
const EMOJI_BADGE_BG = withAlpha(AppColors.primary, 0.25);
const EMOJI_BADGE_FG = AppColors.primaryDark;

/** BoxShadow(color: black @ alpha, blurRadius: blur, offset: (0, dy)). */
function shadow(alpha: number, blur: number, dy: number, color: string = Colors.black): ViewStyle {
  return {
    shadowColor: color,
    shadowOpacity: alpha,
    shadowRadius: blur / 2,
    shadowOffset: { width: 0, height: dy },
    elevation: blur / 2,
  };
}

function showSnack(message: string) {
  showSnackBar({ message, durationMs: 2000, floating: true });
}

/**
 * `canLaunchUrl` answers false for `tel:` unless the dialer is declared in
 * the manifest's `<queries>`, and a false here used to swallow the tap
 * silently — so launch straight away and report a real failure.
 */
async function dial(phone: string) {
  const cleaned = phone.replace(/[^\d+]/g, '');
  if (cleaned.length === 0) {
    showSnack('No contact number available');
    return;
  }
  try {
    await Linking.openURL(`tel:${indianPhone(cleaned)}`);
  } catch {
    showSnack('Could not open the dialer');
  }
}

/**
 * `hh:mm AM` for a real timestamp, `—` when the order did not carry one.
 * These three slots used to print a fixed 09:35 AM / 25 min / 09:35 AM -
 * 10:00 AM on every receipt.
 */
function clock(at: Date | null | undefined): string {
  if (at == null) return '—';
  const hour = at.getHours() % 12 === 0 ? 12 : at.getHours() % 12;
  return (
    `${hour.toString().padStart(2, '0')}:` +
    `${at.getMinutes().toString().padStart(2, '0')} ` +
    `${at.getHours() >= 12 ? 'PM' : 'AM'}`
  );
}

export interface OrderDeliveredScreenProps {
  order?: DeliveryOrder | null;
}

export function OrderDeliveredScreen({ order = null }: OrderDeliveredScreenProps) {
  const ref = useProviderRef();
  const insets = useSafeAreaInsets();
  const [selectedRating, setSelectedRating] = useState(5);
  const [noteText, setNoteText] = useState<string | null>(null);

  const openAddNoteDialog = async () => {
    const saved = await showDialog<string>({
      useDefaultContainer: false,
      builder: (close) => <AddNoteDialog initialText={noteText} close={close} />,
    });
    if (saved !== undefined) {
      setNoteText(saved);
      showSnack('Note saved');
    }
  };

  // The receipt for a delivery that actually happened, so every field comes
  // off that order. It used to fall back to a sample delivery — The Biryani
  // House, order #MF78562, two named dishes, a ₹68.00 earning split 70/30
  // into an invented base fare and tip, over 2.1 km — none of which the
  // backend had sent.
  const noData = '—';
  const storeName = order != null && order.store.name.length > 0 ? order.store.name : 'Store';
  const storeAddress =
    order != null && order.store.address.length > 0 ? order.store.address : 'Address not provided';
  const customerName = order != null && order.customerName.length > 0 ? order.customerName : 'Customer';
  const customerAddress =
    order != null && order.deliveryAddress.fullAddress.length > 0
      ? order.deliveryAddress.fullAddress
      : 'Address not provided';
  const orderCode = order != null && order.orderCode.length > 0 ? `#${order.orderCode}` : noData;

  const itemsSummaryStr =
    order != null && order.items.length > 0 ? order.items.map((e) => e.name).join(', ') : 'No item details available';
  const itemsCount = order?.items.length ?? 0;

  // Duration → ms; inMinutes truncates.
  const deliveryDuration = order?.deliveryDuration;
  const deliveryMinutes = deliveryDuration == null ? null : Math.trunc(deliveryDuration / 60000);
  const riderEarning = order?.riderEarning ?? 0;
  const orderTotal = order?.total ?? 0;
  const collectedCash = order?.paymentMethod.toLowerCase() === 'cash';

  const tripDist = order?.tripDistanceKm ?? 0;

  const circleButton = (size: number, alpha: number): ViewStyle => ({
    width: r(size),
    height: r(size),
    borderRadius: r(size) / 2,
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.grey200,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow(alpha, 6, 2),
  });

  const iconBubble = (icon: string, pad: number, size: number) => (
    <View style={{ padding: r(pad), backgroundColor: AppColors.primaryLight, borderRadius: 999 }}>
      <Icon name={icon} color={AppColors.primaryDark} size={sp(size)} />
    </View>
  );

  const vDivider = (height: number) => (
    <View style={{ width: w(1), height: h(height), backgroundColor: Colors.grey200 }} />
  );

  const stepLabel = (label: string, weight: '600' | '800') => (
    <View style={{ width: 75 }}>
      <Text style={{ textAlign: 'center', fontSize: 10, fontWeight: weight, color: AppColors.primaryDark }}>{label}</Text>
    </View>
  );

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: '#F8FAF9',
        paddingTop: insets.top,
        paddingBottom: insets.bottom,
        paddingLeft: insets.left,
        paddingRight: insets.right,
      }}
    >
      {/* 1. Top App Bar Header */}
      <View style={{ paddingHorizontal: w(16), paddingVertical: h(10), flexDirection: 'row', alignItems: 'center' }}>
        <Pressable
          onPress={() => {
            HapticService.light();
            if (router.canPop()) {
              router.pop();
            } else {
              router.go('/main');
            }
          }}
          style={circleButton(40, 0.05)}
        >
          <Icon name="arrow_back" color={Colors.black87} size={sp(20)} />
        </Pressable>
        <View style={{ width: w(12) }} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: '800', fontSize: sp(18), color: Colors.black87, lineHeight: sp(18) * 1.1 }}>
            Delivered
          </Text>
          <View style={{ height: h(2) }} />
          <Text style={{ fontSize: sp(12), color: Colors.grey600 }}>Order delivered successfully</Text>
        </View>
        <Pressable onPress={() => void dial(order?.customerPhone ?? '')} style={{ alignItems: 'center' }}>
          <View style={circleButton(40, 0.05)}>
            <Icon name="call_outlined" color={AppColors.primaryDark} size={sp(19)} />
          </View>
          <View style={{ height: h(3) }} />
          <Text style={{ fontSize: sp(11), color: Colors.grey700, fontWeight: '500' }}>Call</Text>
        </Pressable>
        <View style={{ width: w(12) }} />
        <Pressable onPress={() => showSnack('Chat closed for completed order')} style={{ alignItems: 'center' }}>
          <View style={circleButton(40, 0.05)}>
            <Icon name="chat_bubble_outline_rounded" color={AppColors.primaryDark} size={sp(18)} />
          </View>
          <View style={{ height: h(3) }} />
          <Text style={{ fontSize: sp(11), color: Colors.grey700, fontWeight: '500' }}>Chat</Text>
        </Pressable>
      </View>

      {/* 2. 4-Step Stepper Header (All 4 Completed) */}
      <View style={{ paddingLeft: w(16), paddingRight: w(16), paddingTop: h(4), paddingBottom: h(14) }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          {Array.from({ length: 7 }, (_, i) => {
            if (i % 2 === 1) {
              return (
                <View
                  key={i}
                  style={{ flex: 1, height: h(2.5), marginHorizontal: w(2), backgroundColor: AppColors.primaryDark }}
                />
              );
            }
            const stepNum = Math.floor(i / 2) + 1;
            const isStep4 = stepNum === 4;
            return (
              <View
                key={i}
                style={{
                  width: r(28),
                  height: r(28),
                  borderRadius: r(14),
                  backgroundColor: AppColors.primaryDark,
                  alignItems: 'center',
                  justifyContent: 'center',
                  ...(isStep4 ? shadow(0.3, 6, 2, AppColors.primaryDark) : null),
                }}
              >
                {isStep4 ? (
                  <Text style={{ fontSize: sp(12), fontWeight: '800', color: Colors.white }}>4</Text>
                ) : (
                  <Icon name="check" size={sp(15)} color={Colors.white} />
                )}
              </View>
            );
          })}
        </View>
        <View style={{ height: h(6) }} />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {stepLabel('Picked up', '600')}
          {stepLabel('On the Way', '600')}
          {stepLabel('Arrived', '600')}
          {stepLabel('Delivered', '800')}
        </View>
      </View>

      {/* Scrollable Content */}
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: w(16) }}>
        {/* 3. Celebration Banner / Earnings Card */}
        <View
          style={{
            width: '100%',
            padding: r(16),
            backgroundColor: AppColors.primaryLight,
            borderRadius: r(20),
            borderWidth: 1,
            borderColor: BANNER_BORDER,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            {/* 3D Delivery Bag Graphic */}
            <View style={{ width: r(90), height: r(90), alignItems: 'center', justifyContent: 'center' }}>
              {/* Sparkle dots background */}
              <View style={{ position: 'absolute', top: h(4), left: w(6) }}>
                <Icon name="auto_awesome" color={AppColors.primaryDark} size={sp(16)} />
              </View>
              <View style={{ position: 'absolute', top: h(10), right: w(8) }}>
                <Icon name="star_rate_rounded" color={Colors.amber} size={sp(14)} />
              </View>
              <View
                style={{
                  position: 'absolute',
                  bottom: h(8),
                  left: w(2),
                  width: r(6),
                  height: r(6),
                  borderRadius: r(3),
                  backgroundColor: PURPLE_ACCENT,
                }}
              />
              <View
                style={{
                  position: 'absolute',
                  bottom: h(12),
                  right: w(4),
                  width: r(5),
                  height: r(5),
                  borderRadius: r(2.5),
                  backgroundColor: Colors.amber,
                }}
              />

              {/* Main Shopping Bag with Checkmark */}
              <View
                style={{
                  width: r(68),
                  height: r(72),
                  backgroundColor: AppColors.primaryDark,
                  borderRadius: r(16),
                  alignItems: 'center',
                  justifyContent: 'center',
                  ...shadow(0.3, 10, 4, AppColors.primaryDark),
                }}
              >
                <View
                  style={{
                    width: w(24),
                    height: h(8),
                    borderWidth: 2,
                    borderColor: Colors.white70,
                    borderTopLeftRadius: r(6),
                    borderTopRightRadius: r(6),
                  }}
                />
                <View style={{ height: h(4) }} />
                <View style={{ padding: r(6), backgroundColor: Colors.white, borderRadius: 999 }}>
                  <Icon name="check_rounded" color={AppColors.primaryDark} size={sp(20)} />
                </View>
              </View>
            </View>
            <View style={{ width: w(14) }} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '900', fontSize: sp(16), color: Colors.black87, lineHeight: sp(16) * 1.2 }}>
                Hooray! Order Delivered 🎉
              </Text>
              <View style={{ height: h(4) }} />
              <Text style={{ fontSize: sp(12), color: Colors.grey700 }}>Thank you for completing the delivery</Text>
            </View>
          </View>
          <View style={{ height: h(14) }} />

          {/* Inner Nested White Card (You earned) */}
          <View
            style={{
              paddingHorizontal: w(16),
              paddingVertical: h(12),
              backgroundColor: Colors.white,
              borderRadius: r(14),
              flexDirection: 'row',
              ...shadow(0.03, 8, 2),
            }}
          >
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: sp(11), color: Colors.grey600, fontWeight: '500' }}>You earned</Text>
              <View style={{ height: h(2) }} />
              <Text style={{ fontWeight: '900', fontSize: sp(22), color: AppColors.primaryDark }}>
                {riderEarning > 0 ? `₹${riderEarning.toFixed(2)}` : noData}
              </Text>
            </View>
            {/* A "Customer Rating ⭐ 5.0" column sat here as a literal. The
                customer rates after delivery and DeliveryOrder carries no
                rating at all, so it showed every rider a five-star score that
                did not exist. */}
          </View>
        </View>
        <View style={{ height: h(14) }} />

        {/* 4. Order ID, Order Time, Payment Header Grid */}
        <View
          style={{
            paddingHorizontal: w(14),
            paddingVertical: h(12),
            backgroundColor: Colors.white,
            borderRadius: r(16),
            borderWidth: 1,
            borderColor: Colors.grey200,
            flexDirection: 'row',
            alignItems: 'center',
          }}
        >
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>
            {iconBubble('assignment_outlined', 6, 14)}
            <View style={{ width: w(6) }} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: sp(9), fontWeight: '700', color: Colors.grey500 }}>ORDER ID</Text>
              <View style={{ height: h(2) }} />
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                {/* Shrinks to fit rather than cutting the id short. */}
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  style={{ flexShrink: 1, fontWeight: '900', fontSize: sp(13), color: Colors.black87 }}
                >
                  {orderCode}
                </Text>
                <View style={{ width: w(4) }} />
                <Pressable
                  onPress={() => {
                    void Clipboard.setStringAsync(orderCode);
                    HapticService.light();
                    showSnack('Order ID copied to clipboard');
                  }}
                >
                  <Icon name="copy_rounded" color={AppColors.primaryDark} size={sp(13)} />
                </Pressable>
              </View>
            </View>
          </View>
          {vDivider(28)}
          <View style={{ flex: 1, paddingLeft: w(8), flexDirection: 'row', alignItems: 'center' }}>
            {iconBubble('access_time_rounded', 6, 14)}
            <View style={{ width: w(6) }} />
            <View>
              <Text style={{ fontSize: sp(9), fontWeight: '700', color: Colors.grey500 }}>ORDER TIME</Text>
              <View style={{ height: h(2) }} />
              <Text style={{ fontWeight: '900', fontSize: sp(13), color: Colors.black87 }}>{clock(order?.placedAt)}</Text>
            </View>
          </View>
          {vDivider(28)}
          <View style={{ flex: 1, paddingLeft: w(8), flexDirection: 'row', alignItems: 'center' }}>
            {iconBubble('account_balance_wallet_outlined', 6, 14)}
            <View style={{ width: w(6) }} />
            <View>
              <Text style={{ fontSize: sp(9), fontWeight: '700', color: Colors.grey500 }}>PAYMENT</Text>
              <View style={{ height: h(2) }} />
              <Text style={{ fontWeight: '900', fontSize: sp(13), color: Colors.black87 }}>
                {order?.isPaid === true ? 'Prepaid' : 'Prepaid'}
              </Text>
            </View>
          </View>
        </View>
        <View style={{ height: h(14) }} />

        {/* 5. Route Card (Pickup From -> Delivered To) */}
        <View
          style={{
            padding: r(14),
            backgroundColor: Colors.white,
            borderRadius: r(18),
            borderWidth: 1,
            borderColor: Colors.grey200,
          }}
        >
          {/* Pickup Store Row */}
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <StoreAvatar url={order?.store.displayImage ?? null} />
            <View style={{ width: w(12) }} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: AppColors.primaryDark, fontWeight: '800', fontSize: sp(9) }}>PICKUP FROM</Text>
              <View style={{ height: h(2) }} />
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Text
                  numberOfLines={1}
                  style={{ flexShrink: 1, fontWeight: '800', fontSize: sp(15), color: Colors.black87 }}
                >
                  {storeName}
                </Text>
                <View style={{ width: w(4) }} />
                <Icon name="verified_rounded" color={AppColors.primaryDark} size={sp(15)} />
              </View>
              <View style={{ height: h(2) }} />
              <Text numberOfLines={2} style={{ fontSize: sp(11), color: Colors.grey600, lineHeight: sp(11) * 1.2 }}>
                {storeAddress}
              </Text>
            </View>
            <View style={{ width: w(8) }} />
            <Pressable onPress={() => void dial(order?.store.phone ?? '')} style={circleButton(36, 0.04)}>
              <Icon name="call_outlined" color={AppColors.primaryDark} size={sp(16)} />
            </Pressable>
          </View>

          {/* Vertical Dotted Line Connector */}
          <View style={{ paddingLeft: w(24), paddingTop: h(6), paddingBottom: h(6), alignItems: 'flex-start' }}>
            <Svg width={2} height={h(22)} style={{ marginLeft: -1 }}>
              <Line
                x1={1}
                y1={0}
                x2={1}
                y2={h(22)}
                stroke={Colors.grey400}
                strokeWidth={1.5}
                strokeLinecap="round"
                strokeDasharray="3 3"
              />
            </Svg>
          </View>

          {/* Delivered To Customer Row */}
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View
              style={{
                width: r(50),
                height: r(50),
                borderRadius: r(25),
                backgroundColor: AppColors.primaryDark,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon name="home_rounded" color={Colors.white} size={sp(25)} />
            </View>
            <View style={{ width: w(12) }} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: AppColors.primaryDark, fontWeight: '800', fontSize: sp(9) }}>DELIVERED TO</Text>
              <View style={{ height: h(2) }} />
              <Text numberOfLines={1} style={{ fontWeight: '800', fontSize: sp(15), color: Colors.black87 }}>
                {customerName}
              </Text>
              <View style={{ height: h(2) }} />
              <Text numberOfLines={2} style={{ fontSize: sp(11), color: Colors.grey600, lineHeight: sp(11) * 1.2 }}>
                {customerAddress}
              </Text>
            </View>
            <View style={{ width: w(8) }} />
            <Pressable onPress={() => void dial(order?.customerPhone ?? '')} style={circleButton(36, 0.04)}>
              <Icon name="call_outlined" color={AppColors.primaryDark} size={sp(16)} />
            </Pressable>
          </View>
        </View>
        <View style={{ height: h(14) }} />

        {/* 6. Order Items Summary Pill */}
        <Pressable
          onPress={() => {
            if (order != null) void showOrderProductsSheet({ order });
          }}
          style={{
            paddingHorizontal: w(14),
            paddingVertical: h(12),
            backgroundColor: ITEMS_PILL_BG,
            borderRadius: r(14),
            flexDirection: 'row',
            alignItems: 'center',
          }}
        >
          {iconBubble('local_mall_outlined', 8, 18)}
          <View style={{ width: w(10) }} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '800', fontSize: sp(13), color: Colors.black87 }}>Order Items ({itemsCount})</Text>
            <View style={{ height: h(2) }} />
            <Text numberOfLines={1} style={{ fontSize: sp(11), color: Colors.grey600 }}>
              {itemsSummaryStr}
            </Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text style={{ color: AppColors.primaryDark, fontWeight: '700', fontSize: sp(11) }}>View Details</Text>
            <Icon name="chevron_right_rounded" color={AppColors.primaryDark} size={sp(16)} />
          </View>
        </Pressable>
        <View style={{ height: h(14) }} />

        {/* 7. Financial Breakdown (Total Earnings, Distance, Delivery Time) */}
        <View
          style={{
            padding: r(14),
            backgroundColor: Colors.white,
            borderRadius: r(16),
            borderWidth: 1,
            borderColor: Colors.grey200,
            flexDirection: 'row',
            alignItems: 'center',
          }}
        >
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>
            {iconBubble('currency_rupee_rounded', 8, 16)}
            <View style={{ width: w(6) }} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: sp(10), color: Colors.grey600 }}>Total Earnings</Text>
              <View style={{ height: h(1) }} />
              <Text style={{ fontWeight: '900', fontSize: sp(14), color: Colors.black87 }}>
                {riderEarning > 0 ? `₹${riderEarning.toFixed(2)}` : noData}
              </Text>
              <View style={{ height: h(2) }} />
              <Text style={{ fontSize: sp(8.5), color: Colors.grey500 }}>
                {collectedCash ? `Collected ₹${orderTotal.toFixed(2)} cash` : 'Prepaid order'}
              </Text>
              <Text style={{ fontSize: sp(8.5), color: AppColors.primaryDark, fontWeight: '700' }}>
                Order value ₹{orderTotal.toFixed(2)}
              </Text>
            </View>
          </View>
          {vDivider(42)}
          <View style={{ flex: 1, paddingLeft: w(6), flexDirection: 'row', alignItems: 'center' }}>
            {iconBubble('alt_route_rounded', 8, 16)}
            <View style={{ width: w(6) }} />
            <View>
              <Text style={{ fontSize: sp(10), color: Colors.grey600 }}>Distance</Text>
              <View style={{ height: h(2) }} />
              <Text style={{ fontWeight: '900', fontSize: sp(14), color: Colors.black87 }}>
                {tripDist > 0 ? `${tripDist.toFixed(1)} km` : noData}
              </Text>
            </View>
          </View>
          {vDivider(42)}
          <View style={{ flex: 1, paddingLeft: w(6), flexDirection: 'row', alignItems: 'center' }}>
            {iconBubble('access_time_rounded', 8, 16)}
            <View style={{ width: w(6) }} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: sp(10), color: Colors.grey600 }}>Delivery Time</Text>
              <View style={{ height: h(1) }} />
              <Text style={{ fontWeight: '900', fontSize: sp(14), color: Colors.black87 }}>
                {deliveryMinutes == null ? noData : `${deliveryMinutes} min`}
              </Text>
              <View style={{ height: h(2) }} />
              <Text numberOfLines={1} style={{ fontSize: sp(8), color: Colors.grey500 }}>
                {`${clock(order?.placedAt)} - ${clock(order?.deliveredAt)}`}
              </Text>
            </View>
          </View>
        </View>
        <View style={{ height: h(14) }} />

        {/* 8. "How was your experience?" Rating Card */}
        <View
          style={{
            padding: r(14),
            backgroundColor: Colors.white,
            borderRadius: r(18),
            borderWidth: 1,
            borderColor: Colors.grey200,
            flexDirection: 'row',
            alignItems: 'center',
          }}
        >
          {/* Smiling Emoji Badge */}
          <View
            style={{
              width: r(44),
              height: r(44),
              borderRadius: r(22),
              backgroundColor: EMOJI_BADGE_BG,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="sentiment_very_satisfied_rounded" color={EMOJI_BADGE_FG} size={sp(28)} />
            {/* A hardcoded "5.0" badge hung here on the prompt asking the
                rider to rate — a score nobody had given yet. */}
          </View>
          <View style={{ width: w(12) }} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '800', fontSize: sp(13), color: Colors.black87 }}>How was your experience?</Text>
            <View style={{ height: h(2) }} />
            <Text style={{ fontSize: sp(10.5), color: Colors.grey500 }}>Rate your experience for this delivery</Text>
            <View style={{ height: h(6) }} />
            <View style={{ flexDirection: 'row' }}>
              {Array.from({ length: 5 }, (_, index) => {
                const starIndex = index + 1;
                const isFilled = starIndex <= selectedRating;
                return (
                  <Pressable
                    key={index}
                    onPress={() => {
                      HapticService.light();
                      setSelectedRating(starIndex);
                    }}
                    style={{ paddingRight: w(3) }}
                  >
                    <Icon
                      name={isFilled ? 'star_rounded' : 'star_border_rounded'}
                      color={isFilled ? Colors.amber : Colors.grey300}
                      size={sp(20)}
                    />
                  </Pressable>
                );
              })}
            </View>
          </View>
          <Pressable
            onPress={() => void openAddNoteDialog()}
            style={{
              paddingHorizontal: w(12),
              paddingVertical: h(8),
              borderWidth: 1.2,
              borderColor: AppColors.primaryDark,
              borderRadius: r(10),
            }}
          >
            <Text style={{ color: AppColors.primaryDark, fontWeight: '700', fontSize: sp(12) }}>
              {noteText != null ? 'Edit Note' : 'Add Note'}
            </Text>
          </Pressable>
        </View>
        <View style={{ height: h(16) }} />

        {/* 9. Bottom Action Buttons (View Earnings Summary & Go Online) */}
        <View style={{ flexDirection: 'row', alignItems: 'stretch' }}>
          <Pressable
            onPress={() => {
              HapticService.light();
              router.go('/main');
            }}
            style={{
              flex: 1,
              paddingVertical: h(14),
              paddingHorizontal: 12,
              borderWidth: 1.2,
              borderColor: AppColors.primaryDark,
              borderRadius: r(14),
              backgroundColor: Colors.white,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="assignment_outlined" color={AppColors.primaryDark} size={sp(18)} />
            <View style={{ width: w(6) }} />
            <Text
              numberOfLines={1}
              style={{ flexShrink: 1, color: AppColors.primaryDark, fontWeight: '800', fontSize: sp(11.5) }}
            >
              View Earnings Summary
            </Text>
          </Pressable>
          <View style={{ width: w(10) }} />
          <Pressable
            onPress={() => {
              HapticService.light();
              ref.read(activeTripVisibilityControllerProvider.notifier).hide();
              router.go('/main');
            }}
            style={{
              flex: 1,
              backgroundColor: AppColors.primaryDark,
              paddingHorizontal: w(12),
              paddingVertical: h(10),
              borderRadius: r(14),
              flexDirection: 'row',
              alignItems: 'center',
              ...shadow(0.2, 4, 1),
            }}
          >
            <View style={{ padding: r(6), backgroundColor: Colors.white, borderRadius: 999 }}>
              <Icon name="lock_outline_rounded" color={AppColors.primaryDark} size={sp(16)} />
            </View>
            <View style={{ width: w(8) }} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '800', fontSize: sp(13), color: Colors.white }}>Go Online</Text>
              <Text style={{ fontSize: sp(9), color: withAlpha(Colors.white, 0.8) }}>You are now online</Text>
            </View>
            <Icon name="chevron_right_rounded" color={Colors.white} size={sp(20)} />
          </Pressable>
        </View>
        <View style={{ height: h(20) }} />
      </ScrollView>
    </View>
  );
}

function AddNoteDialog({ initialText, close }: { initialText: string | null; close: (result?: string) => void }) {
  const isDark = useIsDarkMode();
  const [text, setText] = useState(initialText ?? '');
  const [focused, setFocused] = useState(false);
  const surface = isDark ? AppColors.darkSurface : AppColors.lightSurface;
  const textColor = isDark ? AppColors.darkTextPrimary : AppColors.lightTextPrimary;
  return (
    <View
      style={{
        backgroundColor: surface,
        borderRadius: r(16),
        marginHorizontal: 40,
        minWidth: 280,
        paddingTop: 24,
        paddingHorizontal: 24,
        paddingBottom: 24,
      }}
    >
      <Text style={{ fontWeight: '800', fontSize: sp(16), color: textColor }}>Add Note</Text>
      <View style={{ height: 16 }} />
      <TextInput
        value={text}
        onChangeText={setText}
        multiline
        numberOfLines={3}
        textAlignVertical="top"
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        placeholder="Share details about this delivery experience..."
        placeholderTextColor={Colors.grey400}
        style={{
          color: textColor,
          minHeight: 96,
          borderRadius: r(12),
          borderWidth: focused ? 2 : 1,
          borderColor: focused ? AppColors.primaryDark : Colors.grey500,
          paddingHorizontal: 12,
          paddingVertical: 12,
        }}
      />
      <View style={{ height: 24 }} />
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center' }}>
        <Pressable onPress={() => close()} style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
          <Text style={{ color: Colors.grey600, fontWeight: '700' }}>Cancel</Text>
        </Pressable>
        <View style={{ width: 8 }} />
        <Pressable
          onPress={() => close(text)}
          style={{
            backgroundColor: AppColors.primaryDark,
            borderRadius: r(8),
            paddingHorizontal: 24,
            minHeight: 40,
            justifyContent: 'center',
          }}
        >
          <Text style={{ color: Colors.white, fontWeight: '800' }}>Save</Text>
        </Pressable>
      </View>
    </View>
  );
}

function StoreAvatar({ url }: { url: string | null }) {
  const [failed, setFailed] = useState(false);
  const resolved = url != null ? AppConstants.resolveMediaUrl(url) : '';
  return (
    <View
      style={{
        width: r(50),
        height: r(50),
        borderRadius: r(25),
        overflow: 'hidden',
        backgroundColor: '#3E2723', // Dark gold theme for store icon
      }}
    >
      {resolved.length > 0 && !failed ? (
        <Image
          source={{ uri: resolved }}
          style={{ width: r(50), height: r(50) }}
          contentFit="cover"
          cachePolicy="memory-disk"
          onError={() => setFailed(true)}
        />
      ) : (
        <FallbackStoreLogo />
      )}
    </View>
  );
}

function FallbackStoreLogo() {
  return (
    <View
      style={{
        width: r(50),
        height: r(50),
        borderRadius: r(25),
        backgroundColor: '#2C1B18',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Icon name="restaurant_rounded" color="#FFB300" size={sp(24)} />
    </View>
  );
}
