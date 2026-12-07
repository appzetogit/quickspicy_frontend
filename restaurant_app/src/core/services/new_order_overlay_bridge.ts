import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';

/**
 * The app's side of the native incoming-order overlay.
 *
 * The overlay itself is Kotlin: it is drawn straight from the FCM
 * `RemoteMessage`, with no JS engine involved. This class only carries the
 * small amount of state that has to come back the other way — which order
 * the restaurant tapped, and which ones they rejected.
 *
 * RN: Flutter's MethodChannel 'app.mintorestaurant/new_order_overlay' maps to
 * the native module `NewOrderOverlay`; when the module is not linked every
 * call is a no-op (Flutter's MissingPluginException path).
 */
export class NewOrderOverlayBridge {
  private constructor() {}

  private static get _module(): Record<string, (...args: any[]) => Promise<any>> | undefined {
    // modules/new-order-overlay (Android only); null elsewhere.
    return requireOptionalNativeModule('NewOrderOverlay') ?? undefined;
  }

  private static async _call<T>(method: string): Promise<T | null> {
    if (Platform.OS !== 'android') return null;
    const fn = NewOrderOverlayBridge._module?.[method];
    // The module lives on MainActivity, so it does not exist in the FCM
    // background task. Calling from there is a no-op, not a crash.
    if (typeof fn !== 'function') return null;
    try {
      return ((await fn()) as T) ?? null;
    } catch (e) {
      if (__DEV__) console.log(`[overlay] bridge ${method} failed: ${e}`);
      return null;
    }
  }

  /**
   * The order the restaurant tapped on the overlay, or null.
   *
   * Cleared natively on read, so a resume or a rotation cannot re-raise an
   * order that has already been answered. `autoAccept` is true when they hit
   * ACCEPT rather than tapping the card body. `prepMinutes` is what they
   * dialled in on the card's stepper, or null when they did not choose.
   */
  static async consumeLaunchOrder(): Promise<{
    orderId: string;
    autoAccept: boolean;
    prepMinutes: number | null;
    autoReject: boolean;
  } | null> {
    const result = await NewOrderOverlayBridge._call<Record<string, unknown>>('consumeLaunchOrder');
    const raw = result?.['orderId'];
    const orderId = raw == null ? null : String(raw);
    if (orderId == null || orderId.length === 0) return null;
    // 0 is the native "not chosen" sentinel — kept out of the request so the
    // order keeps whatever the backend already quoted.
    const p = result?.['prepMinutes'];
    const prep = typeof p === 'number' ? Math.trunc(p) : 0;
    return {
      orderId,
      autoAccept: result?.['autoAccept'] === true,
      prepMinutes: prep > 0 ? prep : null,
      autoReject: result?.['autoReject'] === true,
    };
  }

  /**
   * Orders rejected from the overlay that the server has not been told about.
   *
   * The overlay process cannot read the encrypted auth token, so it queues the
   * id and the app reports it here. The backend's own acceptance timeout
   * expires the order anyway — this only makes it happen sooner.
   */
  static async takePendingRejections(): Promise<string[]> {
    const result = await NewOrderOverlayBridge._call<unknown[]>('takePendingRejections');
    return result?.map((e) => String(e)) ?? [];
  }

  /**
   * Whether "Display over other apps" is granted. Without it the card cannot
   * be shown at all and every new order falls back to a notification.
   */
  static async hasPermission(): Promise<boolean> {
    return (await NewOrderOverlayBridge._call<boolean>('hasOverlayPermission')) ?? false;
  }

  static async requestPermission(): Promise<void> {
    await NewOrderOverlayBridge._call<boolean>('requestOverlayPermission');
  }

  /**
   * Whether the fallback notification may still take over the screen.
   *
   * Android 14 revokes USE_FULL_SCREEN_INTENT by default for apps that are not
   * phone or alarm apps, even with the manifest entry, and can revoke it again
   * later — so this is asked on every resume rather than once at install.
   */
  static async hasFullScreenIntentPermission(): Promise<boolean> {
    return (await NewOrderOverlayBridge._call<boolean>('hasFullScreenIntentPermission')) ?? false;
  }

  static async requestFullScreenIntentPermission(): Promise<void> {
    await NewOrderOverlayBridge._call<boolean>('requestFullScreenIntentPermission');
  }

  /**
   * Takes the floating card down — used when the in-app dialog takes over, so
   * the restaurant is never looking at two copies of the same order.
   */
  /**
   * Raises the native order card for an order the socket delivered while the
   * app is in the background (FCM may be late or absent). [data] has the same
   * keys as the backend's new-order push. True when the card is up; false when
   * the fallback notification was posted instead.
   */
  static async showOverlay(data: Record<string, string>): Promise<boolean> {
    if (Platform.OS !== 'android') return false;
    const fn = NewOrderOverlayBridge._module?.['showOverlay'];
    if (typeof fn !== 'function') return false;
    try {
      return ((await fn(data)) as boolean) === true;
    } catch (e) {
      console.log(`[overlay] bridge showOverlay failed: ${e}`);
      return false;
    }
  }

  static async dismiss(): Promise<void> {
    await NewOrderOverlayBridge._call<boolean>('dismissOverlay');
  }

  /**
   * Takes down the native "order cancelled" card and its alarm, once the
   * app's own dialog is ringing instead.
   */
  static async dismissCancelAlert(): Promise<void> {
    await NewOrderOverlayBridge._call<boolean>('dismissCancelAlert');
  }
}
