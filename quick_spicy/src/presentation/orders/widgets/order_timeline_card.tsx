import React from 'react';
import { View } from 'react-native';
import type { OrderModel } from '../../../data/models/order_model';
import { Icon } from '../../../ui/Icon';
import { Text } from '../../../ui/Text';
import { AppColors, withAlpha } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';

export function OrderTimelineCard({ order }: { order: OrderModel }) {
  const isDark = useAppTheme().isDark;
  const cardBg = isDark ? AppColors.surfaceDark : AppColors.surfaceLight;
  const primaryTextColor = isDark ? AppColors.textPrimaryDark : AppColors.textPrimaryLight;
  const secondaryTextColor = isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight;
  const dividerColor = isDark ? AppColors.borderDark : AppColors.dividerLight;

  // Only a real rider's name once accepted.
  const partnerName = order.hasRider ? (order.deliveryPartner?.name.trim() ?? '') : '';

  const statusLower = order.orderStatus.toLowerCase();
  const isDelivered = statusLower === 'delivered' || statusLower === 'completed';

  return (
    <View style={{ width: '100%', backgroundColor: cardBg, padding: 20 }}>
      {/* Restaurant & Drop Address Timeline Row */}
      <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
        {/* Vertical timeline icons + line column */}
        <View style={{ alignItems: 'center' }}>
          <View style={{ height: 2 }} />
          {/* Pickup Location Pin Icon */}
          <Icon name="location_on_outlined" size={22} color={secondaryTextColor} />
          {/* Dotted connecting vertical line */}
          <CustomDottedLine height={38} />
          {/* Delivery Home Icon */}
          <Icon name="home_outlined" size={22} color={primaryTextColor} />
        </View>
        <View style={{ width: 16 }} />
        {/* Addresses Text Column */}
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={{ color: AppColors.primary, fontSize: 16, fontWeight: '700' }}>
            {order.restaurantName.length > 0 ? order.restaurantName : 'Restaurant'}
          </Text>
          <View style={{ height: 2 }} />
          <Text numberOfLines={2} style={{ color: secondaryTextColor, fontSize: 13, lineHeight: 13 * 1.3 }}>
            {order.restaurantAddress}
          </Text>
          <View style={{ height: 20 }} />
          <Text numberOfLines={1} style={{ color: primaryTextColor, fontSize: 15, fontWeight: '700' }}>
            {order.receiverName.length > 0 ? order.receiverName : 'You'}
          </Text>
          <View style={{ height: 2 }} />
          <Text numberOfLines={2} style={{ color: secondaryTextColor, fontSize: 13, lineHeight: 13 * 1.3 }}>
            {order.deliveryAddress.length > 0 ? order.deliveryAddress : '—'}
          </Text>
        </View>
      </View>

      <View style={{ height: 20 }} />
      <View style={{ height: 1, backgroundColor: dividerColor }} />
      <View style={{ height: 16 }} />

      {/* Status & Delivery Partner Row */}
      <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
        <View style={{ padding: 2 }}>
          <Icon
            name={isDelivered ? 'check_rounded' : 'access_time_rounded'}
            color={isDelivered ? AppColors.success : AppColors.primary}
            size={22}
          />
        </View>
        <View style={{ width: 14 }} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: secondaryTextColor, fontSize: 13, fontWeight: '500' }}>
            {isDelivered ? 'Order delivered' : `Order status: ${order.statusLabel}`}
          </Text>
          {partnerName.length > 0 && (
            <>
              <View style={{ height: 2 }} />
              <Text style={{ color: secondaryTextColor, fontSize: 12, fontWeight: '600', letterSpacing: 0.2 }}>
                {`Delivery partner: ${partnerName}`}
              </Text>
            </>
          )}
        </View>
      </View>
    </View>
  );
}

/** Custom dotted line widget connecting pickup to delivery location */
export function CustomDottedLine({ height }: { height: number }) {
  const isDark = useAppTheme().isDark;
  const dotColor = isDark ? withAlpha(AppColors.textSecondaryDark, 0.5) : '#B0B0B0';

  return (
    <View style={{ height, justifyContent: 'space-evenly', alignItems: 'center' }}>
      {Array.from({ length: 4 }, (_, i) => (
        <View key={i} style={{ width: 1.5, height: 3, backgroundColor: dotColor, borderRadius: 1 }} />
      ))}
    </View>
  );
}
