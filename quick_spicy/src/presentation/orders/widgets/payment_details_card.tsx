import React from 'react';
import { View } from 'react-native';
import type { OrderModel } from '../../../data/models/order_model';
import { Icon } from '../../../ui/Icon';
import { Text } from '../../../ui/Text';
import { AppColors, Colors, usePalette } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** intl `DateFormat('dd MMM yyyy, hh:mm a')` in local time. */
function formatPaymentTime(d: Date): string {
  const dd = String(d.getDate()).padStart(2, '0');
  const h12 = d.getHours() % 12 === 0 ? 12 : d.getHours() % 12;
  const hh = String(h12).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${dd} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${hh}:${mm} ${d.getHours() >= 12 ? 'PM' : 'AM'}`;
}

export function PaymentDetailsCard({ order }: { order: OrderModel }) {
  const theme = useAppTheme();
  const palette = usePalette();
  const isDark = theme.isDark;
  const textColor = isDark ? Colors.white : AppColors.textPrimaryLight;
  const secondaryColor = isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight;

  const isRefunded = order.refundStatus === 'refunded' || order.refundAmount > 0;
  const paid = order.paymentStatus.toLowerCase() === 'paid' || order.paymentStatus.toLowerCase() === 'success';

  return (
    <View
      style={[
        {
          marginBottom: 24,
          padding: 20,
          backgroundColor: isDark ? AppColors.cardDark : palette.bg(Colors.white),
          borderRadius: 24,
        },
        !isDark && {
          shadowColor: '#000000',
          shadowOpacity: 0.078,
          shadowRadius: 8,
          shadowOffset: { width: 0, height: 6 },
          elevation: 8,
        },
      ]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Icon name="payment_rounded" color={textColor} size={20} />
        <View style={{ width: 8 }} />
        <Text style={{ fontSize: 16, fontWeight: '700', color: textColor }}>Payment Details</Text>
      </View>
      <View style={{ height: 16 }} />

      {order.paymentMethod.length > 0 && (
        <Row label="Method" value={order.paymentMethod.toUpperCase()} valColor={textColor} labelColor={secondaryColor} />
      )}

      {order.paymentStatus.length > 0 && (
        <Row
          label="Status"
          value={order.paymentStatus.toUpperCase()}
          valColor={paid ? Colors.green : Colors.orange}
          labelColor={secondaryColor}
          isBold
        />
      )}

      {order.transactionId.length > 0 && (
        <Row label="Transaction ID" value={order.transactionId} valColor={textColor} labelColor={secondaryColor} />
      )}

      {order.paymentTime != null && (
        <Row
          label="Time"
          value={formatPaymentTime(order.paymentTime)}
          valColor={textColor}
          labelColor={secondaryColor}
        />
      )}

      {isRefunded && (
        <>
          <View style={{ paddingVertical: 12 }}>
            <View style={{ height: 1, backgroundColor: theme.dividerColor }} />
          </View>
          {order.refundAmount > 0 && (
            <Row
              label="Refund Amount"
              value={`${order.currency} ${order.refundAmount.toFixed(2)}`}
              valColor={Colors.green}
              labelColor={secondaryColor}
              isBold
            />
          )}
          <Row
            label="Refund Status"
            value={order.refundStatus.toUpperCase()}
            valColor={Colors.green}
            labelColor={secondaryColor}
          />
        </>
      )}
    </View>
  );
}

function Row({
  label,
  value,
  valColor,
  labelColor,
  isBold = false,
}: {
  label: string;
  value: string;
  valColor: string;
  labelColor: string;
  isBold?: boolean;
}) {
  return (
    <View style={{ paddingBottom: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
      <Text style={{ fontSize: 13, color: labelColor }}>{label}</Text>
      <View style={{ width: 16 }} />
      <Text
        style={{ flex: 1, textAlign: 'right', fontSize: 13, fontWeight: isBold ? '700' : '500', color: valColor }}
      >
        {value}
      </Text>
    </View>
  );
}
