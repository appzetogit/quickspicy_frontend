import React from 'react';
import { Appearance, View } from 'react-native';
import { Text } from '../../ui/Text';
import { Icon } from '../../ui/Icon';
import { hideCurrentSnackBar, showSnackBar } from '../../ui/overlay';
import { read } from '../state/riverpod';
import { themeProvider } from '../../presentation/branding/theme_provider';
import { Colors } from '../../presentation/branding/app_colors';

function isDarkMode(): boolean {
  const mode = read(themeProvider);
  if (mode === 'system') return Appearance.getColorScheme() === 'dark';
  return mode === 'dark';
}

/// Helper utility to display sleek, modern Toast notifications anywhere in the app.
export class AppToast {
  static show(
    message: string,
    {
      isError = false,
      isSuccess = false,
      icon,
      duration = 3000,
    }: { isError?: boolean; isSuccess?: boolean; icon?: string; duration?: number } = {},
  ): void {
    const isDark = isDarkMode();

    let bgColor: string;
    let defaultIcon: string;

    if (isError) {
      bgColor = '#D32F2F'; // Rich red
      defaultIcon = 'error_outline_rounded';
    } else if (isSuccess) {
      bgColor = '#2E7D32'; // Rich green
      defaultIcon = 'check_circle_outline_rounded';
    } else {
      bgColor = isDark ? '#2C2C2C' : '#1F1F1F'; // Dark toast
      defaultIcon = 'info_outline_rounded';
    }

    hideCurrentSnackBar();
    showSnackBar({
      floating: true,
      // RN: SnackBar margin is one value (16); Flutter used fromLTRB(16, 0, 16, 24).
      margin: 16,
      borderRadius: 16,
      backgroundColor: bgColor,
      durationMs: duration,
      content: (
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 0 }}>
          <Icon name={icon ?? defaultIcon} color={Colors.white} size={22} />
          <View style={{ width: 12 }} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: Colors.white, fontWeight: '600', fontSize: 14 }}>{message}</Text>
          </View>
        </View>
      ),
    });
  }

  static showError(message: string): void {
    AppToast.show(message, { isError: true });
  }

  static showSuccess(message: string): void {
    AppToast.show(message, { isSuccess: true });
  }
}
