import React from 'react';
import { View } from 'react-native';
import { Text } from '../../ui/Text';
import { Icon } from '../../ui/Icon';
import { usePalette, withAlpha } from '../branding/app_colors';

import { AppColors } from '../branding/app_colors';
export interface FreeDeliveryProgressCardProps {
  subtotal: number;
  threshold: number;
}

/**
 * Progress banner towards a restaurant's real `freeDeliveryAbove` threshold.
 *
 * Callers must only show this when a threshold actually exists — there is no
 * number to invent for a restaurant that doesn't offer free delivery.
 */
export function FreeDeliveryProgressCard({ subtotal, threshold }: FreeDeliveryProgressCardProps) {
  const palette = usePalette();
  const needed = Math.min(Math.max(threshold - subtotal, 0), threshold);
  const progress = Math.min(Math.max(subtotal / threshold, 0), 1);
  const unlocked = needed <= 0;

  return (
    <View
      style={{
        padding: 12,
        backgroundColor: palette.bg('#F7EBE6'),
        borderRadius: 16,
        borderWidth: 1,
        borderColor: withAlpha(palette.line(AppColors.primary), 0.2),
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View
          style={{
            width: 36,
            height: 36,
            borderRadius: 18,
            backgroundColor: withAlpha(palette.bg(AppColors.primary), 0.15),
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="two_wheeler_rounded" color={palette.fg(AppColors.primary)} size={20} />
        </View>
        <View style={{ width: 10 }} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 11.5, color: palette.fg('#0F172A'), fontWeight: '600' }}>
            {unlocked ? 'You unlocked' : `Add items worth ₹${needed.toFixed(0)} more to get`}
          </Text>
          <View style={{ height: 1 }} />
          <Text style={{ fontSize: 12.5, fontWeight: '900', color: palette.fg(AppColors.primary) }}>FREE DELIVERY</Text>
        </View>
        <Text style={{ fontSize: 11.5, fontWeight: '800', color: palette.fg('#0F172A') }}>
          {unlocked ? 'Unlocked 🎉' : `₹${needed.toFixed(0)} to go`}
        </Text>
      </View>
      <View style={{ height: 10 }} />
      <View style={{ height: 4, borderRadius: 4, overflow: 'hidden', backgroundColor: palette.bg('#CBD5E1') }}>
        <View style={{ height: 4, width: `${progress * 100}%`, backgroundColor: AppColors.primary }} />
      </View>
    </View>
  );
}
