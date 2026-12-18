import AsyncStorage from '@react-native-async-storage/async-storage';
import { Notifier, NotifierProvider } from '../../../core/state/riverpod';

const _key = 'veg_mode';

/**
 * Shared veg-only filter, toggled from both the Home "Veg" switch and the
 * Profile "Veg Mode" switch so they always reflect the same state. Saved on
 * the phone so it survives restarts.
 *
 * The restaurant listing API has no veg parameter, so screens filter on
 * `RestaurantModel.isPureVeg` / `FoodModel.isVeg` themselves.
 */
export class VegFilterNotifier extends Notifier<boolean> {
  build(): boolean {
    void AsyncStorage.getItem(_key)
      .then((v) => {
        if (v === '1') this.state = true;
      })
      .catch(() => {});
    return false;
  }

  set(value: boolean) {
    this.state = value;
    void AsyncStorage.setItem(_key, value ? '1' : '0').catch(() => {});
  }

  toggle() {
    this.set(!this.state);
  }
}

export const vegFilterProvider = NotifierProvider<VegFilterNotifier, boolean>(() => new VegFilterNotifier());

/**
 * Home's "Non-Veg" chip: only restaurants that serve non-veg (not pure-veg).
 * Kept for the session only. Veg mode wins when both are on, so turning Veg
 * on anywhere (e.g. Profile) can never leave the two filters fighting.
 */
export class NonVegFilterNotifier extends Notifier<boolean> {
  build(): boolean {
    return false;
  }

  set(value: boolean) {
    this.state = value;
  }
}

export const nonVegFilterProvider = NotifierProvider<NonVegFilterNotifier, boolean>(() => new NonVegFilterNotifier());
