/**
 * Port of core/theme/app_colors.dart.
 *
 * The single source of truth for every colour in the app.
 *
 * Nothing outside this file should write a raw colour. Screens read either the
 * semantic getters here (via [AppColors.of] / [useAppPalette]) or, for anything
 * the framework already themes, `useAppTheme()`.
 *
 * The brand colour is QuickSpicy Deep Orange (#E64100). Green is a **status**
 * colour only — online, success, approved, completed, available — and must
 * never be used as a brand accent.
 */
import { Appearance } from 'react-native';
import { read } from '../state/riverpod';
import { themeProvider } from '../../presentation/branding/theme_provider';
import { useIsDarkMode } from '../../presentation/branding/app_theme';

interface _PaletteFields {
  isDark: boolean;
  background: string;
  surface: string;
  surfaceVariant: string;
  textPrimary: string;
  textSecondary: string;
  border: string;
}

/** Brightness-resolved colours, so a screen writes `c.textPrimary` instead of
 * repeating `isDark ? … : …` at every call site. */
export class AppPalette {
  readonly isDark: boolean;
  readonly background: string;
  readonly surface: string;
  readonly surfaceVariant: string;
  readonly textPrimary: string;
  readonly textSecondary: string;
  readonly border: string;

  private constructor(p: _PaletteFields) {
    this.isDark = p.isDark;
    this.background = p.background;
    this.surface = p.surface;
    this.surfaceVariant = p.surfaceVariant;
    this.textPrimary = p.textPrimary;
    this.textSecondary = p.textSecondary;
    this.border = p.border;
  }

  static light(): AppPalette {
    return _light;
  }

  static dark(): AppPalette {
    return _dark;
  }

  /** Backdrop shown behind the map before a GPS fix arrives. */
  get mapPlaceholder(): string {
    return this.isDark ? AppColors.mapPlaceholderDark : AppColors.mapPlaceholderLight;
  }

  /** @internal */
  static _create(p: _PaletteFields): AppPalette {
    return new AppPalette(p);
  }
}

export class AppColors {
  private constructor() {}

  // ---------------------------------------------------------------- brand
  static readonly primary = '#E64100';
  static readonly primaryLight = '#FFEDE5';
  static readonly primaryDark = '#B33300';

  /** Text/icon color on top of [primary] (White on Deep Orange). */
  static readonly onPrimary = '#FFFFFF';

  // ---------------------------------------------------------- light theme
  static readonly lightBackground = '#F8F9FA';
  static readonly lightSurface = '#FFFFFF';
  static readonly lightSurfaceVariant = '#F3F4F6';
  static readonly lightTextPrimary = '#181C2E';
  static readonly lightTextSecondary = '#6B7280';
  static readonly lightBorder = '#E5E7EB';

  // ----------------------------------------------------------- dark theme
  static readonly darkBackground = '#121223';
  static readonly darkSurface = '#1E1E2E';
  static readonly darkSurfaceVariant = '#2A2A3C';
  static readonly darkTextPrimary = '#FFFFFF';
  static readonly darkTextSecondary = '#A0A0B2';
  static readonly darkBorder = '#32324A';

  // --------------------------------------------------------------- status
  static readonly success = '#2FB457';
  static readonly successBg = '#E6F4EA';
  static readonly successText = '#1E8E3E';

  static readonly warning = '#F59E0B';

  static readonly pendingBg = '#FFF8E7';
  static readonly pendingText = '#D97706';

  static readonly error = '#E04444';
  static readonly errorBg = '#FCE8E6';
  static readonly errorText = '#D93025';

  static readonly rating = '#FFC529';

  /** Rider is online / available / sharing location. */
  static readonly online = AppColors.success;

  /** Rider is offline. Deliberately neutral, not red — offline is a normal
   * state, not a fault. */
  static readonly offline = '#9CA3AF';

  // ---------------------------------------------------------------- misc
  /** Fill for dark pill buttons (navigate / call / chat) that must read as
   * secondary next to a primary action. */
  static readonly lightNeutralDark = '#1C1C1E';

  /** Map placeholder backdrops, shown before the first GPS fix. */
  static readonly mapPlaceholderLight = '#E8F2ED';
  static readonly mapPlaceholderDark = '#242F3E';

  /**
   * Resolves the light or dark palette. `AppColors.of(context)` in Dart; the
   * BuildContext is dropped, so pass the brightness, or omit it to resolve the
   * current theme mode. In components prefer [useAppPalette], which re-renders
   * on a theme change.
   */
  static of(isDark?: boolean): AppPalette {
    const dark = isDark ?? _currentIsDark();
    return dark ? AppPalette.dark() : AppPalette.light();
  }
}

const _light = AppPalette._create({
  isDark: false,
  background: AppColors.lightBackground,
  surface: AppColors.lightSurface,
  surfaceVariant: AppColors.lightSurfaceVariant,
  textPrimary: AppColors.lightTextPrimary,
  textSecondary: AppColors.lightTextSecondary,
  border: AppColors.lightBorder,
});

const _dark = AppPalette._create({
  isDark: true,
  background: AppColors.darkBackground,
  surface: AppColors.darkSurface,
  surfaceVariant: AppColors.darkSurfaceVariant,
  textPrimary: AppColors.darkTextPrimary,
  textSecondary: AppColors.darkTextSecondary,
  border: AppColors.darkBorder,
});

function _currentIsDark(): boolean {
  const mode = read(themeProvider);
  if (mode === 'dark') return true;
  if (mode === 'light') return false;
  return Appearance.getColorScheme() === 'dark';
}

/** `AppColors.of(context)` inside a component. */
export function useAppPalette(): AppPalette {
  return AppColors.of(useIsDarkMode());
}
