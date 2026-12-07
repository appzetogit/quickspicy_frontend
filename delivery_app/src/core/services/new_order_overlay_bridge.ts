import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';

/**
 * The app's side of the native incoming-order overlay.
 *
 * The overlay itself is Kotlin: it is drawn straight from the FCM
 * `RemoteMessage`, with no JS engine involved. This class only carries the
 * small amount of state that has to come back the other way — which order
 * the partner tapped, and which ones they rejected.
 *
 * RN: Flutter's MethodChannel 'app.fooddelivery/new_order_overlay' maps to the
 * native module `NewOrderOverlay`; when the module is not linked every call is
 * a no-op (Flutter's MissingPluginException path).
 */
export class NewOrderOverlayBridge {
  private constructor() {}

  private static get _module(): Record<string, (...args: any[]) => Promise<any>> | undefined {
    return (requireOptionalNativeModule('NewOrderOverlay') as any);
  }

  /** RN: true when the native overlay module is present in this build. */
  static get isAvailable(): boolean {
    return Platform.OS === 'android' && NewOrderOverlayBridge._module != null;
  }

  private static async _call<T>(method: string): Promise<T | null> {
    if (Platform.OS !== 'android') return null;
    const mod = NewOrderOverlayBridge._module;
    const fn = mod?.[method];
    // The module lives on MainActivity, so it does not exist in a headless
    // background task. Calling from there is a no-op, not a crash.
    if (typeof fn !== 'function') return null;
    try {
      return ((await fn()) as T) ?? null;
    } catch (e) {
      console.log(`[offer] overlay bridge ${method} failed: ${e}`);
      return null;
    }
  }

  /**
   * The order the partner tapped on the overlay, or null.
   *
   * Cleared natively on read, so a resume or a rotation cannot re-raise an
   * order that has already been answered. `autoAccept` is true when they hit
   * ACCEPT rather than tapping the card body.
   */
  static async consumeLaunchOrder(): Promise<{ orderId: string; autoAccept: boolean } | null> {
    const result = await NewOrderOverlayBridge._call<Record<string, unknown>>('consumeLaunchOrder');
    const raw = result?.['orderId'];
    const orderId = raw == null ? null : String(raw);
    if (orderId == null || orderId.length === 0) return null;
    return { orderId, autoAccept: result?.['autoAccept'] === true };
  }

  /**
   * Orders rejected from the overlay that the server has not been told about.
   *
   * The overlay process cannot read the encrypted auth token, so it queues the
   * id and the app reports it here. The server's own dispatch timeout re-offers
   * the order anyway — this only makes it happen sooner.
   */
  static async takePendingRejections(): Promise<string[]> {
    const result = await NewOrderOverlayBridge._call<unknown[]>('takePendingRejections');
    return result?.map((e) => String(e)) ?? [];
  }

  static async hasPermission(): Promise<boolean> {
    return (await NewOrderOverlayBridge._call<boolean>('hasOverlayPermission')) ?? false;
  }

  static async requestPermission(): Promise<void> {
    await NewOrderOverlayBridge._call<boolean>('requestOverlayPermission');
  }

  /**
   * Takes the floating card down — used when the in-app alert takes over, so
   * the partner is never looking at two copies of the same offer.
   */
  /**
   * Raises the native order card for an offer the socket delivered while the
   * app is in the background (FCM may be late or absent). [data] uses the
   * offer push's field names. True when the card is up.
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

  /**
   * Tells the native FCM receiver whether a rider is signed in. Signed out, it
   * raises no order card or fallback notification for a stray push.
   */
  static async setSignedOut(signedOut: boolean): Promise<void> {
    if (Platform.OS !== 'android') return;
    const fn = NewOrderOverlayBridge._module?.['setSignedOut'];
    if (typeof fn !== 'function') return;
    try {
      await fn(signedOut);
    } catch (e) {
      console.log(`[overlay] bridge setSignedOut failed: ${e}`);
    }
  }

  /**
   * Tells the native receiver the rider holds [orderId] (accepted / in their
   * trips), so a re-sent offer for it never raises the card again.
   */
  static async markAccepted(orderId: string): Promise<void> {
    await NewOrderOverlayBridge._callWith('markOrderAccepted', orderId);
  }

  /** Takes the card down only if it is showing [orderId]. */
  static async dismissFor(orderId: string): Promise<void> {
    await NewOrderOverlayBridge._callWith('dismissOverlayFor', orderId);
  }

  private static async _callWith(method: string, arg: string): Promise<void> {
    if (Platform.OS !== 'android') return;
    const fn = NewOrderOverlayBridge._module?.[method];
    // Missing on a build made before the function existed: a no-op.
    if (typeof fn !== 'function') return;
    try {
      await fn(arg);
    } catch (e) {
      console.log(`[offer] overlay bridge ${method} failed: ${e}`);
    }
  }

  static async dismiss(): Promise<void> {
    await NewOrderOverlayBridge._call<boolean>('dismissOverlay');
  }
}
