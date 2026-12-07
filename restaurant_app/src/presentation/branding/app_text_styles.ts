/** Port of app_text_styles.dart. Spread into a Text style: `[AppTextStyles.h3, { color }]`. */
import type { TextStyle } from 'react-native';

export const AppTextStyles = {
  h1: { fontSize: 28, fontWeight: '700' } as TextStyle,
  h2: { fontSize: 24, fontWeight: '700' } as TextStyle,
  h3: { fontSize: 20, fontWeight: '600' } as TextStyle,
  h4: { fontSize: 18, fontWeight: '600' } as TextStyle,
  bodyLarge: { fontSize: 16, fontWeight: '400' } as TextStyle,
  bodyMedium: { fontSize: 14, fontWeight: '400' } as TextStyle,
  bodySmall: { fontSize: 12, fontWeight: '400' } as TextStyle,
  button: { fontSize: 16, fontWeight: '600', letterSpacing: 0.5 } as TextStyle,
  caption: { fontSize: 10, fontWeight: '400', letterSpacing: 0.4 } as TextStyle,
};
