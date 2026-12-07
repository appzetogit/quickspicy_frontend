import React from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { Text } from '../../ui/Text';
import { Icon } from '../../ui/Icon';
import { showDialog, useOverlayClose } from '../../ui/overlay';
import { Haptics } from '../../core/utils/haptics';
import { AppColors, Colors, usePalette, withAlpha } from '../branding/app_colors';
import { useAppTheme } from '../branding/app_theme';

/** Shows a premium Material 3 Exit Confirmation Dialog. */
export function showExitConfirmationDialog(): Promise<boolean | undefined> {
  Haptics.light();
  return showDialog<boolean>({
    barrierDismissible: true,
    useDefaultContainer: false,
    builder: () => (
      <ConfirmDialog icon="exit_to_app_rounded" title="Exit Quick Spicy?" message="Are you sure you want to exit the app?" confirmLabel="Exit" />
    ),
  });
}

/** The same card for any yes/no question; resolves true on confirm. */
export function showConfirmDialog(p: { icon: string; title: string; message: string; confirmLabel: string }): Promise<boolean | undefined> {
  Haptics.light();
  return showDialog<boolean>({
    barrierDismissible: true,
    useDefaultContainer: false,
    builder: () => <ConfirmDialog {...p} />,
  });
}

function ConfirmDialog({ icon, title, message, confirmLabel }: { icon: string; title: string; message: string; confirmLabel: string }) {
  const pop = useOverlayClose();
  const { width } = useWindowDimensions();
  const theme = useAppTheme();
  const palette = usePalette();
  const isDark = theme.isDark;
  const cardColor = isDark ? '#1E293B' : Colors.white;
  const textColor = isDark ? Colors.white : AppColors.textPrimaryLight;
  const secondaryTextColor = isDark ? '#94A3B8' : '#64748B';

  return (
    <View style={{ width: width - 56 }}>
      <View
        style={{
          padding: 24,
          backgroundColor: cardColor,
          borderRadius: 20,
          alignItems: 'center',
          shadowColor: '#000',
          shadowOpacity: isDark ? 0.4 : 0.12,
          shadowRadius: 10,
          shadowOffset: { width: 0, height: 8 },
          elevation: 10,
        }}
      >
        <View
          style={{
            width: 56,
            height: 56,
            borderRadius: 28,
            backgroundColor: withAlpha(AppColors.primary, 0.12),
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name={icon} color={AppColors.primary} size={28} />
        </View>
        <View style={{ height: 16 }} />
        <Text style={{ fontSize: 19, fontWeight: '700', color: textColor, letterSpacing: -0.3, textAlign: 'center' }}>
          {title}
        </Text>
        <View style={{ height: 8 }} />
        <Text style={{ fontSize: 13.5, color: secondaryTextColor, lineHeight: 13.5 * 1.4, textAlign: 'center' }}>
          {message}
        </Text>
        <View style={{ height: 24 }} />
        <View style={{ flexDirection: 'row', alignSelf: 'stretch' }}>
          <Pressable
            style={{
              flex: 1,
              paddingVertical: 13,
              borderRadius: 14,
              borderWidth: 1,
              borderColor: isDark ? palette.line('#334155') : palette.line('#E2E8F0'),
              alignItems: 'center',
            }}
            onPress={() => {
              Haptics.light();
              pop(false);
            }}
          >
            <Text style={{ fontSize: 14, fontWeight: '600', color: secondaryTextColor }}>Cancel</Text>
          </Pressable>
          <View style={{ width: 12 }} />
          <Pressable
            style={{ flex: 1, paddingVertical: 13, borderRadius: 14, backgroundColor: AppColors.primary, alignItems: 'center' }}
            onPress={() => {
              Haptics.light();
              pop(true);
            }}
          >
            <Text style={{ fontSize: 14, fontWeight: '700', color: Colors.white }}>{confirmLabel}</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}
