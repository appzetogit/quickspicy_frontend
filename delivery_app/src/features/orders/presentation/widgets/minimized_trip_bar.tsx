import React from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { h, r, sp, w } from '../../../../ui/screen_util';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { useProviderRef } from '../../../../core/state/riverpod';
import { HapticService } from '../../../../core/services/haptic_service';
import { AppColors } from '../../../../core/theme/app_colors';
import { activeTripVisibilityControllerProvider } from '../../application/active_trip_visibility_controller';
import type { DeliveryOrder } from '../../data/models/delivery_order';

export interface MinimizedTripBarProps {
  order: DeliveryOrder;
  /** How many more open trips the rider carries besides [order]. */
  otherTrips?: number;
}

function _label(order: DeliveryOrder): string {
  switch (order.currentPhase) {
    case 'at_pickup':
      return 'At the store';
    case 'en_route_to_delivery':
      return 'On the way to customer';
    case 'at_drop':
      return 'At the drop location';
    case 'delivered':
    case 'completed':
      return 'Delivery complete';
    default:
      return 'Heading to the store';
  }
}

/**
 * Shown wherever the rider goes while a trip is minimized. Backing out of the
 * trip screen used to drop them on the home tab with no way back to the live
 * delivery — the only route back was a new push or restarting the app.
 */
export function MinimizedTripBar({ order, otherTrips = 0 }: MinimizedTripBarProps) {
  const ref = useProviderRef();
  const insets = useSafeAreaInsets();
  const destination = order.isPickupPhase
    ? order.store.name.length > 0
      ? order.store.name
      : 'Pickup store'
    : order.customerName.length > 0
      ? order.customerName
      : 'Customer';

  return (
    <View
      style={{
        position: 'absolute',
        left: w(16),
        right: w(16),
        // Clears the bottom nav bar, which is the screen the rider lands on.
        bottom: h(74) + insets.bottom,
      }}
    >
      <Pressable
        onPress={() => {
          HapticService.light();
          ref.read(activeTripVisibilityControllerProvider.notifier).show();
        }}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          paddingHorizontal: w(14),
          paddingVertical: h(10),
          backgroundColor: AppColors.primaryDark,
          borderRadius: r(16),
          shadowColor: Colors.black,
          shadowOpacity: 0.18,
          shadowRadius: 7,
          shadowOffset: { width: 0, height: 4 },
          elevation: 7,
        }}
      >
        <View
          style={{
            width: r(34),
            height: r(34),
            borderRadius: r(17),
            backgroundColor: withAlpha(Colors.white, 0.18),
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="delivery_dining_rounded" color={Colors.white} size={sp(19)} />
        </View>
        <View style={{ width: w(10) }} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: Colors.white, fontWeight: '800', fontSize: sp(13), lineHeight: sp(13) * 1.1 }}>
            {_label(order)}
          </Text>
          <View style={{ height: h(2) }} />
          <Text numberOfLines={1} style={{ color: withAlpha(Colors.white, 0.85), fontSize: sp(11) }}>
            {otherTrips > 0 ? `${destination} · +${otherTrips} more` : destination}
          </Text>
        </View>
        <View style={{ width: w(8) }} />
        <Text style={{ color: Colors.white, fontWeight: '700', fontSize: sp(12) }}>Resume</Text>
        <Icon name="chevron_right_rounded" color={Colors.white} size={sp(20)} />
      </Pressable>
    </View>
  );
}
