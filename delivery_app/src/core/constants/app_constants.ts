import { Platform } from 'react-native';

/** Shape of the Firebase fallback options (Dart `FirebaseOptions`). */
export interface FirebaseOptions {
  apiKey: string;
  appId: string;
  messagingSenderId: string;
  projectId: string;
  storageBucket: string;
}

// Dart `String.fromEnvironment('X', defaultValue: d)` → `process.env.EXPO_PUBLIC_X ?? d`.
// Expo only inlines `process.env.EXPO_PUBLIC_*` for literal member accesses.
const _apiHost: string = process.env.EXPO_PUBLIC_API_HOST ?? 'https://api-new.quickspicy.in';
// const _apiHost: string = process.env.EXPO_PUBLIC_API_HOST ?? 'https://api-test.quickspicy.in';

export class AppConstants {
  private constructor() {}

  static readonly title = 'QuickSpicy Delivery Partner';

  /**
   * Consumer-facing brand, used in share text, the referral ticket and the
   * Razorpay checkout sheet. Change it here, not at the call sites.
   */
  static readonly brandName = 'QuickSpicy';

  /** Second line of the stacked wordmark on the referral ticket. */
  static readonly brandSuffix = 'Delivery Partner';
  // RN: Poppins is the app font (src/ui/Text); kept for call sites that pass a family.
  static readonly appFontFamily = 'Poppins';

  /**
   * Backend origin.
   *
   * Overridable at build time so a staging build never needs a code edit:
   *   EXPO_PUBLIC_API_HOST=https://staging.example npx expo run:android
   */
  static readonly apiHost: string = _apiHost;

  static readonly baseUrl: string = `${_apiHost}/api/v1`;

  /**
   * Turns a backend-relative upload path (`/uploads/...`) into a full URL,
   * leaving absolute and data URLs untouched.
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

  /**
   * Google Maps key used for the Static Maps preview. The SDK map itself
   * reads its key from the native config, not from here.
   */
  static readonly mapKey: string =
    process.env.EXPO_PUBLIC_MAPS_API_KEY ?? 'AIzaSyAlnT1BOIPkuOup3aIsBwCsUhMY7xi_tXg';

  // ==================== FIREBASE ====================
  // Firebase project for this app (Android, `com.quickspicy.delivery`).
  //
  // google-services.json stays the primary source and these are only the
  // fallback used when native init fails. A drifted copy once pointed push at
  // the wrong project and silently broke it — keep these matching
  // google-services.json.
  static readonly firebaseProjectId = 'quick-spicy';
  static readonly firebaseMessagingSenderId = '927155068505';
  static readonly firebaseApiKey = 'AIzaSyBcshywDpp7NPwPSU6hBhN3xZCgMrlMj_o';
  static readonly firebaseAppId = '1:927155068505:android:eef1671899ba22e5a11b48';
  static readonly firebaseStorageBucket = 'quick-spicy.firebasestorage.app';

  /**
   * Fallback options, Android only: iOS reads GoogleService-Info.plist.
   */
  static get firebaseOptions(): FirebaseOptions | null {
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
