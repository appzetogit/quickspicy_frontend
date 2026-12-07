import React from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { h, r, sp, w } from '../../../../ui/screen_util';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { HapticService } from '../../../../core/services/haptic_service';
import { AppColors } from '../../../../core/theme/app_colors';
import type { DeliveryOrder } from '../../data/models/delivery_order';

export interface TripSwitcherBarProps {
  orders: DeliveryOrder[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

/**
 * The strip of open trips above the trip screen, shown only while the rider
 * carries more than one order. Each chip is one order — its number, the
 * restaurant and where the rider is headed next for it — and tapping one puts
 * that order on the screen below.
 */
export function TripSwitcherBar({ orders, selectedId, onSelect }: TripSwitcherBarProps) {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={{
        backgroundColor: Colors.white,
        paddingTop: insets.top,
        shadowColor: Colors.black,
        shadowOpacity: 0.06,
        shadowRadius: 4,
        shadowOffset: { width: 0, height: 2 },
        elevation: 4,
      }}
    >
      <View style={{ height: h(58) }}>
        <FlatList
          horizontal
          showsHorizontalScrollIndicator={false}
          data={orders}
          keyExtractor={(o) => o.id}
          contentContainerStyle={{ paddingHorizontal: w(16), paddingVertical: h(8) }}
          ItemSeparatorComponent={() => <View style={{ width: w(8) }} />}
          renderItem={({ item: order }) => (
            <_TripChip
              order={order}
              selected={order.id === selectedId}
              onTap={() => {
                HapticService.light();
                onSelect(order.id);
              }}
            />
          )}
        />
      </View>
    </View>
  );
}

function _TripChip({ order, selected, onTap }: { order: DeliveryOrder; selected: boolean; onTap: () => void }) {
  const code = order.orderCode.length > 0 ? `#${order.orderCode}` : 'Order';
  const store = order.store.name.length > 0 ? order.store.name : 'Pickup store';
  const stage = order.isPickupPhase ? 'To pickup' : 'To customer';
  const foreground = selected ? Colors.white : Colors.black87;
  const secondary = selected ? withAlpha(Colors.white, 0.85) : Colors.grey600;

  return (
    <Pressable
      onPress={selected ? undefined : onTap}
      style={{
        maxWidth: w(200),
        height: '100%',
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: w(10),
        paddingVertical: h(4),
        borderRadius: r(12),
        borderWidth: 1,
        borderColor: selected ? AppColors.primaryDark : Colors.grey200,
        backgroundColor: selected ? AppColors.primaryDark : Colors.white,
      }}
    >
      <Icon
        name={order.isPickupPhase ? 'storefront_outlined' : 'person_pin_circle_outlined'}
        size={sp(18)}
        color={selected ? Colors.white : AppColors.primaryDark}
      />
      <View style={{ width: w(6) }} />
      <View style={{ flexShrink: 1, justifyContent: 'center' }}>
        <Text
          numberOfLines={1}
          style={{ fontWeight: '800', fontSize: sp(12), color: foreground, lineHeight: sp(12) * 1.1 }}
        >
          {code}
        </Text>
        <View style={{ height: h(2) }} />
        <Text
          numberOfLines={1}
          style={{ fontSize: sp(10.5), color: secondary, fontWeight: '500', lineHeight: sp(10.5) * 1.1 }}
        >
          {`${store} · ${stage}`}
        </Text>
      </View>
    </Pressable>
  );
}
