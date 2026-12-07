import React from 'react';
import { View } from 'react-native';
import type { OrderItem, OrderModel } from '../../../data/models/order_model';
import { Icon } from '../../../ui/Icon';
import { Text } from '../../../ui/Text';
import { AppColors, Colors, usePalette } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import { ImageCategory, SmartImage } from '../../common_widgets/smart_image';

export function OrderItemsCard({ order }: { order: OrderModel }) {
  const theme = useAppTheme();
  const palette = usePalette();
  if (order.items.length === 0) return null;

  const isDark = theme.isDark;
  const textColor = isDark ? Colors.white : AppColors.textPrimaryLight;
  const divider = theme.dividerColor;

  return (
    <View
      style={[
        {
          marginBottom: 24,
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
      <View style={{ padding: 20 }}>
        <Text style={{ fontSize: 16, fontWeight: '700', color: textColor }}>Items Ordered</Text>
      </View>
      <View style={{ height: 1, backgroundColor: divider }} />
      {order.items.map((item, index) => (
        <React.Fragment key={index}>
          {index > 0 && <View style={{ height: 1, backgroundColor: divider, marginHorizontal: 20 }} />}
          <ItemRow order={order} item={item} isDark={isDark} />
        </React.Fragment>
      ))}
      <View style={{ height: 8 }} />
    </View>
  );
}

function ItemRow({ order, item, isDark }: { order: OrderModel; item: OrderItem; isDark: boolean }) {
  const textColor = isDark ? Colors.white : AppColors.textPrimaryLight;
  const secondaryColor = isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight;

  return (
    <View style={{ padding: 20, flexDirection: 'row', alignItems: 'flex-start' }}>
      <View style={{ borderRadius: 16, overflow: 'hidden' }}>
        <SmartImage url={item.imageUrl} category={ImageCategory.food} width={64} height={64} fit="cover" />
      </View>
      <View style={{ width: 16 }} />
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
          <Icon name="stop_circle_rounded" color={item.isVeg ? Colors.green : Colors.red} size={16} />
          <View style={{ width: 6 }} />
          <Text style={{ flex: 1, fontSize: 15, fontWeight: '700', color: textColor }}>
            {item.variants.length === 0 ? item.name : `${item.name} (${item.variants.join(', ')})`}
          </Text>
        </View>
        {item.addons.map((addon, i) => (
          <React.Fragment key={i}>
            <View style={{ height: 4 }} />
            <Text style={{ fontSize: 12, color: secondaryColor }}>{`+ ${addon}`}</Text>
          </React.Fragment>
        ))}
        {(item.cookingInstructions.length > 0 || item.specialNotes.length > 0) && (
          <>
            <View style={{ height: 6 }} />
            <View
              style={{
                padding: 8,
                backgroundColor: isDark ? Colors.white10 : Colors.grey100,
                borderRadius: 8,
                flexDirection: 'row',
                alignItems: 'flex-start',
              }}
            >
              <Icon name="edit_note_rounded" size={14} color={secondaryColor} />
              <View style={{ width: 4 }} />
              <Text style={{ flex: 1, fontSize: 11, color: secondaryColor, fontStyle: 'italic' }}>
                {[item.cookingInstructions, item.specialNotes].filter((e) => e.length > 0).join(' • ')}
              </Text>
            </View>
          </>
        )}
        <View style={{ height: 12 }} />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View
            style={{
              paddingHorizontal: 8,
              paddingVertical: 4,
              backgroundColor: isDark ? Colors.white12 : Colors.grey200,
              borderRadius: 6,
            }}
          >
            <Text style={{ fontSize: 12, fontWeight: '600', color: textColor }}>{`Qty: ${item.quantity}`}</Text>
          </View>
          <Text style={{ fontSize: 15, fontWeight: '700', color: textColor }}>
            {`${order.currency} ${item.lineTotal.toFixed(2)}`}
          </Text>
        </View>
      </View>
    </View>
  );
}
