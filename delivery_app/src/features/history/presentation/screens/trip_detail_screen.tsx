import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import * as Clipboard from 'expo-clipboard';

import { Text } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { h, r, sp, w } from '../../../../ui/screen_util';
import { router } from '../../../../ui/router';
import { showSnackBar } from '../../../../ui/overlay';
import { useProviderRef } from '../../../../core/state/riverpod';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { useAppTheme } from '../../../../presentation/branding/app_theme';
import { indianPhone } from '../../../../core/utils/indian_phone';
import { DeliveryOrder, OrderItem, formatClock } from '../../../orders/data/models/delivery_order';
import { ordersRepositoryProvider } from '../../../orders/data/orders_repository';
import { AppColors } from '../../../../core/theme/app_colors';
import { tryParseDateTime } from './history_screen';
import { rupees } from '../../../../core/utils/money';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export interface TripDetailScreenProps {
  /// The raw trip-summary map handed over from the Trip History list, used
  /// for an instant paint while the full order is fetched in the background.
  trip: Record<string, any>;
}

/**
 * A dedicated, receipt-styled detail view for a single Trip History entry
 * (Completed / Pending / Cancelled). Deliberately distinct from
 * [OrderDetailScreen], which models the *live* delivery progress of the
 * one active order — this screen has no timeline, since a historical trip
 * has nothing left to progress through.
 */
export function TripDetailScreen({ trip }: TripDetailScreenProps) {
  const ref = useProviderRef();
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const [order, setOrder] = useState<DeliveryOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const mounted = useRef(true);

  const t = trip ?? {};

  const _f = (key1: string, key2?: string, key3?: string): number => {
    const v = t[key1] ?? (key2 != null ? t[key2] : null) ?? (key3 != null ? t[key3] : null);
    return typeof v === 'number' ? v : 0;
  };

  const _s = (key1: string, key2?: string, key3?: string, key4?: string): string => {
    const v =
      t[key1] ??
      (key2 != null ? t[key2] : null) ??
      (key3 != null ? t[key3] : null) ??
      (key4 != null ? t[key4] : null);
    return v == null ? '' : String(v);
  };

  // A notification opens this with only `_id`: fall back to the fetched order.
  const status = (() => {
    const passed = _s('status');
    if (passed.length > 0 || order == null) return passed;
    const os = order.orderStatus.toLowerCase();
    if (os === 'delivered') return 'completed';
    return os.startsWith('cancelled') ? 'cancelled' : passed;
  })();
  const restaurantName = _s('restaurantName', 'restaurant');

  /// Contact details are hidden once a trip is over.
  ///
  /// A finished delivery is no reason to still hold the customer's or the
  /// restaurant's number: the rider has no call to make, and the receipt is a
  /// record that outlives the job.
  const contactsVisible = status.toLowerCase() !== 'completed' && status.toLowerCase() !== 'cancelled';

  const earning = _f('deliveryEarning', 'earningAmount', 'amount');
  const total = _f('totalAmount', 'orderTotal');
  const displayOrderId = _s('orderId') || order?.orderCode || _s('id', '_id');
  const time = _s('time');
  const date = _s('date');

  /// The Mongo `_id` (not the human-readable order code) is what
  /// `GET /orders/:id` expects — prefer it over `orderId` for the fetch.
  const fetchId = _s('_id', 'id', 'orderId');

  const formattedDateTime = (() => {
    const rawDate = _s('date', 'deliveredAt', 'completedAt', 'createdAt');
    let dt: Date | null = null;
    if (rawDate.length > 0) dt = tryParseDateTime(rawDate);
    if (dt == null && order?.deliveredAt != null) dt = order.deliveredAt;
    if (dt == null && order?.placedAt != null) dt = order.placedAt;

    if (dt != null) {
      const hour = dt.getHours();
      const hour12 = hour % 12 === 0 ? 12 : hour % 12;
      const minute = String(dt.getMinutes()).padStart(2, '0');
      const period = hour < 12 ? 'AM' : 'PM';
      return `${dt.getDate()} ${MONTHS[dt.getMonth()]} ${dt.getFullYear()} • ${hour12}:${minute} ${period}`;
    }

    if (date.length > 0 && time.length > 0) {
      if (date.includes('T')) {
        const parsed = tryParseDateTime(date);
        if (parsed != null) {
          return `${parsed.getDate()} ${MONTHS[parsed.getMonth()]} ${parsed.getFullYear()} • ${time}`;
        }
      }
      return `${date} • ${time}`;
    }
    return date.length > 0 ? date : time;
  })();

  useEffect(() => {
    mounted.current = true;
    (async () => {
      if (fetchId.length === 0) {
        setLoading(false);
        return;
      }
      const result = await ref.read(ordersRepositoryProvider).getOrderDetails(fetchId);
      if (!mounted.current) return;
      result.when({
        success: (o: DeliveryOrder) => {
          setOrder(o);
          setLoading(false);
        },
        // Historical trip couldn't be re-fetched (e.g. endpoint scoped to
        // active orders only) — fall back to whatever the summary map has.
        failure: () => setLoading(false),
      });
    })();
    return () => {
      mounted.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const dial = async (phone: string) => {
    if (phone.length === 0) return;
    const uri = `tel:${indianPhone(phone)}`;
    if (await Linking.canOpenURL(uri)) await Linking.openURL(uri);
  };

  const copyToClipboard = (text: string, label: string) => {
    if (text.length === 0) return;
    Clipboard.setStringAsync(text);
    showSnackBar({
      content: (
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Icon name="check_circle_rounded" color={Colors.white} size={18} />
          <View style={{ width: 8 }} />
          <Text style={{ color: Colors.white }}>{`${label} copied to clipboard`}</Text>
        </View>
      ),
      floating: true,
      durationMs: 2000,
      borderRadius: r(10),
    });
  };

  const st: StatusTheme = (() => {
    switch (status.toLowerCase()) {
      case 'completed':
        return { color: AppColors.online, darkColor: '#0E8A40', icon: 'check_circle_rounded', label: 'Delivered' };
      case 'cancelled':
        return { color: '#E5484D', darkColor: '#AD1F24', icon: 'cancel_rounded', label: 'Cancelled' };
      default:
        return { color: AppColors.warning, darkColor: AppColors.pendingText, icon: 'schedule_rounded', label: 'Pending' };
    }
  })();

  // AppColors.of(context): the light/dark palette.
  const isDark = theme.isDark;
  const palette = {
    background: isDark ? AppColors.darkBackground : AppColors.lightBackground,
    surface: isDark ? AppColors.darkSurface : AppColors.lightSurface,
    surfaceVariant: isDark ? AppColors.darkSurfaceVariant : AppColors.lightSurfaceVariant,
    textPrimary: isDark ? AppColors.darkTextPrimary : AppColors.lightTextPrimary,
    textSecondary: isDark ? AppColors.darkTextSecondary : AppColors.lightTextSecondary,
    border: isDark ? AppColors.darkBorder : AppColors.lightBorder,
  };
  const textColor = palette.textPrimary;
  const subTextColor = palette.textSecondary;
  const scaffoldColor = palette.background;

  const storePhone = order?.store.phone;
  const customerRating = order?.customerRating;

  return (
    // SafeArea so the receipt cannot scroll up behind the clock and battery:
    // the list had no top inset, so content passed under the status bar.
    // The header's own manual status-bar padding drops accordingly.
    <View style={{ flex: 1, backgroundColor: scaffoldColor, paddingTop: insets.top }}>
      <ScrollView>
        <LinearGradient
          colors={[st.color, st.darkColor]}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={{ paddingTop: h(6), paddingBottom: h(54), alignItems: 'center' }}
        >
          <View style={{ alignSelf: 'stretch', paddingHorizontal: w(12), flexDirection: 'row', alignItems: 'center' }}>
            <Pressable
              onPress={() => router.pop()}
              style={{
                width: 40,
                height: 40,
                borderRadius: 20,
                overflow: 'hidden',
                backgroundColor: withAlpha(Colors.white, 0.2),
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon name="arrow_back" color={Colors.white} size={20} />
            </Pressable>
            <View style={{ width: w(12) }} />
            <Text style={{ color: Colors.white, fontWeight: '800', fontSize: sp(14), letterSpacing: 1.2 }}>TRIP RECEIPT</Text>
          </View>
          <View style={{ height: h(16) }} />
          <View
            style={{
              width: w(72),
              height: w(72),
              padding: r(4),
              borderRadius: w(36),
              backgroundColor: withAlpha(Colors.white, 0.25),
            }}
          >
            <View style={{ flex: 1, borderRadius: w(36), backgroundColor: Colors.white, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={st.icon} color={st.color} size={sp(40)} />
            </View>
          </View>
          <View style={{ height: h(12) }} />
          <Text style={{ color: Colors.white, fontWeight: '900', fontSize: sp(22), letterSpacing: 0.3 }}>{st.label}</Text>
          <View style={{ height: h(4) }} />
          {formattedDateTime.length > 0 && (
            <Text style={{ color: withAlpha(Colors.white, 0.9), fontSize: sp(12), fontWeight: '500' }}>{formattedDateTime}</Text>
          )}
          <View style={{ height: h(12) }} />
          {displayOrderId.length > 0 && (
            <Pressable onPress={() => copyToClipboard(displayOrderId, 'Order ID')} style={{ borderRadius: r(20) }}>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingHorizontal: w(14),
                  paddingVertical: h(6),
                  backgroundColor: withAlpha(Colors.white, 0.2),
                  borderRadius: r(20),
                  borderWidth: 1,
                  borderColor: withAlpha(Colors.white, 0.3),
                }}
              >
                <Text style={{ color: Colors.white, fontWeight: '700', fontSize: sp(12), letterSpacing: 0.5 }}>
                  {`#${displayOrderId}`}
                </Text>
                <View style={{ width: w(6) }} />
                <Icon name="copy_rounded" color={withAlpha(Colors.white, 0.9)} size={sp(13)} />
              </View>
            </Pressable>
          )}
        </LinearGradient>

        <View style={{ transform: [{ translateY: -h(28) }], paddingHorizontal: w(16) }}>
          <ReceiptTicket
            scaffoldColor={scaffoldColor}
            surfaceColor={palette.surface}
            textColor={textColor}
            subTextColor={subTextColor}
            accentColor={st.color}
            restaurantName={order != null && order.store.name.length > 0 ? order.store.name : restaurantName}
            restaurantAddress={order?.store.address ?? ''}
            storePhone={contactsVisible ? storePhone ?? null : null}
            onCallStore={contactsVisible && storePhone != null && storePhone.length > 0 ? () => dial(storePhone) : null}
            items={order?.items ?? []}
            total={order?.total ?? total}
            earning={order?.riderEarning ?? earning}
            isCashOnDelivery={order?.isCashOnDelivery ?? false}
            isPaid={order?.isPaid ?? true}
            paymentLabel={
              order != null
                ? order.isCashOnDelivery
                  ? order.isPaid
                    ? 'Cash Collected'
                    : 'Cash Pending'
                  : order.isPaid
                    ? 'Paid Online'
                    : 'Payment Pending'
                : null
            }
          />
          {/* The customer's score for this delivery, once given. The rider's
              lifetime average lives on the profile; this is the only place a
              single trip's rating is visible. */}
          {order != null && customerRating != null && (
            <>
              <View style={{ height: h(16) }} />
              <View style={[cardStyle(palette.surface)]}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Icon name="star_rounded" size={sp(18)} color={AppColors.rating} />
                  <View style={{ width: w(8) }} />
                  <Text style={{ fontWeight: '800', fontSize: sp(14), color: textColor }}>Customer rating</Text>
                </View>
                <View style={{ height: h(12) }} />
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  {Array.from({ length: 5 }, (_, i) => {
                    const filled = i < Math.round(customerRating);
                    return (
                      <Icon
                        key={i}
                        name={filled ? 'star_rounded' : 'star_outline_rounded'}
                        size={sp(20)}
                        color={filled ? AppColors.rating : subTextColor}
                      />
                    );
                  })}
                  <View style={{ width: w(8) }} />
                  <Text style={{ fontSize: sp(14), fontWeight: '900', color: textColor }}>{customerRating.toFixed(1)}</Text>
                </View>
                {order.customerRatingComment.length > 0 && (
                  <>
                    <View style={{ height: h(8) }} />
                    <Text
                      style={{
                        fontSize: sp(12.5),
                        fontStyle: 'italic',
                        color: subTextColor,
                        lineHeight: sp(12.5) * 1.35,
                      }}
                    >
                      {`"${order.customerRatingComment}"`}
                    </Text>
                  </>
                )}
              </View>
            </>
          )}

          {loading && (
            <>
              <View style={{ height: h(16) }} />
              <LoadingMoreCard surface={theme.colorScheme.surface} primaryColor={theme.primaryColor} subTextColor={subTextColor} />
            </>
          )}
          {order != null && (order.customerName.length > 0 || order.deliveryAddress.fullAddress.length > 0) && (
            <>
              <View style={{ height: h(16) }} />
              <CustomerDetailsCard
                order={order}
                showPhone={contactsVisible}
                textColor={textColor}
                subTextColor={subTextColor}
                surfaceColor={palette.surface}
                surfaceVariant={palette.surfaceVariant}
                borderColor={palette.border}
                primaryColor={theme.primaryColor}
                onCall={() => dial(order.customerPhone)}
                onCopyAddress={() => copyToClipboard(order.deliveryAddress.fullAddress, 'Address')}
              />
            </>
          )}
          {order != null &&
            (order.tripDistanceKm != null ||
              order.tripDurationMins != null ||
              order.pickupDistanceKm != null ||
              order.promisedDeliveryAt != null) && (
              <>
                <View style={{ height: h(16) }} />
                <TripStatsCard
                  order={order}
                  textColor={textColor}
                  subTextColor={subTextColor}
                  surfaceColor={palette.surface}
                  surfaceVariant={palette.surfaceVariant}
                  borderColor={palette.border}
                  accentColor={st.color}
                />
              </>
            )}
          <View style={{ height: h(32) }} />
        </View>
      </ScrollView>
    </View>
  );
}

interface StatusTheme {
  color: string;
  darkColor: string;
  icon: string;
  label: string;
}

function cardStyle(surface: string) {
  return {
    alignSelf: 'stretch' as const,
    padding: r(18),
    backgroundColor: surface,
    borderRadius: r(20),
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 7,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  };
}

/** The receipt-look card: a rounded ticket with punch-hole notches cut into
 * its sides at the divider between the item list and the price summary. */
function ReceiptTicket(p: {
  scaffoldColor: string;
  surfaceColor: string;
  textColor: string;
  subTextColor: string;
  accentColor: string;
  restaurantName: string;
  restaurantAddress: string;
  storePhone: string | null;
  onCallStore: (() => void) | null;
  items: OrderItem[];
  total: number;
  earning: number;
  isCashOnDelivery: boolean;
  isPaid: boolean;
  paymentLabel: string | null;
}) {
  const { textColor, subTextColor, accentColor, isPaid } = p;
  const payColor = isPaid ? '#1E8E3E' : '#E65100';
  return (
    <View
      style={{
        backgroundColor: p.surfaceColor,
        borderRadius: r(24),
        shadowColor: '#000',
        shadowOpacity: 0.06,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 8 },
        elevation: 4,
        // Extra room on top: this card is pulled up over the header, so the
        // restaurant name needs more clearance there than on the other three
        // sides or it reads as stuck to the header.
        paddingLeft: w(20),
        paddingRight: w(20),
        paddingTop: h(32),
        paddingBottom: h(20),
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View
          style={{
            width: w(44),
            height: w(44),
            backgroundColor: withAlpha(accentColor, 0.12),
            borderRadius: r(14),
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="storefront_rounded" color={accentColor} size={sp(22)} />
        </View>
        <View style={{ width: w(12) }} />
        <View style={{ flex: 1 }}>
          <Text numberOfLines={2} style={{ fontWeight: '800', fontSize: sp(15), color: textColor }}>
            {p.restaurantName}
          </Text>
          {p.restaurantAddress.length > 0 && (
            <>
              <View style={{ height: h(2) }} />
              <Text numberOfLines={1} style={{ fontSize: sp(11), color: subTextColor }}>
                {p.restaurantAddress}
              </Text>
            </>
          )}
        </View>
        {p.onCallStore != null && (
          <Pressable
            onPress={p.onCallStore}
            style={{
              width: 38,
              height: 38,
              borderRadius: 19,
              overflow: 'hidden',
              backgroundColor: withAlpha(accentColor, 0.1),
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="call_rounded" color={accentColor} size={sp(18)} />
          </Pressable>
        )}
      </View>
      <View style={{ height: h(16) }} />
      <Notched scaffoldColor={p.scaffoldColor} />
      <View style={{ height: h(16) }} />
      {p.items.length > 0 ? (
        p.items.map((item, i) => (
          <View key={i} style={{ paddingVertical: h(6), flexDirection: 'row', alignItems: 'center' }}>
            <VegNonVegBadge isVeg={item.isVeg} />
            <View style={{ width: w(10) }} />
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={{ fontSize: sp(13), fontWeight: '600', color: textColor }}>
                {`${item.quantity} × ${item.name}`}
              </Text>
            </View>
            <Text style={{ fontSize: sp(13), fontWeight: '700', color: textColor }}>
              {`${rupees((item.price * item.quantity))}`}
            </Text>
          </View>
        ))
      ) : (
        <View style={{ paddingVertical: h(6) }}>
          <Text style={{ fontSize: sp(12), color: subTextColor, fontStyle: 'italic' }}>Itemized bill unavailable for this trip</Text>
        </View>
      )}
      <View style={{ height: h(14) }} />
      <DashedLine color={withAlpha(subTextColor, 0.3)} />
      <View style={{ height: h(14) }} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={{ fontSize: sp(13), color: subTextColor, fontWeight: '600' }}>Order Total</Text>
        <Text style={{ fontSize: sp(16), fontWeight: '900', color: textColor }}>{`${rupees(p.total)}`}</Text>
      </View>
      {p.paymentLabel != null && (
        <>
          <View style={{ height: h(8) }} />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={{ fontSize: sp(12), color: subTextColor }}>Payment Status</Text>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                paddingHorizontal: w(10),
                paddingVertical: h(4),
                backgroundColor: isPaid ? '#E6F4EA' : '#FFF3E0',
                borderRadius: r(12),
                borderWidth: 1,
                borderColor: isPaid ? withAlpha('#34A853', 0.3) : withAlpha('#FF9800', 0.3),
              }}
            >
              <Icon name={p.isCashOnDelivery ? 'payments_outlined' : 'credit_card_rounded'} size={sp(12)} color={payColor} />
              <View style={{ width: w(4) }} />
              <Text style={{ fontSize: sp(11), fontWeight: '700', color: payColor }}>{p.paymentLabel}</Text>
            </View>
          </View>
        </>
      )}
      <View style={{ height: h(18) }} />
      <LinearGradient
        colors={[withAlpha(accentColor, 0.15), withAlpha(accentColor, 0.05)]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{
          alignSelf: 'stretch',
          flexDirection: 'row',
          alignItems: 'center',
          paddingVertical: h(14),
          paddingHorizontal: w(16),
          borderRadius: r(16),
          borderWidth: 1.2,
          borderColor: withAlpha(accentColor, 0.25),
        }}
      >
        <View style={{ padding: r(9), borderRadius: 999, backgroundColor: withAlpha(accentColor, 0.2) }}>
          <Icon name="account_balance_wallet_rounded" color={accentColor} size={sp(20)} />
        </View>
        <View style={{ width: w(12) }} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: sp(10), fontWeight: '800', color: accentColor, letterSpacing: 1.1 }}>YOUR EARNING</Text>
        </View>
        <Text style={{ fontSize: sp(22), fontWeight: '900', color: accentColor, letterSpacing: 0.5 }}>
          {/* No "+" on a zero payout — a cancelled trip earned nothing, and
              "+₹0" reads like a credit that never happened. */}
          {p.earning > 0 ? `+${rupees(p.earning)}` : `${rupees(p.earning)}`}
        </Text>
      </LinearGradient>
    </View>
  );
}

function VegNonVegBadge({ isVeg }: { isVeg: boolean }) {
  const color = isVeg ? '#2EA154' : '#E53935';
  return (
    <View
      style={{
        width: w(14),
        height: w(14),
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1.5,
        borderColor: color,
        borderRadius: r(3),
      }}
    >
      <View style={{ width: w(6), height: w(6), backgroundColor: color, borderRadius: isVeg ? w(3) : r(1) }} />
    </View>
  );
}

function Notched({ scaffoldColor }: { scaffoldColor: string }) {
  const size = r(18);
  const top = (h(16) - size) / 2;
  return (
    <View style={{ height: h(16), justifyContent: 'center' }}>
      <DashedLine color={withAlpha(Colors.grey, 0.3)} />
      <View style={{ position: 'absolute', left: -w(28), top, width: size, height: size, borderRadius: size / 2, backgroundColor: scaffoldColor }} />
      <View style={{ position: 'absolute', right: -w(28), top, width: size, height: size, borderRadius: size / 2, backgroundColor: scaffoldColor }} />
    </View>
  );
}

function DashedLine({ color }: { color: string }) {
  const dashWidth = 6;
  const dashGap = 4;
  const [maxWidth, setMaxWidth] = useState(0);
  const count = Math.floor(maxWidth / (dashWidth + dashGap));
  return (
    <View style={{ flexDirection: 'row', alignSelf: 'stretch' }} onLayout={(e) => setMaxWidth(e.nativeEvent.layout.width)}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={{ paddingHorizontal: dashGap / 2 }}>
          <View style={{ width: dashWidth, height: 1.5, backgroundColor: color }} />
        </View>
      ))}
    </View>
  );
}

function IconBox({ icon, bg, iconColor }: { icon: string; bg: string; iconColor: string }) {
  return (
    <View style={{ width: w(34), height: w(34), backgroundColor: bg, borderRadius: r(10), alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={icon} size={sp(16)} color={iconColor} />
    </View>
  );
}

function CustomerDetailsCard({
  order,
  textColor,
  subTextColor,
  surfaceColor,
  surfaceVariant,
  primaryColor,
  onCall,
  onCopyAddress,
  showPhone = true,
}: {
  order: DeliveryOrder;
  textColor: string;
  subTextColor: string;
  surfaceColor: string;
  surfaceVariant: string;
  borderColor: string;
  primaryColor: string;
  onCall: () => void;
  onCopyAddress: () => void;
  /// False once the trip is finished — see `contactsVisible`.
  showPhone?: boolean;
}) {
  const instructions = order.deliveryInstructions;
  return (
    <View style={cardStyle(surfaceColor)}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ padding: r(6), backgroundColor: withAlpha(primaryColor, 0.12), borderRadius: r(8) }}>
          <Icon name="person_pin_circle_rounded" size={sp(18)} color={primaryColor} />
        </View>
        <View style={{ width: w(10) }} />
        <Text style={{ fontWeight: '800', fontSize: sp(14), color: textColor }}>Customer Details</Text>
      </View>
      <View style={{ height: h(14) }} />
      {order.customerName.length > 0 && (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <IconBox icon="person_outline_rounded" bg={surfaceVariant} iconColor={subTextColor} />
            <View style={{ width: w(12) }} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: sp(10), color: subTextColor }}>Customer Name</Text>
              <View style={{ height: h(1) }} />
              <Text style={{ fontSize: sp(13), fontWeight: '700', color: textColor }}>{order.customerName}</Text>
            </View>
          </View>
          <View style={{ height: h(12) }} />
        </>
      )}
      {order.deliveryAddress.fullAddress.length > 0 && (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
            <IconBox icon="location_on_outlined" bg={surfaceVariant} iconColor={subTextColor} />
            <View style={{ width: w(12) }} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: sp(10), color: subTextColor }}>Delivery Address</Text>
              <View style={{ height: h(1) }} />
              <Text style={{ fontSize: sp(12), fontWeight: '500', color: textColor, lineHeight: sp(12) * 1.3 }}>
                {order.deliveryAddress.fullAddress}
              </Text>
            </View>
            <Pressable onPress={onCopyAddress} style={{ minWidth: 32, minHeight: 32, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="copy_rounded" size={sp(16)} color={subTextColor} />
            </Pressable>
          </View>
          <View style={{ height: h(12) }} />
        </>
      )}
      {showPhone && order.customerPhone.length > 0 && (
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <IconBox icon="phone_outlined" bg={withAlpha(primaryColor, 0.12)} iconColor={primaryColor} />
          <View style={{ width: w(12) }} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: sp(10), color: subTextColor }}>Phone Number</Text>
            <View style={{ height: h(1) }} />
            <Text style={{ fontSize: sp(13), fontWeight: '700', color: textColor }}>{order.customerPhone}</Text>
          </View>
          <Pressable onPress={onCall} style={{ borderRadius: r(16) }}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                paddingHorizontal: w(12),
                paddingVertical: h(6),
                backgroundColor: primaryColor,
                borderRadius: r(16),
              }}
            >
              <Icon name="call" color={Colors.white} size={sp(13)} />
              <View style={{ width: w(4) }} />
              <Text style={{ color: Colors.white, fontWeight: '700', fontSize: sp(11) }}>Call</Text>
            </View>
          </Pressable>
        </View>
      )}
      {instructions != null && instructions.length > 0 && (
        <>
          <View style={{ height: h(14) }} />
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'flex-start',
              padding: r(12),
              backgroundColor: '#FFF8E7',
              borderRadius: r(12),
              borderWidth: 1,
              borderColor: '#FFD580',
            }}
          >
            <Icon name="rate_review_outlined" size={sp(16)} color="#D97706" />
            <View style={{ width: w(8) }} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: sp(11), fontWeight: '700', color: '#D97706' }}>Delivery Note</Text>
              <View style={{ height: h(2) }} />
              <Text style={{ fontSize: sp(12), color: Colors.black87 }}>{instructions}</Text>
            </View>
          </View>
        </>
      )}
    </View>
  );
}

function TripStatsCard({
  order,
  textColor,
  subTextColor,
  surfaceColor,
  surfaceVariant,
  accentColor,
}: {
  order: DeliveryOrder;
  textColor: string;
  subTextColor: string;
  surfaceColor: string;
  surfaceVariant: string;
  borderColor: string;
  accentColor: string;
}) {
  const pickup = order.pickupDistanceKm;
  const tripKm = order.tripDistanceKm;
  const mins = order.tripDurationMins;
  // The ETA the customer was promised, and whether the drop beat it.
  const promised = order.promisedDeliveryAt;
  const etaLabel =
    promised != null && order.deliveredAt != null
      ? order.deliveredAt.getTime() <= promised.getTime() + 60000
        ? 'ETA · On time'
        : `ETA · ${Math.ceil((order.deliveredAt.getTime() - promised.getTime()) / 60000)} min late`
      : 'ETA';
  const tile = (icon: string, value: string, label: string) => (
    <View style={{ flex: 1 }}>
      <View
        style={{
          paddingVertical: h(12),
          paddingHorizontal: w(8),
          backgroundColor: surfaceVariant,
          borderRadius: r(14),
          alignItems: 'center',
        }}
      >
        <Icon name={icon} size={sp(18)} color={accentColor} />
        <View style={{ height: h(6) }} />
        <Text numberOfLines={1} style={{ fontSize: sp(13), fontWeight: '800', color: textColor }}>
          {value}
        </Text>
        <View style={{ height: h(2) }} />
        <Text style={{ fontSize: sp(10), color: subTextColor, fontWeight: '500' }}>{label}</Text>
      </View>
    </View>
  );
  return (
    <View style={cardStyle(surfaceColor)}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ padding: r(6), backgroundColor: withAlpha(accentColor, 0.12), borderRadius: r(8) }}>
          <Icon name="route_rounded" size={sp(18)} color={accentColor} />
        </View>
        <View style={{ width: w(10) }} />
        <Text style={{ fontWeight: '800', fontSize: sp(14), color: textColor }}>Trip Statistics</Text>
      </View>
      <View style={{ height: h(14) }} />
      <View style={{ flexDirection: 'row' }}>
        {pickup != null && pickup > 0 && tile('near_me_rounded', `${pickup.toFixed(1)} km`, 'Pickup')}
        {pickup != null && pickup > 0 && <View style={{ width: w(10) }} />}
        {tripKm != null && tripKm > 0 && tile('navigation_rounded', `${tripKm.toFixed(1)} km`, 'Delivery')}
        {tripKm != null && tripKm > 0 && <View style={{ width: w(10) }} />}
        {mins != null && mins > 0 && tile('timer_outlined', `${mins.toFixed(0)} min`, 'Duration')}
        {mins != null && mins > 0 && promised != null && <View style={{ width: w(10) }} />}
        {promised != null && tile('schedule_rounded', formatClock(promised), etaLabel)}
      </View>
    </View>
  );
}

function LoadingMoreCard({ surface, primaryColor, subTextColor }: { surface: string; primaryColor: string; subTextColor: string }) {
  return (
    <View
      style={{
        alignSelf: 'stretch',
        flexDirection: 'row',
        justifyContent: 'center',
        alignItems: 'center',
        paddingVertical: h(16),
        backgroundColor: surface,
        borderRadius: r(20),
      }}
    >
      <View style={{ width: w(16), height: w(16), alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator size="small" color={primaryColor} />
      </View>
      <View style={{ width: w(10) }} />
      <Text style={{ fontSize: sp(12), color: subTextColor }}>Loading full trip details…</Text>
    </View>
  );
}
