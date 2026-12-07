import React from 'react';
import { View } from 'react-native';
import { Text } from '../../ui/Text';
import { Icon } from '../../ui/Icon';
import { useAppTheme } from '../branding/app_theme';
import { withAlpha } from '../branding/app_colors';

export interface EmptyStateWidgetProps {
  title: string;
  subtitle: string;
  /** Flutter icon name, e.g. "favorite_border_rounded". */
  icon: string;
}

export function EmptyStateWidget({ title, subtitle, icon }: EmptyStateWidgetProps) {
  const theme = useAppTheme();
  return (
    <View style={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ padding: 24, backgroundColor: theme.cardColor, borderRadius: 999 }}>
        <Icon name={icon} size={64} color={withAlpha(theme.primaryColor, 0.5)} />
      </View>
      <View style={{ height: 24 }} />
      <Text style={{ fontSize: 20, fontWeight: '700', color: theme.textTheme.bodyLarge.color }}>{title}</Text>
      <View style={{ height: 8 }} />
      <View style={{ paddingHorizontal: 40 }}>
        <Text
          style={{
            textAlign: 'center',
            fontSize: 14,
            color: withAlpha(theme.textTheme.bodyMedium.color as string, 0.7),
          }}
        >
          {subtitle}
        </Text>
      </View>
    </View>
  );
}
