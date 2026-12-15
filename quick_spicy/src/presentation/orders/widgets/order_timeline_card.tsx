import React from 'react';
import { View } from 'react-native';
import type { OrderModel } from '../../../data/models/order_model';
import { Icon } from '../../../ui/Icon';
import { Text } from '../../../ui/Text';
import { AppColors, withAlpha } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import { CollapsibleCard } from './collapsible_card';

export function OrderTimelineCard({ order }: { order: OrderModel }) {
  const isDark = useAppTheme().isDark;
  const primaryTextColor = isDark ? AppColors.textPrimaryDark : AppColors.textPrimaryLight;
  const secondaryTextColor = isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight;
  const dividerColor = isDark ? AppColors.borderDark : AppColors.dividerLight;

  // Only a real rider's name once accepted.
  const partnerName = order.hasRider ? (order.deliveryPartner?.name.trim() ?? '') : '';

  const statusLower = order.orderStatus.toLowerCase();
  const isDelivered = statusLower === 'delivered' || statusLower === 'completed';

  const restaurant = order.restaurantName.length > 0 ? order.restaurantName : 'Restaurant';
  const receiver = order.receiverName.length > 0 ? order.receiverName : 'You';

  return (
    <CollapsibleCard icon="location_on_outlined" title="Delivery details" summary={`${restaurant} → ${receiver}`}>
      {/* Restaurant & Drop Address Timeline Row */}
      <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
        {/* Vertical timeline icons + line column */}
        <View style={{ alignItems: 'center' }}>
          <View style={{ height: 2 }} />
          {/* Pickup Location Pin Icon */}
          <Icon name="location_on_outlined" size={18} color={secondaryTextColor} />
          {/* Dotted connecting vertical line */}
          <CustomDottedLine height={34} />
          {/* Delivery Home Icon */}
          <Icon name="home_outlined" size={18} color={primaryTextColor} />
        </View>
        <View style={{ width: 12 }} />
        {/* Addresses Text Column */}
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={{ color: AppColors.primary, fontSize: 13.5, fontWeight: '600' }}>
            {restaurant}
          </Text>
          <View style={{ height: 2 }} />
          <Text numberOfLines={2} style={{ color: secondaryTextColor, fontSize: 12, lineHeight: 12 * 1.4 }}>
            {order.restaurantAddress}
          </Text>
          <View style={{ height: 12 }} />
          <Text numberOfLines={1} style={{ color: primaryTextColor, fontSize: 13.5, fontWeight: '600' }}>
            {receiver}
          </Text>
          <View style={{ height: 2 }} />
          <Text numberOfLines={2} style={{ color: secondaryTextColor, fontSize: 12, lineHeight: 12 * 1.4 }}>
            {order.deliveryAddress.length > 0 ? order.deliveryAddress : '—'}
          </Text>
        </View>
      </View>

      <View style={{ height: 12 }} />
      <View style={{ height: 1, backgroundColor: dividerColor }} />
      <View style={{ height: 10 }} />

      {/* Status & Delivery Partner Row */}
      <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
        <View style={{ padding: 2 }}>
          <Icon
            name={isDelivered ? 'check_rounded' : 'access_time_rounded'}
            color={isDelivered ? AppColors.success : AppColors.primary}
            size={16}
          />
        </View>
        <View style={{ width: 10 }} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: secondaryTextColor, fontSize: 12, fontWeight: '500' }}>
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
    </CollapsibleCard>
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
