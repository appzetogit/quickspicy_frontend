import { rupees } from '../../../core/utils/money';
import React from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { OrderModel } from '../../../data/models/order_model';
import { Icon } from '../../../ui/Icon';
import { router } from '../../../ui/router';
import { Text } from '../../../ui/Text';
import { AppColors, usePalette } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import { RouteNames } from '../../navigation/route_names';

export interface OrderDetailsHeaderProps {
  order: OrderModel;
  onHelpPressed?: () => void;
  isNewOrder?: boolean;
}

/** AppBar (kToolbarHeight) drawn under the status bar like a Scaffold appBar. */
export function OrderDetailsHeader({ order, onHelpPressed, isNewOrder = false }: OrderDetailsHeaderProps) {
  const theme = useAppTheme();
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const isDark = theme.isDark;
  const primaryTextColor = isDark ? AppColors.textPrimaryDark : AppColors.textPrimaryLight;
  const secondaryTextColor = isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight;

  // The readable label ("Cancelled by you"), not the raw status code.
  const statusText = order.statusLabel;

  // Item count string (e.g. "1 Item" or "2 Items")
  const totalItems = order.items.reduce((sum, i) => sum + i.quantity, 0);
  const itemsCountText = totalItems === 1 ? '1 Item' : `${totalItems} Items`;

  // Amount text e.g. "₹103"
  const amountText = `${rupees(order.total)}`;

  const subtitleText = `${statusText} , ${itemsCountText} , ${amountText}`;

  return (
    <View
      style={{
        paddingTop: insets.top,
        backgroundColor: isDark ? AppColors.backgroundDark : palette.bg(AppColors.surfaceLight),
      }}
    >
      <View style={{ height: OrderDetailsHeader.preferredHeight, flexDirection: 'row', alignItems: 'center' }}>
        <Pressable
          onPress={() => leaveOrderDetails({ isNewOrder })}
          style={{ width: 56, height: 56, alignItems: 'center', justifyContent: 'center' }}
          hitSlop={4}
        >
          <Icon name="arrow_back_rounded" color={primaryTextColor} size={24} />
        </Pressable>
        <View style={{ flex: 1, alignItems: 'center', paddingHorizontal: 4 }}>
          <Text
            numberOfLines={1}
            style={{ color: primaryTextColor, fontSize: 15, fontWeight: '800', letterSpacing: 0.5 }}
          >
            {`ORDER #${order.orderNumber.length > 0 ? order.orderNumber : order.id}`}
          </Text>
          <View style={{ height: 2 }} />
          <Text numberOfLines={1} style={{ color: secondaryTextColor, fontSize: 12, fontWeight: '500' }}>
            {subtitleText}
          </Text>
        </View>
        <Pressable
          onPress={
            onHelpPressed ??
            (() => {
              void router.push('/chat');
            })
          }
          style={{ minWidth: 64, height: 40, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' }}
        >
          <Text style={{ color: AppColors.primary, fontSize: 14, fontWeight: '800', letterSpacing: 0.5 }}>HELP</Text>
        </Pressable>
        <View style={{ width: 8 }} />
      </View>
    </View>
  );
}
/** `preferredSize` → kToolbarHeight. */
OrderDetailsHeader.preferredHeight = 56;

/**
 * Back from an order: one step back to wherever it was opened from, except a
 * just-placed order (or one opened with nothing behind it), which lands on
 * the order list rather than the checkout.
 */
export function leaveOrderDetails({ isNewOrder }: { isNewOrder: boolean }): void {
  if (!isNewOrder && router.canPop()) {
    router.pop();
  } else {
    router.go(RouteNames.orders);
  }
}
