import React from 'react';
import { View } from 'react-native';
import type { OrderModel } from '../../../data/models/order_model';
import { Icon } from '../../../ui/Icon';
import { Text } from '../../../ui/Text';
import { AppColors, Colors, parseColor, toCss, usePalette, withAlpha } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import { rupees } from '../../../core/utils/money';

type StatusTheme = [iconColor: string, icon: string, title: string, bgColor: string];

function getStatusTheme(order: OrderModel, status: string): StatusTheme {
  switch (status) {
    case 'created':
    case 'pending':
      return [Colors.orange, 'access_time_filled_rounded', 'Order Placed', withAlpha(Colors.orange, 0.1)];
    case 'confirmed':
    case 'accepted':
      return [Colors.blue, 'thumb_up_rounded', 'Order Accepted', withAlpha(Colors.blue, 0.1)];
    case 'preparing':
      return [Colors.deepOrange, 'restaurant_menu_rounded', 'Preparing', withAlpha(Colors.deepOrange, 0.1)];
    case 'ready_for_pickup':
    case 'ready':
      return [Colors.amber, 'room_service_rounded', 'Ready for Pickup', withAlpha(Colors.amber, 0.1)];
    case 'reached_pickup':
      return [Colors.indigo, 'storefront_rounded', 'Rider at Restaurant', withAlpha(Colors.indigo, 0.1)];
    case 'picked_up':
    case 'out_for_delivery':
    case 'en_route_to_delivery':
    case 'reached_drop':
    case 'at_drop':
    case 'arriving_soon':
      return [AppColors.primary, 'delivery_dining_rounded', 'On The Way', AppColors.primaryAlpha(0.1)];
    case 'delivered':
    case 'completed':
      return [Colors.green, 'check_circle_rounded', 'Delivered', withAlpha(Colors.green, 0.1)];
    case 'cancelled':
    case 'cancelled_by_user':
    case 'cancelled_by_restaurant':
    case 'cancelled_by_admin':
    case 'rejected':
    case 'failed':
    case 'expired':
      return [Colors.red, 'cancel_rounded', 'Cancelled', withAlpha(Colors.red, 0.1)];
    default:
      return [Colors.grey, 'info_rounded', order.statusLabel, withAlpha(Colors.grey, 0.1)];
  }
}

function getSubTitle(order: OrderModel, status: string): string {
  if (order.isDelivered) return 'Your order was delivered successfully.';
  if (order.isCancelled) {
    const who = order.orderStatus === 'cancelled_by_restaurant' || order.cancelledBy === 'restaurant'
      ? 'Cancelled by restaurant'
      : order.orderStatus === 'cancelled_by_user' || order.cancelledBy === 'customer'
        ? 'Cancelled by you'
        : 'Your order has been cancelled';
    return `${who}${order.cancellationReason.length > 0 ? `: ${order.cancellationReason}` : '.'}`;
  }
  if (order.refundStatus === 'refunded') return 'Refund has been processed.';
  if (order.refundStatus === 'initiated') return 'Refund has been initiated.';

  if (order.isAwaitingAcceptance) return 'Waiting for restaurant to confirm.';
  if (status === 'preparing') return 'The restaurant is preparing your food.';
  if (order.isOutForDelivery) return 'Rider is on the way to your location.';

  return 'We are processing your order.';
}

export function OrderStatusCard({ order }: { order: OrderModel }) {
  const theme = useAppTheme();
  const palette = usePalette();
  const isDark = theme.isDark;
  const [iconColor, icon, title, bgColor] = getStatusTheme(order, order.orderStatus);
  const eta = order.isActive ? order.etaLabel : null;
  const subtitle = getSubTitle(order, order.orderStatus);
  const solidIcon = toCss({ ...parseColor(iconColor), a: 1 });

  return (
    <View
      style={{
        marginBottom: 24,
        padding: 20,
        backgroundColor: bgColor,
        borderRadius: 24,
        borderWidth: 1,
        borderColor: withAlpha(iconColor, 0.2),
        flexDirection: 'row',
        alignItems: 'center',
      }}
    >
      <View
        style={[
          {
            width: 56,
            height: 56,
            borderRadius: 28,
            backgroundColor: isDark ? AppColors.cardDark : palette.bg(Colors.white),
            alignItems: 'center',
            justifyContent: 'center',
          },
          !isDark && {
            shadowColor: solidIcon,
            shadowOpacity: 0.2,
            shadowRadius: 6,
            shadowOffset: { width: 0, height: 4 },
            elevation: 6,
          },
        ]}
      >
        <Icon name={icon} color={iconColor} size={28} />
      </View>
      <View style={{ width: 16 }} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 18, fontWeight: '800', color: iconColor }}>{title}</Text>
        <View style={{ height: 4 }} />
        <Text
          style={{
            fontSize: 13,
            color: isDark ? Colors.white70 : withAlpha(palette.fg(AppColors.textPrimaryLight), 0.8),
            lineHeight: 13 * 1.3,
          }}
        >
          {subtitle}
        </Text>
        {eta != null && eta !== 'Calculating...' && (
          <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8 }}>
            <Icon name="schedule_rounded" color={iconColor} size={15} />
            <Text style={{ marginLeft: 5, fontSize: 13, fontWeight: '800', color: iconColor }}>{eta}</Text>
          </View>
        )}
      </View>
    </View>
  );
}

const DONE = ['processed', 'refunded', 'completed', 'success'];
const legState = (status: string) => {
  const st = status.toLowerCase();
  if (DONE.includes(st)) return { label: 'Refunded', color: Colors.green };
  if (st === 'failed') return { label: 'Failed — support will retry', color: Colors.red };
  return { label: 'In progress', color: Colors.orange };
};

/**
 * A cancelled order's money (QA 169): how much came back, where to (wallet /
 * original method) and its state, from `payment.refund` and its legs. Unpaid
 * cash orders say no money was taken instead.
 */
export function RefundSummaryCard({ order }: { order: OrderModel }) {
  const palette = usePalette();
  const theme = useAppTheme();
  const ink = theme.isDark ? Colors.white : palette.fg(AppColors.textPrimaryLight);
  const muted = theme.isDark ? Colors.white70 : palette.fg('#64748B');
  const method = order.paymentMethod.toLowerCase();
  const paid = ['paid', 'success', 'refunded', 'authorized'].includes(order.paymentStatus.toLowerCase());

  let body: React.ReactNode;
  if (order.hasRefund) {
    const legs = order.refundLegs.filter((l) => l.amount > 0);
    const rows = legs.length > 0 ? legs : [{ refundTo: '', amount: order.refundAmount, status: order.refundStatus }];
    body = rows.map((l, i) => {
      const st = legState(l.status);
      const to =
        l.refundTo === 'wallet'
          ? 'To your Quick Spicy wallet'
          : l.refundTo.length > 0
            ? 'To your original payment method · 5-7 working days'
            : 'Refund';
      return (
        <View key={i} style={{ flexDirection: 'row', alignItems: 'center', marginTop: 10 }}>
          <Icon
            name={l.refundTo === 'wallet' ? 'account_balance_wallet_rounded' : 'credit_card_rounded'}
            size={18}
            color={AppColors.primary}
          />
          <View style={{ flex: 1, marginLeft: 10 }}>
            <Text style={{ fontSize: 13, fontWeight: '600', color: ink }}>{to}</Text>
            <Text style={{ fontSize: 12, fontWeight: '600', color: st.color, marginTop: 1 }}>{st.label}</Text>
          </View>
          <Text style={{ fontSize: 15, fontWeight: '800', color: ink }}>{rupees(l.amount)}</Text>
        </View>
      );
    });
  } else if (!paid && (method === 'cash' || method === 'cod' || method.length === 0)) {
    body = <Text style={{ marginTop: 6, fontSize: 13, color: muted }}>No money was taken for this cash-on-delivery order.</Text>;
  } else if (paid) {
    body = (
      <Text style={{ marginTop: 6, fontSize: 13, color: muted }}>
        {order.refundStatus === 'failed'
          ? 'Your refund could not be processed yet. Our support team will retry it.'
          : 'Your refund is being processed. The amount will show here once it is issued.'}
      </Text>
    );
  } else {
    return null;
  }

  return (
    <View
      style={{
        marginBottom: 24,
        padding: 16,
        borderRadius: 20,
        backgroundColor: theme.isDark ? AppColors.cardDark : palette.bg(Colors.white),
        borderWidth: 1,
        borderColor: palette.line('#E2E8F0'),
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Icon name="currency_rupee_rounded" size={18} color={ink} />
        <Text style={{ flex: 1, marginLeft: 6, fontSize: 15, fontWeight: '800', color: ink }}>Refund details</Text>
        {order.hasRefund && (
          <Text style={{ fontSize: 15, fontWeight: '800', color: Colors.green }}>
            {rupees(order.refundAmount > 0 ? order.refundAmount : order.refundLegs.reduce((t, l) => t + l.amount, 0))}
          </Text>
        )}
      </View>
      {body}
    </View>
  );
}
