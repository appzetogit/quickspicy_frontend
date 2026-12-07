import * as SecureStore from 'expo-secure-store';

/**
 * Dart `FlutterSecureStorage` — the subset of a secure key/value store
 * [TokenStorage] needs (injectable for tests).
 */
export interface FlutterSecureStorage {
  read(key: string): Promise<string | null>;
  write(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}

/** expo-secure-store (Keychain / Keystore), the `const FlutterSecureStorage()` default. */
export const defaultSecureStorage: FlutterSecureStorage = {
  read: (key) => SecureStore.getItemAsync(key),
  write: (key, value) => SecureStore.setItemAsync(key, value),
  delete: (key) => SecureStore.deleteItemAsync(key),
};

/**
 * Secure-storage wrapper for the restaurant partner's session.
 *
 * Everything here is cleared on logout except [hasSeenOnboarding] and
 * [hasSeenBatteryPrompt], which should persist across sessions on the same
 * device.
 */
export class TokenStorage {
  constructor(private readonly _storage: FlutterSecureStorage) {}

  private static readonly _accessTokenKey = 'access_token';
  private static readonly _refreshTokenKey = 'refresh_token';
  private static readonly _restaurantIdKey = 'restaurant_id';
  private static readonly _restaurantStatusKey = 'restaurant_status';

  /**
   * The restaurant's last profile as the server sent it, so the app can open
   * signed in without a connection. Cleared with the tokens.
   */
  private static readonly _restaurantJsonKey = 'restaurant_profile_json';

  saveRestaurantJson(json: string): Promise<void> {
    return this._storage.write(TokenStorage._restaurantJsonKey, json);
  }

  get restaurantJson(): Promise<string | null> {
    return this._storage.read(TokenStorage._restaurantJsonKey);
  }

  private static readonly _hasSeenOnboardingKey = 'has_seen_onboarding';
  private static readonly _hasSeenBatteryPromptKey = 'has_seen_battery_prompt';

  async saveTokens({ accessToken, refreshToken }: { accessToken: string; refreshToken: string }): Promise<void> {
    await this._storage.write(TokenStorage._accessTokenKey, accessToken);
    await this._storage.write(TokenStorage._refreshTokenKey, refreshToken);
  }

  get accessToken(): Promise<string | null> {
    return this._storage.read(TokenStorage._accessTokenKey);
  }

  get refreshToken(): Promise<string | null> {
    return this._storage.read(TokenStorage._refreshTokenKey);
  }

  async saveRestaurantSnapshot({ id, status }: { id: string; status: string }): Promise<void> {
    await this._storage.write(TokenStorage._restaurantIdKey, id);
    await this._storage.write(TokenStorage._restaurantStatusKey, status);
  }

  get restaurantId(): Promise<string | null> {
    return this._storage.read(TokenStorage._restaurantIdKey);
  }

  get restaurantStatus(): Promise<string | null> {
    return this._storage.read(TokenStorage._restaurantStatusKey);
  }

  setHasSeenOnboarding(): Promise<void> {
    return this._storage.write(TokenStorage._hasSeenOnboardingKey, 'true');
  }

  get hasSeenOnboarding(): Promise<boolean> {
    return this._storage.read(TokenStorage._hasSeenOnboardingKey).then((value) => value === 'true');
  }

  setHasSeenBatteryPrompt(): Promise<void> {
    return this._storage.write(TokenStorage._hasSeenBatteryPromptKey, 'true');
  }

  get hasSeenBatteryPrompt(): Promise<boolean> {
    return this._storage.read(TokenStorage._hasSeenBatteryPromptKey).then((value) => value === 'true');
  }

  async clear(): Promise<void> {
    await this._storage.delete(TokenStorage._accessTokenKey);
    await this._storage.delete(TokenStorage._refreshTokenKey);
    await this._storage.delete(TokenStorage._restaurantIdKey);
    await this._storage.delete(TokenStorage._restaurantStatusKey);
    await this._storage.delete(TokenStorage._restaurantJsonKey);
  }
}
