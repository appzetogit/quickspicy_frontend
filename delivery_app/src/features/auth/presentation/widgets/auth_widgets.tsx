import React from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { Text } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { h, r, sp, w } from '../../../../ui/screen_util';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { AppColors } from '../../../../core/theme/app_colors';

export interface AuthPrimaryButtonProps {
  label: string;
  onPressed: (() => void) | null | undefined;
  isLoading?: boolean;
  icon?: React.ReactNode;
}

export function AuthPrimaryButton({ label, onPressed, isLoading = false, icon }: AuthPrimaryButtonProps) {
  const enabled = !isLoading && onPressed != null;
  return (
    <Pressable
      onPress={enabled ? onPressed! : undefined}
      disabled={!enabled}
      style={{
        width: '100%',
        height: h(54),
        borderRadius: r(14),
        backgroundColor: enabled ? AppColors.primary : withAlpha(AppColors.primary, 0.6),
        paddingHorizontal: 24,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {isLoading ? (
        <ActivityIndicator color={Colors.white} style={{ width: w(22), height: w(22) }} />
      ) : (
        <View style={{ alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }}>
            {icon != null && (
              <>
                {icon}
                <View style={{ width: w(8) }} />
              </>
            )}
            <Text style={{ fontSize: sp(16), fontWeight: 'bold', color: AppColors.onPrimary }}>{label}</Text>
          </View>
          <View
            style={{
              position: 'absolute',
              right: 0,
              padding: w(4),
              backgroundColor: Colors.white,
              borderRadius: 999,
            }}
          >
            <Icon name="arrow_forward" color={AppColors.primary} size={sp(20)} />
          </View>
        </View>
      )}
    </Pressable>
  );
}

/**
 * Flutter `InputDecoration` for the auth text fields, as plain values the
 * caller applies to a `TextInput` (border colour switches on focus/error).
 * `BuildContext` → `isDark` (the only thing it read from the theme).
 */
export interface AuthInputDecoration {
  labelText: string | null;
  hintText: string | null;
  prefixIcon: React.ReactNode | null;
  prefix: React.ReactNode | null;
  filled: boolean;
  fillColor: string;
  contentPadding: { paddingHorizontal: number; paddingVertical: number };
  borderRadius: number;
  borderColor: string;
  borderWidth: number;
  focusedBorderColor: string;
  focusedBorderWidth: number;
  errorBorderColor: string;
}

export function authInputDecoration(
  isDark: boolean,
  {
    label,
    hint,
    prefixIcon,
    prefix,
  }: { label: string; hint?: string | null; prefixIcon?: React.ReactNode; prefix?: React.ReactNode },
): AuthInputDecoration {
  const fillColor = isDark ? AppColors.darkSurface : Colors.white;
  return {
    labelText: label,
    hintText: hint ?? null,
    prefixIcon: prefixIcon ?? null,
    prefix: prefix ?? null,
    filled: true,
    fillColor,
    contentPadding: { paddingHorizontal: w(16), paddingVertical: h(14) },
    borderRadius: r(14),
    borderColor: withAlpha(Colors.grey, 0.3),
    borderWidth: 1,
    focusedBorderColor: AppColors.primary,
    focusedBorderWidth: 1.6,
    errorBorderColor: AppColors.error,
  };
}

export function AuthSectionTitle({ text }: { text: string }) {
  return (
    <View style={{ paddingBottom: h(12), paddingTop: h(8) }}>
      <Text style={{ fontSize: sp(15), fontWeight: '700' }}>{text}</Text>
    </View>
  );
}
