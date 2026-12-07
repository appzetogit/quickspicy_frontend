/**
 * Port of core/theme/theme_mode_provider.dart.
 *
 * RN: the shared `useAppTheme()` / `Text` read the shared `themeProvider`
 * (presentation/branding/theme_provider.ts), which persists under the same
 * `app_theme_mode` key. This notifier is a view over it, so a mode set here
 * re-themes every screen, and the saved value is loaded once in one place.
 * Default stays `light`, as in the Flutter app.
 */
import { Notifier, NotifierProvider } from '../state/riverpod';
import { themeProvider, type ThemeMode } from '../../presentation/branding/theme_provider';

export type { ThemeMode };

export class ThemeModeNotifier extends Notifier<ThemeMode> {
  build(): ThemeMode {
    // _loadThemeMode: the shared notifier loads the saved mode on build.
    return this.ref.watch(themeProvider);
  }

  async setThemeMode(mode: ThemeMode): Promise<void> {
    this.state = mode;
    let modeString = 'System';
    if (mode === 'light') {
      modeString = 'Light';
    } else if (mode === 'dark') {
      modeString = 'Dark';
    }
    await this.ref.read(themeProvider.notifier).setTheme(modeString);
  }
}

export const themeModeProvider = NotifierProvider<ThemeModeNotifier, ThemeMode>(() => new ThemeModeNotifier());
