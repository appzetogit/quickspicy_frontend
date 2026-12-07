import AsyncStorage from '@react-native-async-storage/async-storage';
import { Notifier, NotifierProvider } from '../../core/state/riverpod';

/** Flutter ThemeMode. */
export type ThemeMode = 'light' | 'dark' | 'system';

export class ThemeNotifier extends Notifier<ThemeMode> {
  static readonly themeKey = 'app_theme_mode';

  build(): ThemeMode {
    void this.loadTheme();
    return 'light';
  }

  private async loadTheme() {
    const saved = await AsyncStorage.getItem(ThemeNotifier.themeKey);
    if (saved != null) {
      this.state = saved === 'Light' ? 'light' : saved === 'Dark' ? 'dark' : 'system';
    }
  }

  /** themeStr is 'Light' | 'Dark' | 'System' (same strings the Flutter app stored). */
  async setTheme(themeStr: string) {
    await AsyncStorage.setItem(ThemeNotifier.themeKey, themeStr);
    this.state = themeStr === 'Light' ? 'light' : themeStr === 'Dark' ? 'dark' : 'system';
  }
}

export const themeProvider = NotifierProvider<ThemeNotifier, ThemeMode>(() => new ThemeNotifier());
