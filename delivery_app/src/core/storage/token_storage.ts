import * as SecureStore from 'expo-secure-store';

import { Provider } from '../state/riverpod';

/** The subset of a secure key/value store [TokenStorage] needs (FlutterSecureStorage). */
export interface SecureKeyValueStore {
  read(key: string): Promise<string | null>;
  write(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}

const _defaultStore: SecureKeyValueStore = {
  read: (key) => SecureStore.getItemAsync(key),
  write: (key, value) => SecureStore.setItemAsync(key, value),
  delete: (key) => SecureStore.deleteItemAsync(key),
};

/** Wraps secure storage for persisting auth tokens across app restarts. */
export class TokenStorage {
  private readonly _storage: SecureKeyValueStore;

  constructor({ storage }: { storage?: SecureKeyValueStore } = {}) {
    this._storage = storage ?? _defaultStore;
  }

  private static readonly _accessTokenKey = 'access_token';
  private static readonly _refreshTokenKey = 'refresh_token';
  private static readonly _fcmTokenKey = 'fcm_token';

  /**
   * The phone number the partner just proved they own, kept between
   * verify-otp and register.
   *
   * [AuthNeedsRegistration] carries it in memory, but registration is a long
   * form with camera round-trips: the process can be killed and rebuilt part
   * way through, and the in-memory state goes with it. The screen then
   * submitted an empty `phone` and the backend answered "Phone must be at
   * least 8 digits", which is unactionable from the partner's side.
   */
  private static readonly _pendingPhoneKey = 'pending_registration_phone';
  private static readonly _registrationTokenKey = 'pending_registration_token';
  /** The KYC form typed so far (JSON), so a process killed by the camera does not lose it. */
  private static readonly _kycDraftKey = 'pending_registration_kyc_draft';

  /**
   * The rider's last profile as the server sent it, so the app can open
   * signed in without a connection. Cleared with the tokens.
   */
  private static readonly _profileKey = 'partner_profile_json';

  saveProfile(json: string): Promise<void> {
    return this._storage.write(TokenStorage._profileKey, json);
  }

  getProfile(): Promise<string | null> {
    return this._storage.read(TokenStorage._profileKey);
  }

  async saveTokens({ accessToken, refreshToken }: { accessToken: string; refreshToken: string }): Promise<void> {
    await this._storage.write(TokenStorage._accessTokenKey, accessToken);
    await this._storage.write(TokenStorage._refreshTokenKey, refreshToken);
  }

  getAccessToken(): Promise<string | null> {
    return this._storage.read(TokenStorage._accessTokenKey);
  }

  getRefreshToken(): Promise<string | null> {
    return this._storage.read(TokenStorage._refreshTokenKey);
  }

  saveFcmToken(token: string): Promise<void> {
    return this._storage.write(TokenStorage._fcmTokenKey, token);
  }

  getFcmToken(): Promise<string | null> {
    return this._storage.read(TokenStorage._fcmTokenKey);
  }

  clearFcmToken(): Promise<void> {
    return this._storage.delete(TokenStorage._fcmTokenKey);
  }

  savePendingRegistrationPhone(phone: string): Promise<void> {
    return this._storage.write(TokenStorage._pendingPhoneKey, phone);
  }

  getPendingRegistrationPhone(): Promise<string | null> {
    return this._storage.read(TokenStorage._pendingPhoneKey);
  }

  async clearPendingRegistrationPhone(): Promise<void> {
    await this._storage.delete(TokenStorage._pendingPhoneKey);
    await this._storage.delete(TokenStorage._registrationTokenKey);
    await this._storage.delete(TokenStorage._kycDraftKey);
  }

  saveKycDraft(json: string): Promise<void> {
    return this._storage.write(TokenStorage._kycDraftKey, json);
  }

  getKycDraft(): Promise<string | null> {
    return this._storage.read(TokenStorage._kycDraftKey);
  }

  saveRegistrationToken(token: string): Promise<void> {
    return this._storage.write(TokenStorage._registrationTokenKey, token);
  }

  getRegistrationToken(): Promise<string | null> {
    return this._storage.read(TokenStorage._registrationTokenKey);
  }

  async clear(): Promise<void> {
    await this._storage.delete(TokenStorage._accessTokenKey);
    await this._storage.delete(TokenStorage._refreshTokenKey);
    await this._storage.delete(TokenStorage._pendingPhoneKey);
    await this._storage.delete(TokenStorage._registrationTokenKey);
    await this._storage.delete(TokenStorage._kycDraftKey);
    await this._storage.delete(TokenStorage._profileKey);
  }

  async hasAccessToken(): Promise<boolean> {
    return ((await this.getAccessToken())?.length ?? 0) > 0;
  }
}

export const tokenStorageProvider = Provider<TokenStorage>(() => new TokenStorage());
