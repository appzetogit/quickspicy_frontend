/**
 * Centralized color palette for the app, based on the food app UI design.
 *
 * Brand shades are QuickSpicy Deep Orange (#E64100); background / surface /
 * text colours follow the QuickSpicy user app so both apps look the same.
 */
export const AppColors = {
  // ==================== BRAND COLORS ====================
  primary: '#E64100', // Deep Orange
  primaryLight: '#FF7A45',
  primaryDark: '#B83400',

  // Tints of the brand color, for surfaces / borders / highlights
  primarySurfaceSoft: '#FFF4EF',
  primarySurface: '#FBE9E7',
  primarySurfaceStrong: '#FFCCBC',
  primaryBorder: '#FFAB91',
  /** Faintest brand tint, a step lighter than [primarySurfaceSoft]. */
  primarySurfaceSubtle: '#FFF9F6',

  /** Neutral hairline for cards and dividers on white. */
  border: '#E5E7EB',
  white: '#FFFFFF',

  // ==================== DARK THEME COLORS ====================
  backgroundDark: '#121212',
  surfaceDark: '#1B1B1B', // Card background
  surfaceVariantDark: '#2A2A2A', // Lighter surface for chips/inputs

  textPrimaryDark: '#FFFFFF',
  textSecondaryDark: '#9E9E9E',

  // ==================== LIGHT THEME COLORS ====================
  backgroundLight: '#F7F8FA',
  surfaceLight: '#FFFFFF',
  surfaceVariantLight: '#F4F5F7',

  textPrimaryLight: '#121212',
  textSecondaryLight: '#6B7280',

  // ==================== STATUS & ACCENT COLORS ====================
  success: '#4ADE80', // Green for time/success
  rating: '#FFB01D', // Yellow/Orange for stars
  error: '#FF6464', // Red/Flame for calories/errors

  // Amber, for pending/warning states only — never as a brand accent
  warning: '#F59E0B',
  warningSurface: '#FFF7E6',
  warningDark: '#8A5A00',
} as const;
