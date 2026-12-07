/**
 * Drop-in for Flutter's `Text` with the app's Poppins text theme applied.
 *
 * ALWAYS import Text / TextInput from here, never from 'react-native', so that
 * the font family follows fontWeight (Poppins ships one family per weight),
 * the default style matches Flutter's bodyMedium (14, theme text color), and
 * the system font scale is clamped to 1.2 like the Flutter app.
 */
import React, { forwardRef } from 'react';
import {
  StyleSheet,
  Text as RNText,
  TextInput as RNTextInput,
  type TextInputProps,
  type TextProps,
  type TextStyle,
} from 'react-native';
import { useAppTheme } from '../presentation/branding/app_theme';

export const MAX_FONT_SCALE = 1.2;

const FAMILY: Record<string, string> = {
  '100': 'Poppins_100Thin',
  '200': 'Poppins_200ExtraLight',
  '300': 'Poppins_300Light',
  '400': 'Poppins_400Regular',
  '500': 'Poppins_500Medium',
  '600': 'Poppins_600SemiBold',
  '700': 'Poppins_700Bold',
  '800': 'Poppins_800ExtraBold',
  '900': 'Poppins_900Black',
};

function weightKey(w: TextStyle['fontWeight']): string {
  if (w === undefined || w === null) return '400';
  if (w === 'normal') return '400';
  if (w === 'bold') return '700';
  return String(w);
}

/** Resolves a flattened style to one with the right Poppins family. */
export function poppins(style: TextStyle): TextStyle {
  if (style.fontFamily && !style.fontFamily.startsWith('Poppins')) return style;
  const fam = FAMILY[weightKey(style.fontWeight)] ?? FAMILY['400'];
  // Android ignores fontWeight with custom families, so the family carries it.
  return { ...style, fontFamily: fam, fontWeight: undefined };
}

export const Text = forwardRef<RNText, TextProps>(function Text({ style, ...rest }, ref) {
  const theme = useAppTheme();
  const flat = StyleSheet.flatten([theme.textTheme.bodyMedium, style]) ?? {};
  return <RNText ref={ref} maxFontSizeMultiplier={MAX_FONT_SCALE} {...rest} style={poppins(flat)} />;
});

export const TextInput = forwardRef<RNTextInput, TextInputProps>(function TextInput({ style, ...rest }, ref) {
  const theme = useAppTheme();
  const flat = StyleSheet.flatten([theme.textTheme.bodyLarge, style]) ?? {};
  return (
    <RNTextInput
      ref={ref}
      maxFontSizeMultiplier={MAX_FONT_SCALE}
      placeholderTextColor={theme.input.hintColor}
      selectionColor={theme.colorScheme.primary}
      {...rest}
      style={poppins(flat)}
    />
  );
});
