import React, { useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { h, r, sh, sp, w } from '../../../../ui/screen_util';
import { showModalBottomSheet, useOverlayClose } from '../../../../ui/overlay';
import { withAlpha } from '../../../../presentation/branding/app_colors';
import { HapticService } from '../../../../core/services/haptic_service';
import { AppColors, useAppPalette } from '../../../../core/theme/app_colors';
import type { DeliveryOrder } from '../../data/models/delivery_order';
import { ProductLineTile } from './product_line_tile';
import { rupees } from '../../../../core/utils/money';

/**
 * Shows the order's products.
 *
 * At the store (`checklist: true`) each line can be ticked off as it is
 * handed over, and the confirm button stays disabled until every line is
 * ticked. Everywhere else it is a plain read-only list.
 *
 * Returns `true` only when the rider confirms a fully-ticked checklist —
 * the caller is what actually calls `confirm-pickup`.
 */
export function showOrderProductsSheet({
  order,
  checklist = false,
}: {
  order: DeliveryOrder;
  checklist?: boolean;
}): Promise<boolean | undefined> {
  return showModalBottomSheet<boolean>({
    isScrollControlled: true,
    backgroundColor: 'transparent',
    borderRadius: 0,
    builder: () => <_OrderProductsSheet order={order} checklist={checklist} />,
  });
}

function _OrderProductsSheet({ order, checklist }: { order: DeliveryOrder; checklist: boolean }) {
  const c = useAppPalette();
  const items = order.items;
  /**
   * Ticked line indices. Local only — see [ProductLineTile] for why this is
   * never sent to the backend.
   */
  const [picked, setPicked] = useState<Set<number>>(() => new Set());
  const allPicked = picked.size === items.length;

  // RN: DraggableScrollableSheet (0.4–0.94) is shown at its initial 0.72 size;
  // the list scrolls inside it.
  return (
    <View
      style={{
        height: sh(0.72),
        backgroundColor: c.background,
        borderTopLeftRadius: r(28),
        borderTopRightRadius: r(28),
        overflow: 'hidden',
        alignItems: 'stretch',
      }}
    >
      <View style={{ height: h(10) }} />
      <View
        style={{
          alignSelf: 'center',
          width: w(40),
          height: h(4),
          backgroundColor: c.border,
          borderRadius: r(2),
        }}
      />
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          paddingLeft: w(20),
          paddingRight: w(20),
          paddingTop: h(16),
          paddingBottom: h(8),
        }}
      >
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: sp(18), fontWeight: '900', color: c.textPrimary }}>
            {checklist ? 'Collect from store' : 'Products'}
          </Text>
          <View style={{ height: h(2) }} />
          <Text numberOfLines={1} style={{ fontSize: sp(12), color: c.textSecondary }}>
            {`${order.itemsSummary} · ${order.store.name}`}
          </Text>
        </View>
        {checklist && (
          <View
            style={{
              paddingHorizontal: w(10),
              paddingVertical: h(5),
              backgroundColor: allPicked ? AppColors.successBg : AppColors.pendingBg,
              borderRadius: r(10),
            }}
          >
            <Text
              style={{
                fontSize: sp(12),
                fontWeight: '900',
                color: allPicked ? AppColors.successText : AppColors.pendingText,
              }}
            >
              {`${picked.size}/${items.length}`}
            </Text>
          </View>
        )}
      </View>
      <View style={{ height: 1, backgroundColor: c.border }} />
      <View style={{ flex: 1 }}>
        {items.length === 0 ? (
          <_EmptyProducts color={c.textSecondary} />
        ) : (
          <FlatList
            data={items}
            keyExtractor={(_, i) => `${i}`}
            contentContainerStyle={{
              paddingLeft: w(20),
              paddingRight: w(20),
              paddingTop: h(8),
              paddingBottom: h(16),
            }}
            ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: c.border }} />}
            renderItem={({ item, index: i }) => (
              <ProductLineTile
                item={item}
                checked={checklist ? picked.has(i) : null}
                onToggleChecked={
                  checklist
                    ? () => {
                        HapticService.light();
                        setPicked((prev) => {
                          const next = new Set(prev);
                          if (next.has(i)) next.delete(i);
                          else next.add(i);
                          return next;
                        });
                      }
                    : null
                }
              />
            )}
          />
        )}
      </View>
      <_Footer order={order} checklist={checklist} allPicked={allPicked} />
    </View>
  );
}

function _Footer({ order, checklist, allPicked }: { order: DeliveryOrder; checklist: boolean; allPicked: boolean }) {
  const c = useAppPalette();
  const insets = useSafeAreaInsets();
  const pop = useOverlayClose();
  return (
    <View
      style={{
        paddingLeft: w(20),
        paddingRight: w(20),
        paddingTop: h(14),
        paddingBottom: h(20) + insets.bottom,
        backgroundColor: c.surface,
        borderTopWidth: 1,
        borderTopColor: c.border,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text style={{ fontSize: sp(13), color: c.textSecondary }}>Order total</Text>
        <View style={{ flex: 1 }} />
        <Text style={{ fontSize: sp(16), fontWeight: '900', color: c.textPrimary }}>
          {`${rupees(order.total)}`}
        </Text>
      </View>
      <View style={{ height: h(4) }} />
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text
          style={{
            fontSize: sp(12),
            fontWeight: '700',
            color: order.isPaid ? AppColors.successText : AppColors.pendingText,
          }}
        >
          {order.isPaid ? 'Already paid' : 'Collect on delivery'}
        </Text>
        <View style={{ flex: 1 }} />
        <Text style={{ fontSize: sp(12), color: c.textSecondary }}>
          {`You earn ${rupees(order.riderEarning)}`}
        </Text>
      </View>
      {checklist && (
        <>
          <View style={{ height: h(14) }} />
          {/* Themed ElevatedButton (core/theme/app_theme). */}
          <Pressable
            disabled={!allPicked}
            onPress={() => pop(true)}
            style={{
              width: '100%',
              minHeight: 52,
              borderRadius: 16,
              alignItems: 'center',
              justifyContent: 'center',
              paddingHorizontal: 24,
              backgroundColor: allPicked ? AppColors.primary : withAlpha(AppColors.primary, 0.45),
            }}
          >
            <Text
              style={{
                fontSize: 15,
                fontWeight: '800',
                color: allPicked ? AppColors.onPrimary : withAlpha(AppColors.onPrimary, 0.55),
              }}
            >
              {allPicked ? 'Confirm pickup' : 'Tick every product to confirm'}
            </Text>
          </Pressable>
        </>
      )}
    </View>
  );
}

function _EmptyProducts({ color }: { color: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name="inventory_2_outlined" size={sp(40)} color={color} />
      <View style={{ height: h(12) }} />
      <Text style={{ fontSize: sp(13), color }}>No products on this order</Text>
    </View>
  );
}
