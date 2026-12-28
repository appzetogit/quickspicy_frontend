import AsyncStorage from '@react-native-async-storage/async-storage';
import { Notifier, NotifierProvider } from '../../core/state/riverpod';
import { AppColors } from './app_colors';

/** A preset brand color the user can pick from Profile → App Theme. */
export class AppThemeColor {
  private constructor(
    readonly name: string,
    readonly label: string,
    readonly color: string,
    readonly buttonColor: string,
    readonly emoji: string,
  ) {}

  static readonly deepOrange = new AppThemeColor('deep_orange', 'Deep Orange', '#E64100', '#E64100', '🔥');
  static readonly orange = new AppThemeColor('orange', 'Orange', '#FF7A00', '#FF8A1D', '🟠');
  static readonly green = new AppThemeColor('green', 'Green', '#2ECC71', '#43D881', '🟢');
  static readonly blue = new AppThemeColor('blue', 'Blue', '#3B82F6', '#5B95F8', '🔵');
  static readonly red = new AppThemeColor('red', 'Red', '#E53935', '#EB5C58', '🔴');
  static readonly purple = new AppThemeColor('purple', 'Purple', '#8E44AD', '#A25FC0', '🟣');
  static readonly pink = new AppThemeColor('pink', 'Pink', '#EC4899', '#F06CAA', '🌸');

  /** A colour the admin set (the Christmas red or the New Year colour). */
  static custom(color: string): AppThemeColor {
    return new AppThemeColor('custom', 'Custom', color, color, '🎄');
  }

  static readonly values: AppThemeColor[] = [
    AppThemeColor.deepOrange,
    AppThemeColor.orange,
    AppThemeColor.green,
    AppThemeColor.blue,
    AppThemeColor.red,
    AppThemeColor.purple,
    AppThemeColor.pink,
  ];
}

export class ThemeColorNotifier extends Notifier<AppThemeColor> {
  static readonly key = 'app_theme_color_v2';

  build(): AppThemeColor {
    // The brand theme is fixed across every Quick Spicy app: a colour saved by
    // an older build is not read back.
    return AppThemeColor.deepOrange;
  }

  async setColor(color: AppThemeColor) {
    await AsyncStorage.setItem(ThemeColorNotifier.key, color.name);
    this.apply(color);
  }

  /** The seasonal theme's colour, or the brand orange back again. */
  applyColor(color: string) {
    if (color === this.state.color) return;
    this.apply(color === AppThemeColor.deepOrange.color ? AppThemeColor.deepOrange : AppThemeColor.custom(color));
  }

  private apply(color: AppThemeColor) {
    AppColors.primary = color.color;
    AppColors.primaryButton = color.buttonColor;
    this.state = color;
  }
}

export const themeColorProvider = NotifierProvider<ThemeColorNotifier, AppThemeColor>(
  () => new ThemeColorNotifier(),
);
