import * as SecureStore from 'expo-secure-store';

/** The subset of a secure key/value store [TokenStorage] needs (injectable for tests). */
export interface SecureKeyValueStore {
  read(key: string): Promise<string | null>;
  write(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}

// Dart: IOSOptions(accessibility: KeychainAccessibility.first_unlock).
const _secureOptions: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK,
};

const _defaultStore: SecureKeyValueStore = {
  read: (key) => SecureStore.getItemAsync(key, _secureOptions),
  write: (key, value) => SecureStore.setItemAsync(key, value, _secureOptions),
  delete: (key) => SecureStore.deleteItemAsync(key, _secureOptions),
};

/**
 * Encrypted storage for the JWT pair.
 *
 * Tokens are a security boundary — they live in Keychain / Keystore, never in
 * AsyncStorage alongside app settings. [clear] is what "log out securely"
 * means; app preferences stored elsewhere survive it.
 */
export class TokenStorage {
  private static readonly _accessKey = 'auth_access_token';
  private static readonly _refreshKey = 'auth_refresh_token';

  /**
   * The last profile the server returned, as it sent it. Lets the app open
   * signed in without a connection; lives and dies with the tokens, so it can
   * never outlast a logout and show one person's details to the next.
   */
  private static readonly _profileKey = 'auth_profile_json';

  private readonly _storage: SecureKeyValueStore;

  constructor(storage?: SecureKeyValueStore) {
    this._storage = storage ?? _defaultStore;
  }

  /**
   * Cached in memory so the auth interceptor doesn't hit the keychain on
   * every single request.
   */
  private _accessToken: string | null = null;
  private _refreshToken: string | null = null;
  private _loaded = false;

  private async _ensureLoaded(): Promise<void> {
    if (this._loaded) return;
    this._accessToken = await this._storage.read(TokenStorage._accessKey);
    this._refreshToken = await this._storage.read(TokenStorage._refreshKey);
    this._loaded = true;
  }

  get accessToken(): Promise<string | null> {
    return this._ensureLoaded().then(() => this._accessToken);
  }

  get refreshToken(): Promise<string | null> {
    return this._ensureLoaded().then(() => this._refreshToken);
  }

  get hasSession(): Promise<boolean> {
    return this.accessToken.then((t) => (t != null && t.length > 0));
  }

  async save({ accessToken, refreshToken }: { accessToken: string; refreshToken: string }): Promise<void> {
    this._accessToken = accessToken;
    this._refreshToken = refreshToken;
    this._loaded = true;
    await Promise.all([
      this._storage.write(TokenStorage._accessKey, accessToken),
      this._storage.write(TokenStorage._refreshKey, refreshToken),
    ]);
  }

  saveProfile(json: string): Promise<void> {
    return this._storage.write(TokenStorage._profileKey, json);
  }

  get profile(): Promise<string | null> {
    return this._storage.read(TokenStorage._profileKey);
  }

  private readonly _clearListeners: Array<() => void> = [];

  /**
   * Runs whenever the session ends — logout, account deletion, or the server
   * refusing it — so anything tied to this customer can forget them too.
   */
  addClearListener(listener: () => void): void {
    this._clearListeners.push(listener);
  }

  async clear(): Promise<void> {
    for (const listener of this._clearListeners) {
      listener();
    }
    this._accessToken = null;
    this._refreshToken = null;
    this._loaded = true;
    await Promise.all([
      this._storage.delete(TokenStorage._accessKey),
      this._storage.delete(TokenStorage._refreshKey),
      this._storage.delete(TokenStorage._profileKey),
    ]);
  }
}
