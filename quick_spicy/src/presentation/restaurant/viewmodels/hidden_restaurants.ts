import AsyncStorage from '@react-native-async-storage/async-storage';
import { Notifier, NotifierProvider } from '../../../core/state/riverpod';
import { tokenStorageProvider } from '../../../di/network_providers';

const _key = 'hidden_restaurants';
const EMPTY: Record<string, string> = {};

/**
 * Restaurants this customer chose to hide, as id → name. The name is kept so
 * the "Hidden restaurants" list can show them without a fetch each.
 *
 * The catalog datasource reads this to drop them from Home, search and every
 * listing; watching it means those lists reload the moment one is hidden.
 *
 * ponytail: stored on the phone, so it does not follow the customer to a
 * new device; move it to the account (a user ↔ restaurant table) if it must.
 */
export class HiddenRestaurantsNotifier extends Notifier<Record<string, string>> {
  build(): Record<string, string> {
    // Hidden choices belong to this customer, not the phone's next one.
    this.ref.read(tokenStorageProvider).addClearListener(() => {
      this.state = EMPTY;
      void AsyncStorage.removeItem(_key);
    });
    void this._load();
    return EMPTY;
  }

  private async _load(): Promise<void> {
    const raw = await AsyncStorage.getItem(_key);
    if (raw == null) return;
    try {
      const decoded = JSON.parse(raw) as Record<string, unknown>;
      const saved: Record<string, string> = {};
      Object.entries(decoded).forEach(([k, v]) => {
        saved[String(k)] = String(v);
      });
      // Only when there is something: an empty set would still rebuild every
      // list that depends on it, reloading Home for nothing at start-up.
      if (Object.keys(saved).length > 0) this.state = saved;
    } catch {
      // ignore malformed data
    }
  }

  isHidden(id: string): boolean {
    return Object.prototype.hasOwnProperty.call(this.state, id);
  }

  hide(id: string, name: string): Promise<void> {
    return this._save({ ...this.state, [id]: name });
  }

  unhide(id: string): Promise<void> {
    const next = { ...this.state };
    delete next[id];
    return this._save(next);
  }

  private async _save(next: Record<string, string>): Promise<void> {
    this.state = next;
    await AsyncStorage.setItem(_key, JSON.stringify(next));
  }
}

export const hiddenRestaurantsProvider = NotifierProvider<HiddenRestaurantsNotifier, Record<string, string>>(
  () => new HiddenRestaurantsNotifier(),
);
