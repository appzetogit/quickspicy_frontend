import { Notifier, NotifierProvider } from '../../core/state/riverpod';
import { themeProvider, type ThemeMode } from '../../presentation/branding/theme_provider';

export type { ThemeMode };

/**
 * RN: the rendered theme (`useAppTheme`) follows the shared `themeProvider`,
 * which loads and saves the same `app_theme_mode` key. This notifier mirrors
 * it so there is one source of truth instead of two copies of the same pref.
 */
export class ThemeModeNotifier extends Notifier<ThemeMode> {
  static readonly _themeKey = 'app_theme_mode';

  build(): ThemeMode {
    return this.ref.watch(themeProvider);
  }

  async setThemeMode(mode: ThemeMode): Promise<void> {
    this.state = mode;
    await this.ref
      .read(themeProvider.notifier)
      .setTheme(mode === 'light' ? 'Light' : mode === 'dark' ? 'Dark' : 'System');
  }
}

export const themeModeProvider = NotifierProvider<ThemeModeNotifier, ThemeMode>(() => new ThemeModeNotifier());
