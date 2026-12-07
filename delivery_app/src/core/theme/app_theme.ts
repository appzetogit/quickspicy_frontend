/**
 * Port of core/theme/app_theme.dart.
 *
 * Builds the light and dark theme data from [AppColors]. Both themes are
 * defined here in full so a screen can lean on the theme for buttons, cards,
 * inputs and text instead of re-declaring the same decoration inline.
 *
 * RN: there is no ThemeData; this is the same data as plain style objects.
 * main.tsx feeds `colorScheme` / `scaffoldBackgroundColor` to the navigation
 * theme and status bar, and screens may spread e.g. `elevatedButtonTheme`.
 */
import type { TextStyle } from 'react-native';
import { AppColors, AppPalette } from './app_colors';
import { withAlpha, Colors } from '../../presentation/branding/app_colors';

/** Poppins everywhere (Flutter: AppConstants.appFontFamily); `src/ui/Text` picks the weight's face. */
const appFontFamily = 'Poppins';

type Brightness = 'light' | 'dark';

export interface DeliveryColorScheme {
  brightness: Brightness;
  primary: string;
  onPrimary: string;
  primaryContainer: string;
  onPrimaryContainer: string;
  secondary: string;
  onSecondary: string;
  surface: string;
  onSurface: string;
  surfaceContainerHighest: string;
  onSurfaceVariant: string;
  error: string;
  onError: string;
  errorContainer: string;
  onErrorContainer: string;
  outline: string;
  outlineVariant: string;
}

interface ButtonTheme {
  backgroundColor?: string;
  foregroundColor: string;
  disabledBackgroundColor?: string;
  disabledForegroundColor?: string;
  borderColor?: string;
  borderWidth?: number;
  elevation?: number;
  minHeight?: number;
  textStyle: TextStyle;
  borderRadius?: number;
}

interface InputBorder {
  borderRadius: number;
  borderColor: string;
  borderWidth: number;
}

export interface ThemeData {
  useMaterial3: boolean;
  brightness: Brightness;
  fontFamily: string;
  colorScheme: DeliveryColorScheme;
  primaryColor: string;
  scaffoldBackgroundColor: string;
  canvasColor: string;
  cardColor: string;
  dividerColor: string;
  appBarTheme: {
    backgroundColor: string;
    surfaceTintColor: string;
    foregroundColor: string;
    elevation: number;
    centerTitle: boolean;
    iconColor: string;
    titleTextStyle: TextStyle;
  };
  cardTheme: { color: string; surfaceTintColor: string; elevation: number; margin: number; borderRadius: number };
  elevatedButtonTheme: ButtonTheme;
  outlinedButtonTheme: ButtonTheme;
  textButtonTheme: ButtonTheme;
  inputDecorationTheme: {
    filled: boolean;
    fillColor: string;
    hintStyle: TextStyle;
    labelStyle: TextStyle;
    contentPadding: { horizontal: number; vertical: number };
    border: InputBorder;
    enabledBorder: InputBorder;
    focusedBorder: InputBorder;
    errorBorder: InputBorder;
    focusedErrorBorder: InputBorder;
  };
  switchTheme: {
    thumbColor: (selected: boolean) => string;
    trackColor: (selected: boolean) => string;
    trackOutlineColor: string;
  };
  chipTheme: {
    backgroundColor: string;
    selectedColor: string;
    labelStyle: TextStyle;
    borderColor: string;
    borderRadius: number;
  };
  dialogTheme: {
    backgroundColor: string;
    surfaceTintColor: string;
    elevation: number;
    borderRadius: number;
    titleTextStyle: TextStyle;
    contentTextStyle: TextStyle;
  };
  bottomSheetTheme: {
    backgroundColor: string;
    surfaceTintColor: string;
    modalBackgroundColor: string;
    topBorderRadius: number;
  };
  snackBarTheme: {
    floating: boolean;
    backgroundColor: string;
    contentTextStyle: TextStyle;
    borderRadius: number;
  };
  bottomNavigationBarTheme: { backgroundColor: string; selectedItemColor: string; unselectedItemColor: string };
  progressIndicatorTheme: { color: string };
  iconTheme: { color: string };
  listTileTheme: { iconColor: string; textColor: string };
  textTheme: Record<
    | 'displayLarge'
    | 'headlineMedium'
    | 'titleLarge'
    | 'titleMedium'
    | 'titleSmall'
    | 'bodyLarge'
    | 'bodyMedium'
    | 'bodySmall'
    | 'labelLarge'
    | 'labelSmall',
    TextStyle
  >;
}

export class AppTheme {
  private constructor() {}

  /** Corner radius used by cards, sheets and large buttons. */
  static readonly radiusLarge = 20;

  /** Corner radius for buttons, chips and inputs. */
  static readonly radiusMedium = 16;

  static get lightTheme(): ThemeData {
    return AppTheme._build(AppPalette.light());
  }

  static get darkTheme(): ThemeData {
    return AppTheme._build(AppPalette.dark());
  }

  private static _build(c: AppPalette): ThemeData {
    const brightness: Brightness = c.isDark ? 'dark' : 'light';
    const radiusLarge = AppTheme.radiusLarge;
    const radiusMedium = AppTheme.radiusMedium;

    const colorScheme: DeliveryColorScheme = {
      brightness,
      primary: AppColors.primary,
      onPrimary: AppColors.onPrimary,
      primaryContainer: AppColors.primaryLight,
      onPrimaryContainer: AppColors.onPrimary,
      secondary: AppColors.primaryDark,
      onSecondary: AppColors.onPrimary,
      surface: c.surface,
      onSurface: c.textPrimary,
      surfaceContainerHighest: c.surfaceVariant,
      onSurfaceVariant: c.textSecondary,
      error: AppColors.error,
      onError: Colors.white,
      errorContainer: AppColors.errorBg,
      onErrorContainer: AppColors.errorText,
      outline: c.border,
      outlineVariant: c.border,
    };

    return {
      useMaterial3: true,
      brightness,
      fontFamily: appFontFamily,
      colorScheme,
      primaryColor: AppColors.primary,
      scaffoldBackgroundColor: c.background,
      canvasColor: c.background,
      cardColor: c.surface,
      dividerColor: c.border,

      appBarTheme: {
        backgroundColor: c.background,
        surfaceTintColor: Colors.transparent,
        foregroundColor: c.textPrimary,
        elevation: 0,
        centerTitle: false,
        iconColor: c.textPrimary,
        titleTextStyle: { color: c.textPrimary, fontSize: 18, fontWeight: '800' },
      },

      cardTheme: {
        color: c.surface,
        surfaceTintColor: Colors.transparent,
        elevation: 0,
        margin: 0,
        borderRadius: radiusLarge,
      },

      // Primary actions use the brand color with white text.
      elevatedButtonTheme: {
        backgroundColor: AppColors.primary,
        foregroundColor: AppColors.onPrimary,
        disabledBackgroundColor: withAlpha(AppColors.primary, 0.45),
        disabledForegroundColor: withAlpha(AppColors.onPrimary, 0.55),
        elevation: 0,
        // Large touch target: this app is used one-handed, mid-delivery.
        // Not full width: full-width buttons get width from parents.
        minHeight: 52,
        textStyle: { fontSize: 15, fontWeight: '800' },
        borderRadius: radiusMedium,
      },

      outlinedButtonTheme: {
        foregroundColor: c.textPrimary,
        borderColor: c.border,
        borderWidth: 1.5,
        minHeight: 52,
        textStyle: { fontSize: 15, fontWeight: '700' },
        borderRadius: radiusMedium,
      },

      textButtonTheme: {
        foregroundColor: AppColors.primaryDark,
        textStyle: { fontWeight: '700' },
      },

      inputDecorationTheme: {
        filled: true,
        fillColor: c.surfaceVariant,
        hintStyle: { color: c.textSecondary, fontSize: 14 },
        labelStyle: { color: c.textSecondary },
        contentPadding: { horizontal: 16, vertical: 14 },
        border: { borderRadius: radiusMedium, borderColor: c.border, borderWidth: 1 },
        enabledBorder: { borderRadius: radiusMedium, borderColor: c.border, borderWidth: 1 },
        focusedBorder: { borderRadius: radiusMedium, borderColor: AppColors.primary, borderWidth: 1.6 },
        errorBorder: { borderRadius: radiusMedium, borderColor: AppColors.error, borderWidth: 1 },
        focusedErrorBorder: { borderRadius: radiusMedium, borderColor: AppColors.error, borderWidth: 1.6 },
      },

      switchTheme: {
        thumbColor: (selected) => (selected ? Colors.white : c.surface),
        trackColor: (selected) => (selected ? AppColors.success : AppColors.offline),
        trackOutlineColor: Colors.transparent,
      },

      chipTheme: {
        backgroundColor: c.surfaceVariant,
        selectedColor: AppColors.primaryLight,
        labelStyle: { color: c.textPrimary, fontWeight: '600' },
        borderColor: c.border,
        borderRadius: radiusMedium,
      },

      dialogTheme: {
        backgroundColor: c.surface,
        surfaceTintColor: Colors.transparent,
        elevation: 8,
        borderRadius: 28,
        titleTextStyle: { color: c.textPrimary, fontSize: 20, fontWeight: '900' },
        contentTextStyle: { color: c.textSecondary, fontSize: 14, lineHeight: 14 * 1.4 },
      },

      bottomSheetTheme: {
        backgroundColor: c.surface,
        surfaceTintColor: Colors.transparent,
        modalBackgroundColor: c.surface,
        topBorderRadius: 28,
      },

      snackBarTheme: {
        floating: true,
        backgroundColor: c.isDark ? AppColors.darkSurfaceVariant : AppColors.lightTextPrimary,
        contentTextStyle: { color: Colors.white, fontSize: 13, fontWeight: '600' },
        borderRadius: radiusMedium,
      },

      bottomNavigationBarTheme: {
        backgroundColor: c.surface,
        selectedItemColor: AppColors.primaryDark,
        unselectedItemColor: c.textSecondary,
      },

      progressIndicatorTheme: { color: AppColors.primary },

      iconTheme: { color: c.textPrimary },

      listTileTheme: { iconColor: c.textSecondary, textColor: c.textPrimary },

      textTheme: AppTheme._textTheme(c),
    };
  }

  private static _textTheme(c: AppPalette): ThemeData['textTheme'] {
    const primary: TextStyle = { color: c.textPrimary };
    const secondary: TextStyle = { color: c.textSecondary };
    return {
      displayLarge: { ...primary, fontSize: 32, fontWeight: '900' },
      headlineMedium: { ...primary, fontSize: 24, fontWeight: '800' },
      titleLarge: { ...primary, fontSize: 20, fontWeight: '800' },
      titleMedium: { ...primary, fontSize: 16, fontWeight: '700' },
      titleSmall: { ...primary, fontSize: 14, fontWeight: '700' },
      bodyLarge: { ...primary, fontSize: 15 },
      bodyMedium: { ...primary, fontSize: 14 },
      bodySmall: { ...secondary, fontSize: 12 },
      labelLarge: { ...primary, fontSize: 14, fontWeight: '700' },
      labelSmall: { ...secondary, fontSize: 11, fontWeight: '600' },
    };
  }
}

