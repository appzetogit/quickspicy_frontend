import React from 'react';
import { View } from 'react-native';
import { AppColors } from '../../../../config/theme/app_colors';
import { withAlpha } from '../../../../presentation/branding/app_colors';
import { useAppTheme } from '../../../../presentation/branding/app_theme';
import { Icon } from '../../../../ui/Icon';
import { Text } from '../../../../ui/Text';
import type { OrderModel } from '../../domain/order_model';

export interface OrderRatingStripProps {
  order: OrderModel;
}

/**
 * The customer's rating of an order, on the order's card. Nothing when the
 * order has not been rated.
 */
export function OrderRatingStrip({ order }: OrderRatingStripProps) {
  const theme = useAppTheme();
  const rating = order.customerRating;
  if (rating == null) return null;
  const onSurface = theme.colorScheme.onSurface;
  return (
    <View
      style={{
        alignSelf: 'stretch',
        marginTop: 12,
        padding: 10,
        backgroundColor: withAlpha(AppColors.rating, 0.1),
        borderRadius: 10,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        {Array.from({ length: 5 }, (_, i) => (
          <Icon key={i} name={i < Math.round(rating) ? 'star' : 'star_border'} size={16} color={AppColors.rating} />
        ))}
        <View style={{ width: 6 }} />
        <Text style={{ fontSize: 12, fontWeight: '600', color: onSurface }}>
          {`Customer rated ${rating.toFixed(1)}`}
        </Text>
      </View>
      {order.customerRatingComment.length > 0 ? (
        <>
          <View style={{ height: 4 }} />
          <Text numberOfLines={2} style={{ fontSize: 13, color: onSurface }}>
            {`"${order.customerRatingComment}"`}
          </Text>
        </>
      ) : null}
    </View>
  );
}
