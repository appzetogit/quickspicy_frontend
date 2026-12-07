import React from 'react';
import { View } from 'react-native';
import { Text } from '../../../ui/Text';
import { useAppTheme } from '../../branding/app_theme';
import { withAlpha } from '../../branding/app_colors';

export interface AuthHeaderProps {
  title: string;
  subtitle: string;
}

export function AuthHeader({ title, subtitle }: AuthHeaderProps) {
  const theme = useAppTheme();
  const bodyMediumColor = (theme.textTheme.bodyMedium.color as string | undefined) ?? '#000000';
  return (
    <View style={{ alignItems: 'flex-start' }}>
      <Text
        style={{
          fontSize: 32,
          fontWeight: '700',
          color: theme.textTheme.bodyLarge.color,
          lineHeight: 32 * 1.2,
        }}
      >
        {title}
      </Text>
      <View style={{ height: 8 }} />
      <Text style={{ fontSize: 16, color: withAlpha(bodyMediumColor, 0.6) }}>{subtitle}</Text>
    </View>
  );
}
