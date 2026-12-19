import React, { useEffect } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useProviderRef, useWatch } from '../../../core/state/riverpod';
import { Haptics } from '../../../core/utils/haptics';
import type { OrderModel } from '../../../data/models/order_model';
import { Icon } from '../../../ui/Icon';
import { usePopScope } from '../../../ui/pop_scope';
import { router } from '../../../ui/router';
import { Text } from '../../../ui/Text';
import { AppColors, Colors, usePalette, withAlpha } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import { RouteNames } from '../../navigation/route_names';
import { orderDetailProvider } from '../viewmodels/orders_viewmodel';
import { RefundSummaryCard } from '../widgets/order_status_card';

export interface OrderCancelledScreenProps {
  orderId: string;
  /** The server's wording, shown until the order itself has loaded. */
  message?: string | null;
}

const RED = '#DC2626';
/** A restaurant cancel settles the refund just after it is announced. */
const REFUND_RECHECK_MS = 4000;

function headline(order: OrderModel): string {
  const restaurant = order.restaurantName.length > 0 ? order.restaurantName : 'The restaurant';
  switch (order.orderStatus) {
    case 'cancelled_by_restaurant':
      return `${restaurant} has cancelled your order.`;
    case 'cancelled_by_user':
      return 'You cancelled this order.';
    default:
      return 'Your order has been cancelled by Quick Spicy support.';
  }
}

/** Why, when someone gave a reason; the server's stock notes say nothing new. */
function reasonOf(order: OrderModel): string {
  const reason = order.cancellationReason.trim();
  return /^(order )?(cancelled by|status updated by)/i.test(reason) ? '' : reason;
}

/**
 * Shown when support or the restaurant cancels an order, whatever the customer
 * was doing (see leaveCancelledOrder). Every way out goes Home: the tracking
 * or order screen behind it is about an order that no longer exists.
 */
export function OrderCancelledScreen({ orderId, message }: OrderCancelledScreenProps) {
  const theme = useAppTheme();
  const palette = usePalette();
  const ref = useProviderRef();
  const insets = useSafeAreaInsets();
  const order = useWatch(orderDetailProvider(orderId)).value ?? null;

  const goHome = () => {
    Haptics.light();
    router.go(RouteNames.home);
  };
  usePopScope({
    canPop: false,
    onPopInvoked: (didPop) => {
      if (!didPop) goHome();
    },
  });

  useEffect(() => {
    const timer = setTimeout(() => ref.invalidate(orderDetailProvider(orderId)), REFUND_RECHECK_MS);
    return () => clearTimeout(timer);
  }, [ref, orderId]);

  const ink = theme.isDark ? Colors.white : palette.fg(AppColors.textPrimaryLight);
  const muted = theme.isDark ? Colors.white70 : palette.fg('#64748B');
  const cancelled = order != null && order.isCancelled ? order : null;
  const text = (message ?? '').trim();
  const reason = cancelled == null ? '' : reasonOf(cancelled);

  return (
    <View style={{ flex: 1, backgroundColor: theme.isDark ? AppColors.backgroundDark : '#F6F8FA' }}>
      <ScrollView
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: 'center',
          paddingTop: insets.top + 24,
          paddingBottom: 24,
          paddingHorizontal: 24,
        }}
      >
        <View accessibilityLiveRegion="assertive" style={{ alignItems: 'center' }}>
          <View
            style={{
              width: 104,
              height: 104,
              borderRadius: 52,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: withAlpha(RED, 0.12),
            }}
          >
            <Icon name="close_rounded" size={56} color={RED} />
          </View>
          <Text style={{ marginTop: 24, fontSize: 24, fontWeight: '800', color: ink, textAlign: 'center' }}>
            Order Cancelled
          </Text>
          {order != null && order.orderNumber.length > 0 && (
            <Text style={{ marginTop: 4, fontSize: 13, fontWeight: '600', color: muted }}>
              {`Order #${order.orderNumber}`}
            </Text>
          )}
          <Text style={{ marginTop: 12, fontSize: 15, lineHeight: 22, color: muted, textAlign: 'center' }}>
            {cancelled != null ? headline(cancelled) : text.length > 0 ? text : 'Your order has been cancelled.'}
          </Text>
          {reason.length > 0 && (
            <Text style={{ marginTop: 8, fontSize: 14, lineHeight: 20, color: ink, textAlign: 'center' }}>
              {`Reason: ${reason}`}
            </Text>
          )}
        </View>
        {cancelled != null && (
          <View style={{ marginTop: 16 }}>
            <RefundSummaryCard order={cancelled} />
          </View>
        )}
      </ScrollView>
      <View style={{ paddingHorizontal: 24, paddingTop: 12, paddingBottom: insets.bottom + 16 }}>
        <Pressable
          accessibilityRole="button"
          onPress={goHome}
          style={{
            height: 52,
            borderRadius: 26,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: AppColors.primary,
          }}
        >
          <Text style={{ color: Colors.white, fontSize: 16, fontWeight: '700' }}>Go Back to Home</Text>
        </Pressable>
      </View>
    </View>
  );
}
