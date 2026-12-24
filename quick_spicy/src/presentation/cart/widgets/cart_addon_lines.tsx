import { rupees } from '../../../core/utils/money';
import React from 'react';
import { View } from 'react-native';

import type { CartItemModel } from '../../../data/models/cart_item_model';
import { Text } from '../../../ui/Text';

/** Add-ons picked for [item], each with its own count, so the same add-on picked twice reads "× 2". */
export function addonLines(item: CartItemModel): { name: string; qty: number; amount: number }[] {
  const byId = new Map<string, { name: string; qty: number; amount: number }>();
  for (const a of item.selectedAddonDetails) {
    const key = a.id || a.name;
    const line = byId.get(key) ?? { name: a.name, qty: 0, amount: 0 };
    line.qty += item.quantity;
    line.amount += a.price * item.quantity;
    byId.set(key, line);
  }
  return [...byId.values()];
}

/** "+ Cheese × 2 ..... ₹40" rows under a cart line. Renders nothing without add-ons. */
export function CartAddonLines({
  item,
  color,
  indent = 0,
  fontSize = 11.5,
}: {
  item: CartItemModel;
  color: string;
  indent?: number;
  fontSize?: number;
}) {
  const lines = addonLines(item);
  if (lines.length === 0) return null;
  return (
    <View style={{ marginTop: 3, paddingLeft: indent }}>
      {lines.map((l, i) => (
        <View key={i} style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 1 }}>
          <Text numberOfLines={1} style={{ flex: 1, fontSize, color, fontWeight: '500' }}>
            {`+ ${l.name} × ${l.qty}`}
          </Text>
          <Text style={{ fontSize, color, fontWeight: '600', marginLeft: 8 }}>
            {l.amount > 0 ? rupees(l.amount) : 'Free'}
          </Text>
        </View>
      ))}
    </View>
  );
}
