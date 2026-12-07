import type { TextStyle } from 'react-native';

/**
 * Centralized typography configuration for the app.
 * The family is Poppins (applied by ui/Text); sizes, weights and letter
 * spacings are standardized here.
 */
export const AppTextStyles = {
  // ==================== HEADINGS ====================
  h1: { fontSize: 28, fontWeight: 'bold' } as TextStyle,
  h2: { fontSize: 24, fontWeight: '700' } as TextStyle,
  h3: { fontSize: 20, fontWeight: '600' } as TextStyle,
  h4: { fontSize: 18, fontWeight: '600' } as TextStyle,

  // ==================== BODY TEXT ====================
  bodyLarge: { fontSize: 16, fontWeight: 'normal' } as TextStyle,
  bodyMedium: { fontSize: 14, fontWeight: 'normal' } as TextStyle,
  bodySmall: { fontSize: 12, fontWeight: 'normal' } as TextStyle,

  // ==================== COMPONENTS ====================
  button: { fontSize: 16, fontWeight: '600', letterSpacing: 0.5 } as TextStyle,
  caption: { fontSize: 10, fontWeight: 'normal', letterSpacing: 0.4 } as TextStyle,
};
