import type { TextStyle } from 'react-native';
import type { AppThemeData } from '../../presentation/branding/app_theme';
import { Colors, withAlpha } from '../../presentation/branding/app_colors';
import { AppColors } from './app_colors';
import { AppTextStyles } from './app_text_styles';

const _borderRadius = 16.0;
const _buttonBorderRadius = 30.0;
const _buttonHeight = 56.0;
// RN: the family is Poppins everywhere (ui/Text), not ManropeVariable.

/** Flutter ThemeData, as plain data. Screens read the live theme via `useAppTheme()`. */
export interface RestaurantThemeData extends AppThemeData {
  outlinedButton: { foregroundColor: string; borderColor: string; borderWidth: number; height: number; radius: number };
  textButton: { foregroundColor: string; textStyle: TextStyle };
  progressIndicatorColor: string;
  cardElevation: number;
  cardShadowColor: string;
  bottomNavigationBar: { backgroundColor: string; selectedItemColor: string; unselectedItemColor: string; elevation: number };
  chip: { backgroundColor: string; labelStyle: TextStyle; paddingHorizontal: number; paddingVertical: number; radius: number };
  snackBar: { backgroundColor: string; contentTextStyle: TextStyle; radius: number; elevation: number; insetPadding: number };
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

function build(dark: boolean): RestaurantThemeData {
  const bg = dark ? AppColors.backgroundDark : AppColors.backgroundLight;
  const surface = dark ? AppColors.surfaceDark : AppColors.surfaceLight;
  const variant = dark ? AppColors.surfaceVariantDark : AppColors.surfaceVariantLight;
  const ink = dark ? AppColors.textPrimaryDark : AppColors.textPrimaryLight;
  const muted = dark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight;
  return {
    isDark: dark,
    brightness: dark ? 'dark' : 'light',
    scaffoldBackgroundColor: bg,
    primaryColor: AppColors.primary,
    cardColor: surface,
    dividerColor: dark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.12)',
    canvasColor: surface,
    hintColor: dark ? 'rgba(255,255,255,0.6)' : 'rgba(0,0,0,0.6)',
    colorScheme: {
      primary: AppColors.primary,
      secondary: AppColors.primaryLight,
      surface,
      error: AppColors.error,
      onPrimary: Colors.white,
      onSurface: ink,
      outline: dark ? '#938F99' : '#79747E',
      surfaceContainerHighest: dark ? '#36343B' : '#E6E0E9',
    },
    textTheme: textTheme(ink),
    appBar: dark
      ? { backgroundColor: 'transparent', foregroundColor: Colors.white, titleStyle: { color: Colors.white, fontSize: 18, fontWeight: '600' } }
      : { backgroundColor: AppColors.surfaceLight, foregroundColor: ink, titleStyle: { color: ink, fontSize: 18, fontWeight: '600' } },
    input: {
      fillColor: variant,
      borderColor: 'transparent',
      focusedBorderColor: AppColors.primary,
      errorBorderColor: AppColors.error,
      radius: _buttonBorderRadius,
      paddingHorizontal: 24,
      paddingVertical: 18,
      hintColor: muted,
    },
    card: { color: surface, borderColor: 'transparent', borderWidth: 0, radius: _borderRadius },
    button: {
      backgroundColor: AppColors.primary,
      foregroundColor: Colors.white,
      height: _buttonHeight,
      radius: _buttonBorderRadius,
      textStyle: AppTextStyles.button,
    },
    outlinedButton: {
      foregroundColor: AppColors.primary,
      borderColor: AppColors.primary,
      borderWidth: 2,
      height: _buttonHeight,
      radius: _buttonBorderRadius,
    },
    textButton: { foregroundColor: AppColors.primary, textStyle: AppTextStyles.button },
    progressIndicatorColor: AppColors.primary,
    cardElevation: dark ? 0 : 2,
    cardShadowColor: withAlpha(Colors.black, 0.05),
    bottomNavigationBar: {
      backgroundColor: dark ? AppColors.backgroundDark : AppColors.surfaceLight,
      selectedItemColor: AppColors.primary,
      unselectedItemColor: muted,
      elevation: 8,
    },
    chip: {
      backgroundColor: variant,
      labelStyle: { ...AppTextStyles.bodySmall, color: ink },
      paddingHorizontal: 12,
      paddingVertical: 8,
      radius: _buttonBorderRadius,
    },
    snackBar: {
      backgroundColor: dark ? '#2C2C2C' : '#1E1E1E',
      contentTextStyle: { fontSize: 14, fontWeight: '600', color: Colors.white },
      radius: 16,
      elevation: 6,
      insetPadding: 16,
    },
  };
}

export const lightTheme: RestaurantThemeData = build(false);

// ==================== DARK THEME ====================
export const darkTheme: RestaurantThemeData = build(true);
