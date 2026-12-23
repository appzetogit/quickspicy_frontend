import { Platform } from 'react-native';
import type { ReactNativeFirebase } from '@react-native-firebase/app';

// Dart `String.fromEnvironment('API_HOST', defaultValue: d)` → `process.env.EXPO_PUBLIC_API_HOST ?? d`.
const _apiHost: string = process.env.EXPO_PUBLIC_API_HOST ?? 'https://api-new.quickspicy.in';
// const _apiHost: string = process.env.EXPO_PUBLIC_API_HOST ?? 'https://api-test.quickspicy.in';

export class AppConstants {
  private constructor() {}

  static readonly title = 'QuickSpicy Restaurant Partner';

  /**
   * Backend origin.
   *
   * Overridable at build time so a staging build never needs a code edit:
   *   EXPO_PUBLIC_API_HOST=https://staging.example npx expo run:android
   */
  static readonly apiHost: string = _apiHost;

  /** Backend REST API base URL (all endpoints are mounted under `/api/v1`). */
  static readonly baseUrl: string = `${_apiHost}/api/v1`;

  /** Socket.IO server base (same host, root path — see `Backend/socket-server.js`). */
  static readonly socketUrl: string = _apiHost;

  /**
   * Turns a backend-relative upload path (`/uploads/...`) into a full URL,
   * leaving absolute and data URLs untouched.
   *
   * The API returns relative paths (`UPLOAD_BASE_URL=/uploads` in production),
   * so every image URL off the wire must go through this or it renders broken.
   */
  static resolveMediaUrl(raw: string | null | undefined): string {
    const v = (raw ?? '').trim();
    if (v.length === 0) return '';
    if (v.startsWith('http://') || v.startsWith('https://') || v.startsWith('data:')) {
      return v;
    }
    const path = v.startsWith('/') ? v : `/${v}`;
    return `${_apiHost}${path}`;
  }

  /** Google Maps API key (Maps SDK for Android/iOS + Geocoding API enabled). */
  static mapKey = 'AIzaSyAlnT1BOIPkuOup3aIsBwCsUhMY7xi_tXg';

  static readonly stripPublishKey = '';

  static packageName = 'com.quickspicy.restaurant';
  static signKey = '';

  // ==================== FIREBASE ====================
  // Firebase project for this app (Android, `com.quickspicy.restaurant`), in one
  // place like the customer app's AppConstants.
  //
  // google-services.json stays the primary source — the native SDK reads it —
  // and these are only the fallback `ensureFirebaseInitialized()` uses when
  // that fails. They must match google-services.json's restaurant client.
  static readonly firebaseProjectId = 'quick-spicy';
  static readonly firebaseMessagingSenderId = '927155068505';
  static readonly firebaseApiKey = 'AIzaSyBcshywDpp7NPwPSU6hBhN3xZCgMrlMj_o';
  static readonly firebaseAppId = '1:927155068505:android:41b2b22c8a5c131ea11b48';
  static readonly firebaseStorageBucket = 'quick-spicy.firebasestorage.app';

  /** Fallback options, Android only: iOS reads GoogleService-Info.plist. */
  static get firebaseOptions(): ReactNativeFirebase.FirebaseAppOptions | null {
    return Platform.OS === 'android'
      ? {
          apiKey: AppConstants.firebaseApiKey,
          appId: AppConstants.firebaseAppId,
          messagingSenderId: AppConstants.firebaseMessagingSenderId,
          projectId: AppConstants.firebaseProjectId,
          storageBucket: AppConstants.firebaseStorageBucket,
        }
      : null;
  }
}
