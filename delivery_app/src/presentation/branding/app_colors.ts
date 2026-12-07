/**
 * Port of lib/src/presentation/branding/app_colors.dart.
 *
 * Colors are CSS-style strings ('#RRGGBB' / 'rgba(...)') so they drop straight
 * into React Native styles. Flutter's `Color(0xAARRGGBB)` maps to `hex(0xAARRGGBB)`.
 */
import { useAppTheme } from './app_theme';

// ---------------------------------------------------------------------------
// Color helpers (Flutter Color / HSLColor equivalents)
// ---------------------------------------------------------------------------

export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number; // 0..1
}

/** Flutter `Color(0xAARRGGBB)` → 'rgba(...)'. `hex(0xFF03C9BB)`. */
export function hex(argb: number): string {
  const a = ((argb >>> 24) & 0xff) / 255;
  const r = (argb >>> 16) & 0xff;
  const g = (argb >>> 8) & 0xff;
  const b = argb & 0xff;
  return toCss({ r, g, b, a });
}

export function parseColor(color: string): Rgba {
  const c = color.trim();
  if (c === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  if (c.startsWith('#')) {
    let h = c.slice(1);
    if (h.length === 3) h = h.split('').map((x) => x + x).join('');
    if (h.length === 6) h = h + 'ff';
    // CSS #RRGGBBAA
    const n = parseInt(h, 16);
    return { r: (n >>> 24) & 0xff, g: (n >>> 16) & 0xff, b: (n >>> 8) & 0xff, a: (n & 0xff) / 255 };
  }
  const m = c.match(/rgba?\(([^)]+)\)/);
  if (m) {
    const parts = m[1].split(',').map((s) => parseFloat(s.trim()));
    return { r: parts[0], g: parts[1], b: parts[2], a: parts.length > 3 ? parts[3] : 1 };
  }
  const named: Record<string, string> = { white: '#FFFFFF', black: '#000000' };
  if (named[c]) return parseColor(named[c]);
  return { r: 0, g: 0, b: 0, a: 1 };
}

export function toCss({ r, g, b, a }: Rgba): string {
  const R = Math.round(r);
  const G = Math.round(g);
  const B = Math.round(b);
  if (a >= 1) {
    return '#' + [R, G, B].map((x) => x.toString(16).padStart(2, '0')).join('').toUpperCase();
  }
  return `rgba(${R},${G},${B},${+a.toFixed(3)})`;
}

/** Flutter `color.withValues(alpha: a)` / `withOpacity(a)`. */
export function withAlpha(color: string, alpha: number): string {
  const c = parseColor(color);
  return toCss({ ...c, a: Math.max(0, Math.min(1, alpha)) });
}
export const withOpacity = withAlpha;

export interface Hsl {
  h: number; // 0..360
  s: number; // 0..1
  l: number; // 0..1
  a: number;
}

export function toHsl(color: string): Hsl {
  const { r, g, b, a } = parseColor(color);
  const R = r / 255;
  const G = g / 255;
  const B = b / 255;
  const max = Math.max(R, G, B);
  const min = Math.min(R, G, B);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  const d = max - min;
  if (d !== 0) {
    s = d / (1 - Math.abs(2 * l - 1));
    if (max === R) h = 60 * (((G - B) / d) % 6);
    else if (max === G) h = 60 * ((B - R) / d + 2);
    else h = 60 * ((R - G) / d + 4);
  }
  if (h < 0) h += 360;
  return { h, s: Math.min(1, s), l, a };
}

export function fromHsl({ h, s, l, a }: Hsl): string {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return toCss({ r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255, a });
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Flutter `Color.lerp(a, b, t)`. */
export function lerpColor(a: string, b: string, t: number): string {
  const A = parseColor(a);
  const B = parseColor(b);
  return toCss({
    r: A.r + (B.r - A.r) * t,
    g: A.g + (B.g - A.g) * t,
    b: A.b + (B.b - A.b) * t,
    a: A.a + (B.a - A.a) * t,
  });
}

/** Flutter `Color.computeLuminance()`. */
export function computeLuminance(color: string): number {
  const { r, g, b } = parseColor(color);
  const f = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

/** Common Flutter `Colors.*` constants. */
export const Colors = {
  white: '#FFFFFF',
  black: '#000000',
  transparent: 'transparent',
  white70: 'rgba(255,255,255,0.7)',
  white54: 'rgba(255,255,255,0.54)',
  white38: 'rgba(255,255,255,0.38)',
  white24: 'rgba(255,255,255,0.24)',
  white12: 'rgba(255,255,255,0.12)',
  white10: 'rgba(255,255,255,0.1)',
  black87: 'rgba(0,0,0,0.87)',
  black54: 'rgba(0,0,0,0.54)',
  black45: 'rgba(0,0,0,0.45)',
  black38: 'rgba(0,0,0,0.38)',
  black26: 'rgba(0,0,0,0.26)',
  black12: 'rgba(0,0,0,0.12)',
  grey: '#9E9E9E',
  grey50: '#FAFAFA',
  grey100: '#F5F5F5',
  grey200: '#EEEEEE',
  grey300: '#E0E0E0',
  grey400: '#BDBDBD',
  grey500: '#9E9E9E',
  grey600: '#757575',
  grey700: '#616161',
  grey800: '#424242',
  grey900: '#212121',
  red: '#F44336',
  red50: '#FFEBEE',
  red100: '#FFCDD2',
  red400: '#EF5350',
  red600: '#E53935',
  red700: '#D32F2F',
  redAccent: '#FF5252',
  green: '#4CAF50',
  green50: '#E8F5E9',
  green100: '#C8E6C9',
  green600: '#43A047',
  green700: '#388E3C',
  green800: '#2E7D32',
  orange: '#FF9800',
  orange50: '#FFF3E0',
  orange100: '#FFE0B2',
  orange700: '#F57C00',
  orangeAccent: '#FFAB40',
  amber: '#FFC107',
  amber700: '#FFA000',
  blue: '#2196F3',
  blue50: '#E3F2FD',
  blue700: '#1976D2',
  blueGrey: '#607D8B',
  purple: '#9C27B0',
  pink: '#E91E63',
  teal: '#009688',
  yellow: '#FFEB3B',
  deepOrange: '#FF5722',
  indigo: '#3F51B5',
} as const;

// ---------------------------------------------------------------------------
// AppColors
// ---------------------------------------------------------------------------

function shade(lightness: number, saturation: number): string {
  const h = toHsl(AppColors.primary);
  return fromHsl({ h: h.h, s: clamp(saturation, 0, 1), l: lightness, a: 1 });
}

export const AppColors = {
  // ==================== BRAND COLORS ====================
  // Mutable: reassigned by ThemeColorNotifier when the user picks a theme color.
  primary: '#E64100' as string,
  primaryButton: '#E64100' as string,

  // ==================== DERIVED BRAND SHADES ====================
  get primaryLight() {
    return shade(0.62, toHsl(AppColors.primary).s);
  },
  get primaryDeep() {
    return shade(0.42, toHsl(AppColors.primary).s);
  },
  get primaryDeepText() {
    return shade(0.3, clamp(toHsl(AppColors.primary).s * 0.85, 0, 0.9));
  },
  get primaryTint() {
    return shade(0.96, clamp(toHsl(AppColors.primary).s * 0.9, 0, 1));
  },
  get primaryTintStrong() {
    return shade(0.91, clamp(toHsl(AppColors.primary).s * 0.9, 0, 1));
  },
  get primarySoft() {
    return shade(0.8, clamp(toHsl(AppColors.primary).s * 0.9, 0, 1));
  },
  get primaryTintDark() {
    return shade(0.12, clamp(toHsl(AppColors.primary).s * 0.35, 0, 0.45));
  },
  get primaryTintDarkStrong() {
    return shade(0.2, clamp(toHsl(AppColors.primary).s * 0.4, 0, 0.5));
  },
  primaryAlpha(alpha: number) {
    return withAlpha(AppColors.primary, alpha);
  },

  // ==================== DARK THEME COLORS ====================
  backgroundDark: '#121212',
  surfaceDark: '#1B1B1B',
  cardDark: '#242424',
  darkContainer: '#2A2A2A',
  darkBorder: '#3D3D3D',
  textPrimaryDark: '#FFFFFF',
  textSecondaryDark: '#9E9E9E',
  borderDark: '#303030',

  // ==================== LIGHT THEME COLORS ====================
  backgroundLight: '#F7F8FA',
  surfaceLight: '#FFFFFF',
  secondarySurfaceLight: '#F4F5F7',
  lightContainer: '#F9FAFB',
  cardLight: '#FFFFFF',
  lightGreyBg: '#F0F0F0',
  textPrimaryLight: '#121212',
  textDark: '#1E1E1E',
  textSecondaryLight: '#6B7280',
  borderLight: '#E9ECEF',
  borderSubtle: '#E0E0E0',
  borderExtraSubtle: '#EEEEEE',
  dividerLight: '#F1F3F5',
  shadow1: 'rgba(0,0,0,0.078)',
  shadow2: 'rgba(0,0,0,0.039)',

  // ==================== STATUS & ACCENT COLORS ====================
  success: '#39C96B',
  rating: '#FFB01D',
  ratingStar: '#FFC107',
  error: '#FF6464',
  accentPurple: '#5A4099',
  accentPink: '#FF4B72',
  accentBlue: '#4B7BFF',
};

// ---------------------------------------------------------------------------
// AppPalette (BuildContext extension: context.fg / context.bg / context.line)
// ---------------------------------------------------------------------------

export function paletteFg(isDarkMode: boolean, light: string): string {
  if (!isDarkMode) return light;
  const hsl = toHsl(light);
  if (hsl.l >= 0.55) return light;
  const isInk = hsl.s < 0.6 || hsl.l < 0.22;
  if (isInk) {
    return fromHsl({
      h: hsl.h,
      l: clamp(0.98 - hsl.l * 0.6, 0.62, 0.96),
      s: clamp(hsl.s * 0.25, 0, 0.08),
      a: hsl.a,
    });
  }
  return fromHsl({ ...hsl, l: 0.72 });
}

export function paletteBg(isDarkMode: boolean, light: string): string {
  if (!isDarkMode) return light;
  const hsl = toHsl(light);
  if (hsl.l < 0.8) return light;
  if (hsl.s < 0.12 || hsl.l > 0.985) return withAlpha('#1E293B', hsl.a);
  return fromHsl({ h: hsl.h, l: 0.17, s: clamp(hsl.s * 0.55, 0, 0.5), a: hsl.a });
}

export function paletteLine(isDarkMode: boolean, light: string): string {
  if (!isDarkMode) return light;
  const hsl = toHsl(light);
  if (hsl.l < 0.7) return light;
  return fromHsl({ h: hsl.h, l: 0.26, s: clamp(hsl.s * 0.5, 0, 0.35), a: hsl.a });
}

export interface Palette {
  isDarkMode: boolean;
  fg(light: string): string;
  bg(light: string): string;
  line(light: string): string;
}

/** `context.isDarkMode`, `context.fg(c)`, `context.bg(c)`, `context.line(c)`. */
export function usePalette(): Palette {
  const { isDark } = useAppTheme();
  return {
    isDarkMode: isDark,
    fg: (c) => paletteFg(isDark, c),
    bg: (c) => paletteBg(isDark, c),
    line: (c) => paletteLine(isDark, c),
  };
}
