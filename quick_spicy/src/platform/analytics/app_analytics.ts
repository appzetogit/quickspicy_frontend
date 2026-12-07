import firebase from '@react-native-firebase/app';
import firebaseAnalytics, { type FirebaseAnalyticsTypes } from '@react-native-firebase/analytics';

/**
 * Firebase Analytics, which is also what Google Analytics (GA4) reports for
 * the app. Screen views come from the router ([analytics.logScreenView]); the
 * order funnel from the calls below. Every call is a no-op when Firebase did
 * not start, so analytics can never take a screen down.
 *
 * Testing: `adb shell setprop debug.firebase.analytics.app com.quickspicy.user`,
 * then Firebase console > Analytics > DebugView shows events live.
 */
export class AppAnalytics {
  private constructor() {}

  private static get _fa(): FirebaseAnalyticsTypes.Module | null {
    try {
      return firebase.apps.length === 0 ? null : firebaseAnalytics();
    } catch (_) {
      return null;
    }
  }

  /**
   * For the router. Flutter registered a `FirebaseAnalyticsObserver` here; in
   * RN the router calls [analytics.logScreenView] on every page instead, so
   * this list is always empty and kept only for API parity.
   */
  static get observers(): never[] {
    return [];
  }

  private static async _run(call: (fa: FirebaseAnalyticsTypes.Module) => Promise<void>): Promise<void> {
    const fa = AppAnalytics._fa;
    if (fa == null) return;
    try {
      await call(fa);
    } catch (e) {
      console.log(`[Analytics] ${e}`);
    }
  }

  /** What the Flutter `FirebaseAnalyticsObserver` logged on every push/replace: a screen_view named after the route. */
  static routeView(path: string): Promise<void> {
    return AppAnalytics._run((fa) => fa.logScreenView({ screen_name: path, screen_class: 'Flutter' }));
  }

  static login(userId: string): Promise<void> {
    return AppAnalytics._run(async (fa) => {
      await fa.setUserId(userId);
      await fa.logLogin({ method: 'otp' });
    });
  }

  static screen(name: string): Promise<void> {
    return AppAnalytics._run((fa) => fa.logScreenView({ screen_name: name, screen_class: 'Flutter' }));
  }

  static search(term: string): Promise<void> {
    return AppAnalytics._run((fa) => fa.logSearch({ search_term: term }));
  }

  static viewRestaurant(id: string, name: string): Promise<void> {
    return AppAnalytics._run((fa) =>
      fa.logViewItem({
        items: [{ item_id: id, item_name: name, item_category: 'restaurant' }],
      }),
    );
  }

  static addToCart({
    id,
    name,
    price,
    quantity,
  }: {
    id: string;
    name: string;
    price: number;
    quantity: number;
  }): Promise<void> {
    return AppAnalytics._run((fa) =>
      fa.logAddToCart({
        currency: 'INR',
        value: price * quantity,
        items: [{ item_id: id, item_name: name, price, quantity }],
      }),
    );
  }

  static beginCheckout(value: number): Promise<void> {
    return AppAnalytics._run((fa) => fa.logBeginCheckout({ currency: 'INR', value }));
  }

  static purchase({
    orderId,
    value,
    paymentMethod,
  }: {
    orderId: string;
    value: number;
    paymentMethod: string;
  }): Promise<void> {
    return AppAnalytics._run((fa) =>
      fa.logPurchase({
        transaction_id: orderId,
        currency: 'INR',
        value,
        payment_method: paymentMethod,
      } as FirebaseAnalyticsTypes.PurchaseEventParameters),
    );
  }
}

/**
 * The router hook: `analytics.logScreenView(path)` once per page — the RN
 * stand-in for `observers: AppAnalytics.observers` on the GoRouter.
 */
export const analytics = {
  logScreenView(path: string): void {
    void AppAnalytics.routeView(path);
  },
};
