import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Image } from 'expo-image';
import { Text } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { h, r, sp, w } from '../../../../ui/screen_util';
import { withAlpha } from '../../../../presentation/branding/app_colors';
import { AppConstants } from '../../../../core/constants/app_constants';
import { AppColors, useAppPalette } from '../../../../core/theme/app_colors';
import type { OrderItem } from '../../data/models/delivery_order';

export interface ProductLineTileProps {
  item: OrderItem;
  checked?: boolean | null;
  onToggleChecked?: (() => void) | null;
  /** Compact variant for read-only summaries (order detail, trip history). */
  dense?: boolean;
}

/**
 * One product line on a Quick Commerce order.
 *
 * Shows everything the rider needs to match the line against what is
 * physically on the counter: photo, name, pack size / brand / variant,
 * add-ons, unit count and price.
 *
 * [checked] and [onToggleChecked] turn it into a pickup checklist row. That
 * tick is a **rider-side aid only** — the backend has no per-item
 * verification endpoint (partial fulfilment is explicitly not implemented),
 * so it is never sent anywhere and never implies a server-side state.
 */
export function ProductLineTile({ item, checked = null, onToggleChecked = null, dense = false }: ProductLineTileProps) {
  const c = useAppPalette();
  const imageUrl = AppConstants.resolveMediaUrl(item.image);
  const size = dense ? r(44) : r(56);
  const isChecklist = checked != null && onToggleChecked != null;

  const tile = (
    <View style={{ paddingVertical: dense ? h(8) : h(10), flexDirection: 'row', alignItems: 'flex-start' }}>
      {isChecklist && (
        <>
          <View style={{ paddingTop: h(4) }}>
            <Icon
              name={checked ? 'check_circle_rounded' : 'circle_outlined'}
              size={sp(24)}
              color={checked ? AppColors.success : c.border}
            />
          </View>
          <View style={{ width: w(12) }} />
        </>
      )}
      <_Thumbnail url={imageUrl} size={size} border={c.border} />
      <View style={{ width: w(12) }} />
      <View style={{ flex: 1 }}>
        <Text
          numberOfLines={2}
          style={{
            fontSize: dense ? sp(13) : sp(14),
            fontWeight: '700',
            color: c.textPrimary,
            textDecorationLine: isChecklist && checked ? 'line-through' : 'none',
            textDecorationColor: c.textSecondary,
          }}
        >
          {item.name}
        </Text>
        {item.subtitle.length > 0 && (
          <Text numberOfLines={1} style={{ marginTop: h(2), fontSize: sp(11), color: c.textSecondary }}>
            {item.subtitle}
          </Text>
        )}
        {item.addons.map((addon, i) => (
          <Text
            key={i}
            style={{ marginTop: h(2), fontSize: sp(11), color: c.textSecondary, fontStyle: 'italic' }}
          >
            {`+ ${addon.name}`}
          </Text>
        ))}
        {item.notes != null && (
          <Text style={{ marginTop: h(4), fontSize: sp(11), color: AppColors.pendingText, fontWeight: '600' }}>
            {item.notes}
          </Text>
        )}
      </View>
      <View style={{ width: w(10) }} />
      <View style={{ alignItems: 'flex-end' }}>
        {/* Unit count is the loudest thing on the row: getting the count
            wrong is the mistake that actually costs a redelivery. */}
        <View
          style={{
            paddingHorizontal: w(8),
            paddingVertical: h(3),
            backgroundColor: withAlpha(AppColors.primary, 0.18),
            borderRadius: r(8),
          }}
        >
          <Text style={{ fontSize: sp(12), fontWeight: '900', color: AppColors.onPrimary }}>
            {`× ${item.quantity}`}
          </Text>
        </View>
        {/* No item prices for the rider: what to pick up is the dish and
            the count; the money is the order total in the footer. */}
      </View>
    </View>
  );

  if (!isChecklist) return tile;
  return (
    <Pressable onPress={onToggleChecked ?? undefined} style={{ borderRadius: r(12) }}>
      {tile}
    </Pressable>
  );
}

function _Thumbnail({ url, size, border }: { url: string; size: number; border: string }) {
  const c = useAppPalette();
  const [failed, setFailed] = useState(false);
  const fallback = <Icon name="inventory_2_outlined" size={size * 0.45} color={AppColors.offline} />;
  return (
    <View
      style={{
        width: size,
        height: size,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: c.surfaceVariant,
        borderRadius: r(12),
        borderWidth: 1,
        borderColor: border,
        overflow: 'hidden',
      }}
    >
      {url.length === 0 || failed ? (
        fallback
      ) : (
        <>
          {/* placeholder sits under the image until it paints */}
          <View style={{ position: 'absolute' }}>{fallback}</View>
          <Image
            source={{ uri: url }}
            style={{ width: size, height: size }}
            contentFit="cover"
            cachePolicy="memory-disk"
            onError={() => setFailed(true)}
          />
        </>
      )}
    </View>
  );
}
