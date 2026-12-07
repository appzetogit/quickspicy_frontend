import { AppState } from 'react-native';
import { NewOrderOverlayBridge } from './new_order_overlay_bridge';
import { LocalNotificationService } from './local_notification_service';
import { rupees, rupeesText } from '../utils/money';

/**
 * Rings the new-order alert whichever transport delivered the order.
 *
 * Two things report a new order: the FCM push and the `new_order` socket
 * event. Only the push ever rang — the socket handler just refreshed the list
 * silently — so whenever push did not arrive (no server credential, OEM
 * throttling, token not yet registered, Play Services missing) an order
 * landed with no sound at all and the restaurant had to be watching the
 * screen. Both paths now ring through here.
 *
 * The same order usually arrives on both transports, so [claim] keeps one
 * ring per order instead of two.
 */
export class NewOrderAlert {
  private constructor() {}

  private static readonly _dedupeWindowMs = 2 * 60 * 1000;
  private static readonly _alerted = new Map<string, number>();

  /**
   * Claims [orderId] for ringing; false when it already rang recently.
   *
   * The FCM background handler keeps its own copy of this map, but it only
   * runs while the app is backgrounded — where the socket is not delivering —
   * so the two copies never race in practice.
   */
  static claim(orderId: string | null | undefined): boolean {
    if (orderId == null || orderId.length === 0) return true;
    const now = Date.now();
    for (const [id, at] of NewOrderAlert._alerted) {
      if (now - at > NewOrderAlert._dedupeWindowMs) NewOrderAlert._alerted.delete(id);
    }
    if (NewOrderAlert._alerted.has(orderId)) return false;
    NewOrderAlert._alerted.set(orderId, now);
    return true;
  }

  /**
   * Order id out of a `new_order` socket payload (the raw order document).
   * Same keys the push data map uses, so taps route identically.
   */
  static orderIdFrom(order: Record<string, any>): string | null {
    const raw = order['orderMongoId'] ?? order['_id'] ?? order['orderId'];
    const id = raw == null ? null : String(raw);
    return id == null || id.length === 0 ? null : id;
  }

  /**
   * Rings for an order delivered over the socket.
   *
   * Reuses [LocalNotificationService.show] with `isNewOrder: true` so it goes
   * out on the `new_order_channel_v3` channel — max importance, `new_order.mp3`
   * sound, Accept/Reject actions — exactly as the push path does.
   * `fullScreenIntent` stays false: the socket only delivers while the app is
   * running, and a full-screen takeover there races the in-app dialog.
   */
  static async ringForSocketOrder(order: Record<string, any>): Promise<void> {
    const orderId = NewOrderAlert.orderIdFrom(order);
    // App in the background (process alive, socket up): the native card,
    // exactly as an FCM push would raise it. The card rings itself.
    if (orderId != null && AppState.currentState !== 'active') {
      const shown = await NewOrderOverlayBridge.showOverlay(NewOrderAlert.pushFieldsFrom(order, orderId));
      console.log(`[NEW_ORDER] socket order ${orderId} in background — native card ${shown ? 'shown' : 'unavailable, fallback posted'}`);
      NewOrderAlert.claim(orderId);
      return;
    }
    if (!NewOrderAlert.claim(orderId)) {
      if (__DEV__) {
        console.log(`[NEW_ORDER] ${orderId} already alerted — socket leg stays quiet`);
      }
      return;
    }

    const shown = await LocalNotificationService.instance.show({
      title: 'New order received',
      body: NewOrderAlert._body(order),
      payload: JSON.stringify({ type: 'new_order', orderId }),
      isNewOrder: true,
      fullScreenIntent: false,
      orderId,
      // The socket only delivers while the app is running, and the handoff
      // opens the in-app dialog for this same order, which rings on its own.
      // A chime from the notification on top of it is the same alert twice.
      silent: true,
    });
    if (__DEV__) {
      console.log(`[NEW_ORDER] socket ring for ${orderId} — show() returned ${shown}`);
    }
  }

  /** The socket's restaurant view of an order, in the new-order push's field names (order.helpers.js). */
  static pushFieldsFrom(order: Record<string, any>, orderId: string): Record<string, string> {
    const s = (v: unknown) => (v == null ? '' : String(v));
    const items: any[] = Array.isArray(order['items']) ? order['items'] : [];
    const itemCount = items.reduce((n, it) => n + (Number(it?.quantity) || 0), 0);
    const itemsList = items
      .map((it) => {
        const variant = s(it?.variantName ?? it?.variant).trim();
        const addons = (Array.isArray(it?.addons) ? it.addons : [])
          .map((a: any) => s(typeof a === 'string' ? a : a?.name).trim())
          .filter(Boolean);
        return `${Number(it?.quantity) || 1}x ${s(it?.name)}${variant ? ` (${variant})` : ''}${addons.length ? ` + ${addons.join(', ')}` : ''}`;
      })
      .join(', ');
    const a = order['deliveryAddress'] ?? {};
    const address = [a?.street, a?.additionalDetails, a?.city].filter(Boolean).join(', ');
    return {
      type: 'new_order',
      orderId,
      orderMongoId: orderId,
      orderDisplayId: s(order['order_id'] ?? order['orderId'] ?? orderId),
      customerName: s(order['customerName']),
      itemCount: s(itemCount),
      itemsList,
      address,
      total: rupeesText(order['pricing']?.['total'] ?? order['total'] ?? ''),
      paymentMethod: s(order['payment']?.['method'] ?? order['paymentMethod'] ?? ''),
      acceptanceDeadlineAt: s(order['acceptanceDeadlineAt'] ?? ''),
      // The customer's note to the kitchen; the native overlay shows it under the items.
      note: s(order['note']).trim(),
    };
  }

  private static _body(order: Record<string, any>): string {
    const rawRef = order['order_id'] ?? order['orderId'];
    const ref = rawRef == null ? null : String(rawRef);
    const total = order['total'];
    const parts: string[] = [
      ...(ref != null && ref.length > 0 ? [`Order #${ref}`] : []),
      ...(typeof total === 'number' ? [`Total: Rs.${rupees(total)}`] : []),
    ];
    return parts.length === 0 ? 'Tap to review the order.' : parts.join('  ·  ');
  }
}
