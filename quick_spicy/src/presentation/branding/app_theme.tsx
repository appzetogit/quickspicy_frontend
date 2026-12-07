/**
 * Port of app_theme.dart. Flutter's `Theme.of(context)` → `useAppTheme()`.
 *
 *   Theme.of(context).brightness == Brightness.dark   → theme.isDark
 *   Theme.of(context).scaffoldBackgroundColor         → theme.scaffoldBackgroundColor
 *   Theme.of(context).colorScheme.primary             → theme.colorScheme.primary
 *   Theme.of(context).textTheme.bodyMedium            → theme.textTheme.bodyMedium
 *   Theme.of(context).cardColor                       → theme.cardColor
 *   Theme.of(context).dividerColor                    → theme.dividerColor
 *
 * `Theme(data: buildLightTheme(), child: X)` → `<ForceLightTheme>{X}</ForceLightTheme>`.
 */
import React, { createContext, useContext } from 'react';
import { useColorScheme, type TextStyle } from 'react-native';
import { AppColors } from './app_colors';
import { AppTextStyles } from './app_text_styles';
import { themeProvider } from './theme_provider';
import { themeColorProvider } from './theme_color_provider';
import { useWatch } from '../../core/state/riverpod';

export const BORDER_RADIUS = 22;
export const BUTTON_BORDER_RADIUS = 24;
export const BUTTON_HEIGHT = 56;

export interface AppThemeData {
  isDark: boolean;
  brightness: 'light' | 'dark';
  scaffoldBackgroundColor: string;
  primaryColor: string;
  cardColor: string;
  dividerColor: string;
  canvasColor: string;
  hintColor: string;
  colorScheme: {
    primary: string;
    secondary: string;
    surface: string;
    error: string;
    onPrimary: string;
    onSurface: string;
    outline: string;
    surfaceContainerHighest: string;
  };
  textTheme: Record<
    | 'displayLarge'
    | 'displayMedium'
    | 'displaySmall'
    | 'headlineLarge'
    | 'headlineMedium'
    | 'headlineSmall'
    | 'titleLarge'
    | 'titleMedium'
    | 'titleSmall'
    | 'bodyLarge'
    | 'bodyMedium'
    | 'bodySmall'
    | 'labelLarge'
    | 'labelMedium'
    | 'labelSmall',
    TextStyle
  >;
  appBar: { backgroundColor: string; foregroundColor: string; titleStyle: TextStyle };
  input: {
    fillColor: string;
    borderColor: string;
    focusedBorderColor: string;
    errorBorderColor: string;
    radius: number;
    paddingHorizontal: number;
    paddingVertical: number;
    hintColor: string;
  };
  card: { color: string; borderColor: string; borderWidth: number; radius: number };
  button: { backgroundColor: string; foregroundColor: string; height: number; radius: number; textStyle: TextStyle };
}

function textTheme(color: string): AppThemeData['textTheme'] {
  const c = (s: TextStyle): TextStyle => ({ ...s, color });
  return {
    displayLarge: c(AppTextStyles.h1),
    displayMedium: c(AppTextStyles.h2),
    displaySmall: c(AppTextStyles.h3),
    headlineLarge: c({ fontSize: 32, fontWeight: '400' }),
    headlineMedium: c(AppTextStyles.h4),
    headlineSmall: c({ fontSize: 24, fontWeight: '400' }),
    titleLarge: c({ fontSize: 22, fontWeight: '400' }),
    titleMedium: c({ fontSize: 16, fontWeight: '500', letterSpacing: 0.15 }),
    titleSmall: c({ fontSize: 14, fontWeight: '500', letterSpacing: 0.1 }),
    bodyLarge: c(AppTextStyles.bodyLarge),
    bodyMedium: c(AppTextStyles.bodyMedium),
    bodySmall: c(AppTextStyles.bodySmall),
    labelLarge: c(AppTextStyles.button),
    labelMedium: c({ fontSize: 12, fontWeight: '500', letterSpacing: 0.5 }),
    labelSmall: c({ fontSize: 11, fontWeight: '500', letterSpacing: 0.5 }),
  };
}

export function buildLightTheme(): AppThemeData {
  return {
    isDark: false,
    brightness: 'light',
    scaffoldBackgroundColor: AppColors.backgroundLight,
    primaryColor: AppColors.primary,
    cardColor: AppColors.cardLight,
    dividerColor: 'rgba(0,0,0,0.12)',
    canvasColor: AppColors.surfaceLight,
    hintColor: 'rgba(0,0,0,0.6)',
    colorScheme: {
      primary: AppColors.primary,
      secondary: AppColors.primaryButton,
      surface: AppColors.surfaceLight,
      error: AppColors.error,
      onPrimary: '#FFFFFF',
      onSurface: AppColors.textPrimaryLight,
      outline: '#79747E',
      surfaceContainerHighest: '#E6E0E9',
    },
    textTheme: textTheme(AppColors.textPrimaryLight),
    appBar: {
      backgroundColor: 'transparent',
      foregroundColor: AppColors.textPrimaryLight,
      titleStyle: { color: AppColors.textPrimaryLight, fontSize: 18, fontWeight: '600' },
    },
    input: {
      fillColor: AppColors.surfaceLight,
      borderColor: AppColors.borderLight,
      focusedBorderColor: AppColors.primary,
      errorBorderColor: AppColors.error,
      radius: 18,
      paddingHorizontal: 20,
      paddingVertical: 18,
      hintColor: AppColors.textSecondaryLight,
    },
    card: { color: AppColors.cardLight, borderColor: AppColors.borderLight, borderWidth: 0.5, radius: BORDER_RADIUS },
    button: {
      backgroundColor: AppColors.primaryButton,
      foregroundColor: '#FFFFFF',
      height: BUTTON_HEIGHT,
      radius: BUTTON_BORDER_RADIUS,
      textStyle: AppTextStyles.button,
    },
  };
}

export function buildDarkTheme(): AppThemeData {
  return {
    isDark: true,
    brightness: 'dark',
    scaffoldBackgroundColor: AppColors.backgroundDark,
    primaryColor: AppColors.primary,
    cardColor: AppColors.cardDark,
    dividerColor: 'rgba(255,255,255,0.12)',
    canvasColor: AppColors.surfaceDark,
    hintColor: 'rgba(255,255,255,0.6)',
    colorScheme: {
      primary: AppColors.primary,
      secondary: AppColors.primaryButton,
      surface: AppColors.surfaceDark,
      error: AppColors.error,
      onPrimary: '#FFFFFF',
      onSurface: AppColors.textPrimaryDark,
      outline: '#938F99',
      surfaceContainerHighest: '#36343B',
    },
    textTheme: textTheme(AppColors.textPrimaryDark),
    appBar: {
      backgroundColor: 'transparent',
      foregroundColor: '#FFFFFF',
      titleStyle: { color: '#FFFFFF', fontSize: 18, fontWeight: '600' },
    },
    input: {
      fillColor: AppColors.surfaceDark,
      borderColor: AppColors.borderDark,
      focusedBorderColor: AppColors.primary,
      errorBorderColor: AppColors.error,
      radius: 18,
      paddingHorizontal: 20,
      paddingVertical: 18,
      hintColor: AppColors.textSecondaryDark,
    },
    card: { color: AppColors.cardDark, borderColor: AppColors.borderDark, borderWidth: 1, radius: BORDER_RADIUS },
    button: {
      backgroundColor: AppColors.primaryButton,
      foregroundColor: '#FFFFFF',
      height: BUTTON_HEIGHT,
      radius: BUTTON_BORDER_RADIUS,
      textStyle: AppTextStyles.button,
    },
  };
}

const ForcedTheme = createContext<'light' | 'dark' | null>(null);

/** `Theme(data: buildLightTheme(), child: ...)`. */
export function ForceLightTheme({ children }: { children: React.ReactNode }) {
  return <ForcedTheme.Provider value="light">{children}</ForcedTheme.Provider>;
}

/** Resolves ThemeMode (light / dark / system) to a brightness. */
export function useIsDarkMode(): boolean {
  const forced = useContext(ForcedTheme);
  const mode = useWatch(themeProvider);
  const system = useColorScheme();
  // Re-render on theme color changes too, so AppColors.primary reads are fresh.
  useWatch(themeColorProvider);
  if (forced) return forced === 'dark';
  if (mode === 'dark') return true;
  if (mode === 'light') return false;
  return system === 'dark';
}

/** `Theme.of(context)`. */
export function useAppTheme(): AppThemeData {
  const dark = useIsDarkMode();
  return dark ? buildDarkTheme() : buildLightTheme();
}
