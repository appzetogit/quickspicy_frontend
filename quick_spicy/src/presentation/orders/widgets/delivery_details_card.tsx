import React from 'react';
import { View } from 'react-native';
import type { OrderModel } from '../../../data/models/order_model';
import { Icon } from '../../../ui/Icon';
import { Text } from '../../../ui/Text';
import { AppColors, Colors, usePalette } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';

function maskPhone(phone: string): string {
  if (phone.length < 4) return phone;
  return `******${phone.substring(phone.length - 4)}`;
}

export function DeliveryDetailsCard({ order }: { order: OrderModel }) {
  const theme = useAppTheme();
  const palette = usePalette();
  if (order.deliveryAddress.length === 0 && order.customerName.length === 0) return null;

  const isDark = theme.isDark;
  const textColor = isDark ? Colors.white : AppColors.textPrimaryLight;
  const secondaryColor = isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight;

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
        <Icon name="location_on_rounded" color={textColor} size={20} />
        <View style={{ width: 8 }} />
        <Text style={{ fontSize: 16, fontWeight: '700', color: textColor }}>Delivery Details</Text>
      </View>
      <View style={{ height: 16 }} />
      {order.isForSomeoneElse && (order.recipientName.length > 0 || order.recipientPhone.length > 0) ? (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Icon name="card_giftcard" color={AppColors.primary} size={15} />
            <View style={{ width: 6 }} />
            <Text style={{ fontSize: 12, fontWeight: '700', color: AppColors.primary, textTransform: 'uppercase' }}>
              Order for someone else
            </Text>
          </View>
          <View style={{ height: 4 }} />
          <Text style={{ fontSize: 15, fontWeight: '600', color: textColor }}>
            {order.recipientName.length > 0 ? order.recipientName : order.customerName}
          </Text>
          {order.recipientPhone.length > 0 && (
            <>
              <View style={{ height: 2 }} />
              <Text style={{ fontSize: 13, color: secondaryColor }}>{maskPhone(order.recipientPhone)}</Text>
            </>
          )}
          <View style={{ height: 12 }} />
        </>
      ) : (
        <>
          {order.customerName.length > 0 && (
            <>
              <Text style={{ fontSize: 15, fontWeight: '600', color: textColor }}>{order.customerName}</Text>
              <View style={{ height: 4 }} />
            </>
          )}
          {order.customerPhone.length > 0 && (
            <>
              <Text style={{ fontSize: 13, color: secondaryColor }}>{maskPhone(order.customerPhone)}</Text>
              <View style={{ height: 12 }} />
            </>
          )}
        </>
      )}
      <Text style={{ fontSize: 13, color: secondaryColor, lineHeight: 13 * 1.4 }}>{order.deliveryAddress}</Text>
      {order.landmark.length > 0 && (
        <>
          <View style={{ height: 8 }} />
          <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
            <Icon name="flag_rounded" color={secondaryColor} size={14} />
            <View style={{ width: 6 }} />
            <Text style={{ flex: 1, fontSize: 13, color: secondaryColor, fontStyle: 'italic' }}>
              {`Landmark: ${order.landmark}`}
            </Text>
          </View>
        </>
      )}
    </View>
  );
}
