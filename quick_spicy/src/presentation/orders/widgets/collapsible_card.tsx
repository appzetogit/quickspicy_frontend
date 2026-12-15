import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Haptics } from '../../../core/utils/haptics';
import { Icon } from '../../../ui/Icon';
import { Text } from '../../../ui/Text';
import { AppColors } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';

/** A one-line section on the order page that opens on tap. Starts closed. */
export function CollapsibleCard({
  icon,
  title,
  summary,
  trailing,
  children,
}: {
  icon: string;
  title: string;
  /** What the section says while closed. */
  summary?: string;
  trailing?: string;
  children: React.ReactNode;
}) {
  const isDark = useAppTheme().isDark;
  const [open, setOpen] = useState(false);
  const ink = isDark ? AppColors.textPrimaryDark : AppColors.textPrimaryLight;
  const muted = isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight;

  return (
    <View
      style={{
        marginHorizontal: 16,
        marginTop: 10,
        borderRadius: 14,
        overflow: 'hidden',
        backgroundColor: isDark ? AppColors.surfaceDark : AppColors.surfaceLight,
      }}
    >
      <Pressable
        onPress={() => {
          Haptics.light();
          setOpen(!open);
        }}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={{ minHeight: 52, paddingHorizontal: 14, paddingVertical: 8, flexDirection: 'row', alignItems: 'center' }}
      >
        <Icon name={icon} size={18} color={AppColors.primary} />
        <View style={{ flex: 1, marginHorizontal: 10 }}>
          <Text style={{ color: ink, fontSize: 13, fontWeight: '600' }}>{title}</Text>
          {!open && summary != null && (
            <Text numberOfLines={1} style={{ color: muted, fontSize: 11 }}>
              {summary}
            </Text>
          )}
        </View>
        {trailing != null && <Text style={{ color: ink, fontSize: 13, fontWeight: '700' }}>{trailing}</Text>}
        <Icon name={open ? 'keyboard_arrow_up_rounded' : 'keyboard_arrow_down_rounded'} size={20} color={muted} />
      </Pressable>
      {open && <View style={{ paddingHorizontal: 14, paddingTop: 4, paddingBottom: 14 }}>{children}</View>}
    </View>
  );
}
