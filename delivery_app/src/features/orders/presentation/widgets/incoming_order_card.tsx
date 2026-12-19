import React from 'react';
import { Pressable, StyleSheet, View, type TextStyle } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { Image } from 'expo-image';
import { Text } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { AppColors } from '../../../../core/theme/app_colors';
import { approxDriveMins, formatEtaMins, type DeliveryOrder } from '../../data/models/delivery_order';

export interface IncomingOrderCardProps {
  order: DeliveryOrder;
  secondsLeft: number;
  totalSeconds: number;
  onAccept: (() => void) | null;
  onReject: (() => void) | null;
  etaMins?: number | null;
  /** Live km from the rider to the restaurant; the offer's own figure when absent. */
  toRestaurantKm?: number | null;
  busy?: boolean;
}

const _tealPrimary = AppColors.primary;
const _tealHeader = AppColors.primaryDark;
const _tealBgLight = AppColors.primaryLight;
const _darkText = AppColors.lightTextPrimary;
const _subtitleColor = AppColors.lightTextSecondary;
const _borderColor = AppColors.lightBorder;
const _yellowBg = '#FFFBEB';

/**
 * Placeholder for a figure the offer payload did not carry. Never a
 * plausible-looking number: a rider deciding in 20 seconds must be able to
 * tell "no data" from "small trip".
 */
const _unknown = '—';

function _km(value: number | null | undefined): string {
  return value == null || value <= 0 ? _unknown : `${value.toFixed(1)} km`;
}

/** Circular icon badge (Container + BoxShape.circle). */
function _Badge({ padding, bg, name, size, color }: { padding: number; bg: string; name: string; size: number; color: string }) {
  return (
    <View style={{ padding, backgroundColor: bg, borderRadius: 999, alignSelf: 'center' }}>
      <Icon name={name} size={size} color={color} />
    </View>
  );
}

const sectionLabel: TextStyle = { fontSize: 10, fontWeight: '800', color: _tealPrimary, letterSpacing: 0.5 };
const nameStyle: TextStyle = { fontSize: 15, fontWeight: '800', color: _darkText };
const addrStyle: TextStyle = { fontSize: 11.5, fontWeight: '400', color: _subtitleColor };
const metricValue: TextStyle = { fontSize: 15, fontWeight: '900', color: _darkText };
const metricLabel: TextStyle = { fontSize: 10, fontWeight: '500', color: _subtitleColor };

function _Divider() {
  return <View style={{ marginVertical: 12, height: 1, backgroundColor: _borderColor }} />;
}

/** Determinate CircularProgressIndicator (starts at 12 o'clock, clockwise). */
function _Dial({ fraction }: { fraction: number }) {
  const size = 72;
  const stroke = 6;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  return (
    <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
      <Circle cx={size / 2} cy={size / 2} r={radius} stroke={withAlpha(Colors.white, 0.25)} strokeWidth={stroke} fill="none" />
      <Circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        stroke={Colors.white}
        strokeWidth={stroke}
        fill="none"
        strokeDasharray={`${circumference} ${circumference}`}
        strokeDashoffset={circumference * (1 - fraction)}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
    </Svg>
  );
}

/**
 * The incoming-order alert card matching the design specification.
 *
 * Deliberately free of Riverpod, ScreenUtil and plugins: rendered by both the
 * in-app IncomingOrderScreen and background overlay engine.
 */
export function IncomingOrderCard({ order, secondsLeft, totalSeconds, onAccept, onReject, etaMins = null, toRestaurantKm = null }: IncomingOrderCardProps) {
  // Door-to-door: the server's live ETA when it has one; else the rider's
  // routed leg to the store plus the store→customer drive; else the order's
  // own estimate (straight-line parts marked "~").
  const etaLabel = (() => {
    const e = order.eta;
    if (e != null && !e.approx) return formatEtaMins(e.mins);
    const tripMins = order.tripDurationMins ?? 0;
    const tripKm = order.tripDistanceKm ?? 0;
    if (etaMins != null && etaMins > 0 && (tripMins > 0 || tripKm > 0)) {
      return formatEtaMins(etaMins + (tripMins > 0 ? tripMins : approxDriveMins(tripKm)), tripMins <= 0);
    }
    return e == null ? _unknown : formatEtaMins(e.mins, e.approx);
  })();

  const fraction = totalSeconds <= 0 ? 0.0 : Math.min(1, Math.max(0, secondsLeft / totalSeconds));

  // Everything below comes off the offer itself. It previously fell back to
  // a sample order whenever a field was missing, which meant a rider could
  // accept on a figure the backend never sent.
  const restaurantName = order.store.name.length > 0 ? order.store.name : 'Pickup store';
  const restaurantAddr = order.store.address.length > 0 ? order.store.address : 'Address not provided';

  const customerName = order.customerName.length > 0 ? order.customerName : 'Customer';
  const customerAddr =
    order.deliveryAddress.fullAddress.length > 0 ? order.deliveryAddress.fullAddress : 'Address not provided';

  const totalEarning = order.riderEarning;
  const orderTotal = order.total;
  const collectCash = order.paymentMethod.toLowerCase() === 'cash';

  const itemsCount = order.items.length;
  const notes = order.deliveryInstructions?.trim() ?? '';

  return (
    <View
      style={{
        width: '100%',
        backgroundColor: Colors.white,
        borderRadius: 24,
        borderWidth: 1,
        borderColor: _borderColor,
        shadowColor: Colors.black,
        shadowOpacity: 0.15,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 8 },
        elevation: 12,
      }}
    >
      <View style={{ borderRadius: 23, overflow: 'hidden' }}>
        {/* 1. TOP CURVED TEAL HEADER WITH TIMER DIAL */}
        <View
          style={{
            width: '100%',
            paddingLeft: 16,
            paddingRight: 16,
            paddingTop: 14,
            paddingBottom: 18,
            backgroundColor: _tealHeader,
            alignItems: 'center',
          }}
        >
          {/* Top Speaker Icon + Title + Subtitle */}
          <View style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch' }}>
            <_Badge padding={6} bg={withAlpha(Colors.white, 0.2)} name="volume_up_rounded" size={18} color={Colors.white} />
            <View style={{ flex: 1, alignItems: 'center' }}>
              <Text style={{ fontSize: 22, fontWeight: '900', color: Colors.white }}>New Order!</Text>
              <View style={{ height: 2 }} />
              {order.isQuickDelivery ? (
                <View style={{ paddingHorizontal: 8, paddingVertical: 2, backgroundColor: '#FFB300', borderRadius: 6 }}>
                  <Text style={{ fontSize: 12, fontWeight: '900', color: Colors.black87 }}>⚡ QUICK DELIVERY</Text>
                </View>
              ) : (
                <Text style={{ fontSize: 13, fontWeight: '500', color: Colors.white }}>1 Rider = 1 Order</Text>
              )}
            </View>
            <View style={{ width: 30 }} />
            {/* Spacer balancing left icon */}
          </View>

          <View style={{ height: 14 }} />

          {/* Circular Progress Countdown Dial */}
          <View style={{ width: 72, height: 72, alignItems: 'center', justifyContent: 'center' }}>
            <_Dial fraction={fraction} />
            <View style={{ alignItems: 'center' }}>
              <Text style={{ fontSize: 20, fontWeight: '900', color: _tealHeader }}>{`${secondsLeft}`}</Text>
              <Text style={{ fontSize: 10, fontWeight: '600', color: _tealHeader }}>sec</Text>
            </View>
          </View>

          <View style={{ height: 10 }} />

          <Text style={{ fontSize: 12, fontWeight: '500', color: Colors.white }}>Please respond quickly</Text>
        </View>

        {/* 2. MAIN DETAILS BODY CONTAINER */}
        <View style={{ padding: 16 }}>
          {/* PICKUP FROM ROW */}
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            {/* Black/Gold Chef Hat Avatar */}
            <View
              style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: '#1E1E1E', alignItems: 'center', justifyContent: 'center' }}
            >
              <Icon name="soup_kitchen_rounded" color="#FFB800" size={22} />
              {/* The restaurant's photo over the chef hat, once it loads. */}
              {order.store.displayImage != null && order.store.displayImage.length > 0 && (
                <Image
                  source={{ uri: order.store.displayImage }}
                  style={{ position: 'absolute', width: 44, height: 44, borderRadius: 22 }}
                  contentFit="cover"
                />
              )}
            </View>
            <View style={{ width: 12 }} />
            <View style={{ flex: 1 }}>
              <Text style={sectionLabel}>PICKUP FROM</Text>
              <View style={{ height: 2 }} />
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Text numberOfLines={1} style={[nameStyle, { flexShrink: 1 }]}>
                  {restaurantName}
                </Text>
                <View style={{ width: 4 }} />
                <Icon name="check_circle_rounded" size={14} color={_tealPrimary} />
              </View>
              <View style={{ height: 2 }} />
              <Text numberOfLines={2} style={addrStyle}>
                {restaurantAddr}
              </Text>
            </View>
            <View style={{ width: 8 }} />
            {/* Phone Call Action Button */}
            <_Badge padding={8} bg={_tealBgLight} name="phone_rounded" size={18} color={_tealPrimary} />
          </View>

          <_Divider />

          {/* DELIVER TO ROW */}
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            {/* Teal Avatar with User Icon */}
            <View
              style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: _tealBgLight, alignItems: 'center', justifyContent: 'center' }}
            >
              <Icon name="person_rounded" color={_tealPrimary} size={22} />
            </View>
            <View style={{ width: 12 }} />
            <View style={{ flex: 1 }}>
              <Text style={sectionLabel}>DELIVER TO</Text>
              <View style={{ height: 2 }} />
              <Text numberOfLines={1} style={nameStyle}>
                {customerName}
              </Text>
              <View style={{ height: 2 }} />
              <Text numberOfLines={2} style={addrStyle}>
                {customerAddr}
              </Text>
            </View>
            <View style={{ width: 8 }} />
            {/* Phone Call Action Button */}
            <_Badge padding={8} bg={_tealBgLight} name="phone_rounded" size={18} color={_tealPrimary} />
          </View>

          <_Divider />

          {/* TRIP METRICS GRID (3 Columns) */}
          <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
            {/* Column 1: Distance to the restaurant only. The customer leg is
                shown once the food is picked up. */}
            <View style={{ flex: 1, alignItems: 'center' }}>
              <_Badge padding={6} bg={_tealBgLight} name="alt_route_rounded" size={16} color={_tealPrimary} />
              <View style={{ height: 6 }} />
              <Text style={metricValue}>{_km(toRestaurantKm ?? order.pickupDistanceKm)}</Text>
              <View style={{ height: 2 }} />
              <Text style={metricLabel}>To Restaurant</Text>
            </View>

            {/* Column 2: Estimated Time */}
            <View style={{ flex: 1, alignItems: 'center' }}>
              <_Badge padding={6} bg={_tealBgLight} name="access_time_rounded" size={16} color={_tealPrimary} />
              <View style={{ height: 6 }} />
              <Text style={metricValue}>{etaLabel}</Text>
              <View style={{ height: 2 }} />
              <Text style={metricLabel}>Estimated Time</Text>
            </View>

            {/* Column 3: Total Earning */}
            <View style={{ flex: 1, alignItems: 'center' }}>
              <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', alignSelf: 'stretch' }}>
                <_Badge padding={6} bg={_tealBgLight} name="currency_rupee_rounded" size={16} color={_tealPrimary} />
                <View style={{ width: 4 }} />
                {/* flexShrink: at 320px this column is ~95px wide and the label overflowed it. */}
                <Text numberOfLines={1} style={[metricLabel, { flexShrink: 1 }]}>
                  Total Earning ⓘ
                </Text>
              </View>
              <View style={{ height: 4 }} />
              <Text style={{ fontSize: 17, fontWeight: '900', color: _tealPrimary }}>
                {totalEarning > 0 ? `₹${totalEarning.toFixed(2)}` : _unknown}
              </Text>
              <View style={{ height: 6 }} />

              {/* Order value, and what has to be collected on delivery.
                  Replaces a base-fare/tip split that was invented client-side
                  as 70%/30% of the earning — the backend sends neither figure. */}
              <View
                style={{
                  alignSelf: 'stretch',
                  paddingVertical: 6,
                  paddingHorizontal: 6,
                  backgroundColor: _tealBgLight,
                  borderRadius: 8,
                  alignItems: 'center',
                }}
              >
                <Text style={{ fontSize: 11, fontWeight: '800', color: _tealPrimary }}>
                  {orderTotal > 0 ? `₹${orderTotal.toFixed(2)}` : _unknown}
                </Text>
                <Text style={{ fontSize: 8.5, fontWeight: '500', color: _subtitleColor }}>Order Value</Text>
                <View style={{ height: 4 }} />
                <Text style={{ fontSize: 11, fontWeight: '800', color: _tealPrimary }}>
                  {collectCash && orderTotal > 0 ? `₹${orderTotal.toFixed(2)}` : '₹0.00'}
                </Text>
                <Text style={{ fontSize: 8.5, fontWeight: '500', color: _subtitleColor }}>
                  {collectCash ? 'Collect Cash' : 'Prepaid'}
                </Text>
              </View>
            </View>
          </View>

          <View style={{ height: 12 }} />

          {/* ORDER ITEMS ROW */}
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              paddingHorizontal: 12,
              paddingVertical: 10,
              backgroundColor: _tealBgLight,
              borderRadius: 12,
            }}
          >
            <_Badge padding={6} bg={Colors.white} name="shopping_bag_outlined" size={16} color={_tealPrimary} />
            <View style={{ width: 10 }} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 13, fontWeight: '700', color: _darkText }}>Order Items</Text>
              <Text style={{ fontSize: 11, fontWeight: '500', color: _subtitleColor }}>
                {itemsCount > 0 ? `${itemsCount} ${itemsCount === 1 ? 'Item' : 'Items'}` : _unknown}
              </Text>
            </View>
            <Text style={{ fontSize: 12, fontWeight: '700', color: _tealPrimary }}>View Details {'>'}</Text>
          </View>

          {/* Photos of the dishes, when the push carried them. */}
          {order.items.some((i) => (i.image ?? '').length > 0) && (
            <View style={{ flexDirection: 'row', marginTop: 8 }}>
              {order.items
                .filter((i) => (i.image ?? '').length > 0)
                .slice(0, 4)
                .map((i, k) => (
                  <Image
                    key={k}
                    source={{ uri: i.image! }}
                    style={{ width: 44, height: 44, borderRadius: 8, marginRight: 8, backgroundColor: '#F1F5F9' }}
                    contentFit="cover"
                  />
                ))}
            </View>
          )}

          {/* SPECIAL INSTRUCTIONS BOX — only when the customer left any. It
              used to render "Please ring the bell. Don't call." on every order
              that carried no instructions. */}
          {notes.length > 0 && (
            <>
              <View style={{ height: 10 }} />
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'flex-start',
                  paddingHorizontal: 12,
                  paddingVertical: 10,
                  backgroundColor: _yellowBg,
                  borderRadius: 12,
                }}
              >
                <View style={{ padding: 6, backgroundColor: Colors.white, borderRadius: 999 }}>
                  <Icon name="description_outlined" size={16} color="#D97706" />
                </View>
                <View style={{ width: 10 }} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 12, fontWeight: '700', color: '#B45309' }}>Special Instructions</Text>
                  <View style={{ height: 2 }} />
                  <Text style={{ fontSize: 11, fontWeight: '400', color: '#92400E' }}>{notes}</Text>
                </View>
              </View>
            </>
          )}

          <View style={{ height: 16 }} />

          {/* BOTTOM ACTION BUTTONS ROW (Decline & Accept) */}
          <View style={{ flexDirection: 'row' }}>
            {/* Decline Button */}
            <Pressable onPress={onReject ?? undefined} disabled={onReject == null} style={{ flex: 4 }}>
              <View
                style={{
                  height: 54,
                  paddingHorizontal: 10,
                  flexDirection: 'row',
                  alignItems: 'center',
                  backgroundColor: Colors.white,
                  borderRadius: 16,
                  borderWidth: 1.5,
                  borderColor: '#F04438',
                }}
              >
                <View style={{ padding: 4, backgroundColor: '#FEE4E2', borderRadius: 999 }}>
                  <Icon name="close_rounded" size={16} color="#F04438" />
                </View>
                <View style={{ width: 6 }} />
                <View style={{ flex: 1, justifyContent: 'center' }}>
                  <Text numberOfLines={1} style={{ fontSize: 14, fontWeight: '800', color: '#F04438' }}>
                    Decline
                  </Text>
                  {/* Wrapped rather than fixed-height: the pair overflowed the
                      54px button once the text wrapped at 320px. */}
                  <Text numberOfLines={1} style={{ fontSize: 9.5, fontWeight: '500', color: _subtitleColor }}>
                    Lose this order
                  </Text>
                </View>
              </View>
            </Pressable>

            <View style={{ width: 10 }} />

            {/* Accept Order Button (Swipe / Tap) */}
            <Pressable onPress={onAccept ?? undefined} disabled={onAccept == null} style={{ flex: 6 }}>
              <View
                style={{
                  height: 54,
                  paddingHorizontal: 12,
                  flexDirection: 'row',
                  alignItems: 'center',
                  backgroundColor: _tealPrimary,
                  borderRadius: 16,
                  shadowColor: _tealPrimary,
                  shadowOpacity: 0.3,
                  shadowRadius: 4,
                  shadowOffset: { width: 0, height: 4 },
                  elevation: 4,
                }}
              >
                <View style={{ padding: 4, backgroundColor: Colors.white, borderRadius: 999 }}>
                  <Icon name="check_rounded" size={16} color={_tealPrimary} />
                </View>
                <View style={{ width: 8 }} />
                <View style={{ flex: 1, justifyContent: 'center' }}>
                  <Text numberOfLines={1} style={{ fontSize: 14, fontWeight: '800', color: Colors.white }}>
                    Accept Order
                  </Text>
                  <Text numberOfLines={1} style={{ fontSize: 9.5, fontWeight: '500', color: Colors.white70 }}>
                    Slide to accept
                  </Text>
                </View>
                <Icon name="keyboard_double_arrow_right_rounded" size={20} color={Colors.white} />
              </View>
            </Pressable>
          </View>

          <View style={{ height: 12 }} />

          {/* Footer Security Banner */}
          <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center' }}>
            <Icon name="verified_user_outlined" size={14} color={_tealPrimary} />
            <View style={{ width: 4 }} />
            {/* flexShrink: this single line is wider than a 320px screen. */}
            <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: 11, fontWeight: '500', color: _subtitleColor }}>
              Safe delivery. Happy customers. Better earnings.
            </Text>
          </View>
        </View>
      </View>
    </View>
  );
}

/** Shown for a beat after the countdown runs out. */
export function IncomingOrderExpiredCard() {
  return (
    <View
      style={{
        width: '100%',
        paddingHorizontal: 24,
        paddingVertical: 28,
        backgroundColor: Colors.white,
        borderRadius: 24,
        alignItems: 'center',
        shadowColor: Colors.black,
        shadowOpacity: 0.18,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 0 },
        elevation: 12,
      }}
    >
      <Icon name="timer_off_rounded" size={40} color="#F04438" />
      <View style={{ height: 12 }} />
      <Text style={{ fontSize: 20, fontWeight: '900', color: AppColors.lightTextPrimary }}>Order expired</Text>
      <View style={{ height: 4 }} />
      <Text style={{ textAlign: 'center', fontSize: 13, color: AppColors.lightTextSecondary }}>
        This order has been offered to another partner.
      </Text>
    </View>
  );
}
