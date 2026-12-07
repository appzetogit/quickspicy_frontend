import firebase from '@react-native-firebase/app';
import analytics from '@react-native-firebase/analytics';

/**
 * Firebase Analytics (= Google Analytics GA4 for the app): screen views via
 * [observers], plus [event]. No-op when Firebase did not start.
 *
 * Testing: `adb shell setprop debug.firebase.analytics.app com.quickspicy.restaurant`, then
 * Firebase console > Analytics > DebugView.
 */
export class AppAnalytics {
  private constructor() {}

  private static get _fa() {
    return firebase.apps.length === 0 ? null : analytics();
  }

  /**
   * RN: FirebaseAnalyticsObserver → callbacks for the NavigationContainer's
   * `onStateChange`, each given the current route name.
   */
  static get observers(): Array<(screenName: string) => void> {
    const fa = AppAnalytics._fa;
    return fa == null
      ? []
      : [
          (screenName: string) => {
            fa.logScreenView({ screen_name: screenName, screen_class: screenName }).catch((e) =>
              console.log(`[Analytics] ${e}`),
            );
          },
        ];
  }

  static async event(name: string, params?: Record<string, unknown>): Promise<void> {
    const fa = AppAnalytics._fa;
    if (fa == null) return;
    try {
      await fa.logEvent(name, params);
    } catch (e) {
      console.log(`[Analytics] ${e}`);
    }
  }

  static async login(id: string): Promise<void> {
    const fa = AppAnalytics._fa;
    if (fa == null) return;
    try {
      await fa.setUserId(id);
      await fa.logLogin({ method: 'otp' });
    } catch (e) {
      console.log(`[Analytics] ${e}`);
    }
  }
}
