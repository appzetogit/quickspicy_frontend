import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';
import { Notifier, NotifierProvider } from '../../core/state/riverpod';
import { ApiPaths } from '../../core/config/api_config';
import { apiClientProvider } from '../../di/network_providers';
import { AppThemeColor, themeColorProvider } from './theme_color_provider';

export type SeasonalTheme = 'default' | 'christmas';

interface Saved {
  theme: SeasonalTheme;
  color: string;
}

/**
 * The look the admin picked for the app (Power Scanning → User App Theme).
 * Christmas paints the app in the admin's red and decorates the home header;
 * default is the app as it always was.
 *
 * The last answer is kept on the phone so the app opens in it straight away,
 * then asked again on launch and whenever the app comes back to the screen.
 */
export class SeasonalThemeNotifier extends Notifier<SeasonalTheme> {
  static readonly key = 'seasonal_theme_v1';

  build(): SeasonalTheme {
    void AsyncStorage.getItem(SeasonalThemeNotifier.key)
      .then((raw) => raw && this.use(JSON.parse(raw) as Saved))
      .catch(() => undefined)
      .finally(() => void this.refresh());
    const sub = AppState.addEventListener('change', (s) => s === 'active' && void this.refresh());
    this.ref.onDispose(() => sub.remove());
    return 'default';
  }

  private async refresh() {
    try {
      const data = await this.ref.read(apiClientProvider).get<Record<string, any>>(ApiPaths.appTheme, { auth: false });
      const user = data?.['user'] ?? {};
      const next: Saved = { theme: user['appTheme'] === 'christmas' ? 'christmas' : 'default', color: String(user['christmasColor'] ?? '') };
      this.use(next);
      await AsyncStorage.setItem(SeasonalThemeNotifier.key, JSON.stringify(next));
    } catch {
      // Offline or an older server: keep whatever look the app has.
    }
  }

  private use(saved: Saved) {
    const christmas = saved?.theme === 'christmas' && /^#[0-9A-Fa-f]{6}$/.test(saved.color);
    this.ref.read(themeColorProvider.notifier).applyColor(christmas ? saved.color.toUpperCase() : AppThemeColor.deepOrange.color);
    this.state = christmas ? 'christmas' : 'default';
  }
}

export const seasonalThemeProvider = NotifierProvider<SeasonalThemeNotifier, SeasonalTheme>(
  () => new SeasonalThemeNotifier(),
);
