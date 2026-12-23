import { Platform } from 'react-native';

export class LocaleLanguageList {
  readonly name: string;
  readonly lang: string;
  readonly flag: string | null;

  constructor(p: { name: string; lang: string; flag?: string | null }) {
    this.name = p.name;
    this.lang = p.lang;
    this.flag = p.flag ?? null;
  }
}

// Dart `String.fromEnvironment('X', defaultValue: d)` → `process.env.EXPO_PUBLIC_X ?? d`.
// Expo only inlines `process.env.EXPO_PUBLIC_*` for literal member accesses,
// so every variable is read explicitly below.
const _hostUrl: string = process.env.EXPO_PUBLIC_API_HOST ?? 'https://api-new.quickspicy.in';
// const _hostUrl: string = process.env.EXPO_PUBLIC_API_HOST ?? 'https://api-test.quickspicy.in';
// Dart `kIsWeb || Platform.isAndroid`.
const _isWebOrAndroid = Platform.OS === 'web' || Platform.OS === 'android';

/** Central App Constants for the Minto user application. */
export class AppConstants {
  private constructor() {}

  static readonly title = 'Quick Spicy';
  static readonly appName = 'Quick Spicy';

  /**
   * Merchant name shown on the Razorpay checkout sheet.
   *
   * Without this Razorpay falls back to the legal entity registered on the
   * account, which is not our consumer brand.
   */
  static readonly brandName = 'Quick Spicy';

  /**
   * Public logo URL for the Razorpay sheet. Razorpay fetches this over the
   * network, so a bundled asset cannot be used — it must be a hosted URL.
   * Falls back to the backend's configured business logo when set.
   */
  static readonly brandLogoUrl: string = process.env.EXPO_PUBLIC_BRAND_LOGO_URL ?? '';
  static readonly appVersion = '1.0.0';

  /**
   * AdMob ad units on the order tracking page. The defaults are Google's
   * TEST units (test ads, no earnings); pass the real ones at build time with
   * EXPO_PUBLIC_ADMOB_BANNER_ID=... and EXPO_PUBLIC_ADMOB_NATIVE_ID=..., and set
   * the real app id in the native config. Meta (Audience Network) ads serve
   * through these same units via AdMob mediation.
   */
  static readonly admobBannerId: string =
    process.env.EXPO_PUBLIC_ADMOB_BANNER_ID ?? 'ca-app-pub-3940256099942544/6300978111';
  static readonly admobNativeId: string =
    // Google's native *video* test unit.
    process.env.EXPO_PUBLIC_ADMOB_NATIVE_ID ?? 'ca-app-pub-3940256099942544/1044960115';

  /** Backend REST API host domain. */
  static readonly hostUrl: string = _hostUrl;

  /** Backend REST API base URL (all endpoints mounted under `/api/v1`). */
  static readonly baseUrl: string = process.env.EXPO_PUBLIC_API_BASE_URL ?? `${_hostUrl}/api/v1`;

  /** Socket.IO server URL. */
  static readonly socketUrl: string = process.env.EXPO_PUBLIC_SOCKET_URL ?? _hostUrl;

  /**
   * Firebase project configuration for User App (com.quickspicy.user).
   *
   * These are only a fallback for when Firebase cannot read
   * `google-services.json` (see `push_service`). They previously held
   * credentials for a different project (`flutterfoodapp-e6742`), so on that
   * fallback path the app registered an FCM token against a project the
   * backend never sends to — push would go silently missing rather than fail.
   * Keep these in step with `google-services.json`.
   */
  static firebaseApiKey: string = _isWebOrAndroid ? 'AIzaSyBcshywDpp7NPwPSU6hBhN3xZCgMrlMj_o' : 'ios firebase api key';

  static get firbaseApiKey(): string {
    return AppConstants.firebaseApiKey;
  }

  static firebaseAppId: string = _isWebOrAndroid ? '1:927155068505:android:973888d66fff440ca11b48' : 'ios firebase app id';

  static firebaseMessagingSenderId: string = _isWebOrAndroid ? '927155068505' : 'ios firebase sender id';

  static get firebasemessagingSenderId(): string {
    return AppConstants.firebaseMessagingSenderId;
  }

  static firebaseProjectId: string = _isWebOrAndroid ? 'quick-spicy' : 'ios firebase project id';

  /**
   * Realtime Database URL, used by `OrderRtdbDataSource` for live tracking.
   *
   * Firebase project `quick-spicy` (from google-services.json).
   */
  static firebaseDatabaseUrl: string = 'https://quick-spicy-default-rtdb.asia-southeast1.firebasedatabase.app';

  /** Google Maps API key (Maps SDK + Geocoding API). */
  static mapKey: string = 'AIzaSyAlnT1BOIPkuOup3aIsBwCsUhMY7xi_tXg';

  /** Payment Gateway keys. */
  static readonly stripePublishKey: string = '';
  static readonly stripPublishKey: string = AppConstants.stripePublishKey;
  static razorpayKey: string = '';

  /** Supported App Languages. */
  static languageList: LocaleLanguageList[] = [new LocaleLanguageList({ name: 'English', lang: 'en' })];

  static packageName: string = 'com.quickspicy.user';
  static signKey: string = '';
}
