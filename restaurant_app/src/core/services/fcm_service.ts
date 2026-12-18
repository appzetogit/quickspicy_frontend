import { Platform } from 'react-native';
import type { AxiosInstance } from 'axios';
import messaging, { type FirebaseMessagingTypes } from '@react-native-firebase/messaging';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';

import { ensureFirebaseInitialized } from './firebase_init';
import { AdminCancelAlert } from './admin_cancel_alert';
import { orderCancelledBusProvider } from './socket_service';
import { LocalNotificationService } from './local_notification_service';
import { NewOrderOverlayBridge } from './new_order_overlay_bridge';
import {
  notificationBackgroundResponseHandler,
  orderAcceptActionId,
  orderRejectActionId,
  type NotificationResponse,
} from './order_notification_action_handler';
import { NewOrderAlert } from './new_order_alert';
import { dioProvider } from '../network/dio_client';
import { Provider, type Ref } from '../state/riverpod';
import { navigationRef, router } from '../../ui/router';
import { notificationsControllerProvider } from '../../features/notifications/presentation/controllers/notifications_controller';
import { liveOrdersControllerProvider } from '../../features/orders/presentation/controllers/live_orders_controller';
import { withdrawalsControllerProvider } from '../../features/finance/presentation/controllers/finance_controller';
import { incomingOrderHandoffProvider } from '../../features/orders/presentation/controllers/incoming_order_handoff';
import { rupeesText } from '../utils/money';

type Json = Record<string, any>;

const _kOrderNotificationTypes = new Set([
  'new_order',
  'order_status_update',
  'order_cancelled',
  'cancel_order',
  'order_accepted',
  'order_rejected',
]);

/** The push fields [openNotificationTarget] routes by, kept on a local notification's tap payload. */
const _kTapKeys = ['type', 'event', 'orderId', 'orderMongoId', 'peerRole', 'peerRoleCode', 'peerId', 'link', 'withdrawalId'];

function _encodeTapPayload(data: Json): string {
  const out: Json = {};
  for (const k of _kTapKeys) if (data[k] != null && data[k] !== '') out[k] = String(data[k]);
  return JSON.stringify(out);
}

/**
 * Where a tapped notification goes, for system pushes and inbox rows alike.
 * Routed by `type` (or chat `event`), then by `link`; anything unknown opens
 * the notifications list. Before the splash has picked the first screen the
 * target is held and replayed by [flushPendingNotificationTarget] — otherwise
 * the splash's own go('/orders') wiped a cold-start deep link.
 */
let _pendingTarget: Json | null = null;

export function flushPendingNotificationTarget(ref: Pick<Ref, 'read'>): void {
  const data = _pendingTarget;
  _pendingTarget = null;
  if (data != null) openNotificationTarget(ref, data, { fromInbox: false });
}

export function openNotificationTarget(ref: Pick<Ref, 'read'>, data: Json, { fromInbox = false }: { fromInbox?: boolean } = {}): void {
  if (!fromInbox && router.currentPath === '/') {
    _pendingTarget = data;
    return;
  }
  const type = String(data['type'] ?? '').toLowerCase();
  const event = String(data['event'] ?? '').toLowerCase();
  const link = String(data['link'] ?? '');
  const orderId = _orderIdFromData(data) ?? link.match(/\/orders\/([A-Za-z0-9_-]+)/)?.[1] ?? null;

  if (type === 'chat' || type === 'chat_message' || event === 'chat_message') {
    const role = (_nonEmpty(data['peerRoleCode']) ?? _nonEmpty(data['peerRole']) ?? 'ADMIN').toUpperCase();
    void router.push('/chat', {
      peerRole: role,
      peerId: _nonEmpty(data['peerId']),
      orderId,
      title: role === 'DELIVERY_PARTNER' ? 'Delivery partner' : 'Support',
    });
    return;
  }
  if (type === 'new_order') {
    router.go('/orders');
    if (orderId != null) void ref.read(incomingOrderHandoffProvider.notifier).showById(orderId);
    return;
  }
  if (type.includes('withdraw') || type.includes('payout') || type.includes('settlement')) {
    router.go('/payouts', 'payouts');
    return;
  }
  if (type === 'subscription_billing' || type.includes('invoice')) {
    router.go('/payouts', 'invoices');
    return;
  }
  if (type.includes('review') || type.includes('rating')) {
    void router.push('/complaints', 'reviews');
    return;
  }
  if (type.includes('complaint')) {
    void router.push('/complaints', 'complaints');
    return;
  }
  if (_kOrderNotificationTypes.has(type) || type.startsWith('order_') || type.startsWith('delivery_') || type.startsWith('rider_') || orderId != null) {
    if (orderId != null) void router.push(`/order-details/${orderId}`);
    else router.go('/orders');
    return;
  }
  if (type.startsWith('bank_change')) {
    void router.push('/bank-details');
    return;
  }
  if (type.includes('fssai') || type.startsWith('profile_change') || type.startsWith('restaurant_') || link.includes('fssai')) {
    void router.push('/outlet-info');
    return;
  }
  if (type.startsWith('addon_') || type.startsWith('food_')) {
    router.go('/inventory');
    return;
  }
  if (type.startsWith('campaign') || type.includes('offer') || type.includes('coupon')) {
    void router.push('/offers');
    return;
  }
  // Already on the list when tapped from it: nothing else to open.
  if (!fromInbox) void router.push('/notifications');
}


function _decodeTapPayload(payload: string | null | undefined): Json | null {
  if (payload == null || payload.length === 0) return null;
  try {
    const decoded = JSON.parse(payload);
    return decoded != null && typeof decoded === 'object' && !Array.isArray(decoded) ? decoded : null;
  } catch {
    return null;
  }
}

function _orderIdFromData(data: Json): string | null {
  const raw = data['orderMongoId'] ?? data['orderId'];
  const id = raw == null ? null : String(raw);
  return id == null || id.length === 0 ? null : id;
}

function _nonEmpty(value: unknown): string | null {
  const text = value == null ? null : String(value).trim();
  return text == null || text.length === 0 ? null : text;
}

function _dataOf(message: FirebaseMessagingTypes.RemoteMessage): Json {
  return (message.data ?? {}) as Json;
}

/**
 * Body text for a new-order notification, composed from the data map when the
 * server did not send a ready-made one.
 *
 * A data-only push has no `notification` block, so the only text available is
 * whatever sits in `data`. Falling back to an empty string there produced a
 * notification with a title and no content — which reads as a broken push
 * rather than a missing field. The order details are always present in
 * `data`, so build the text from them instead of depending on the server to
 * pre-format it.
 */
export function buildOrderNotificationBody(data: Json): string {
  const provided = _nonEmpty(data['body']);
  if (provided != null) return provided;

  const lines: string[] = [];
  const items = _nonEmpty(data['itemsList']);
  const rawTotal = _nonEmpty(data['total']);
  const total = rawTotal == null ? null : rupeesText(rawTotal);
  const customer = _nonEmpty(data['customerName']);
  const address = _nonEmpty(data['address']);
  const payment = _nonEmpty(data['paymentMethod']);

  if (items != null) lines.push(items);
  const note = _nonEmpty(data['note']);
  if (note != null) lines.push(`Note: ${note}`);
  if (total != null) {
    lines.push(payment != null ? `Total: Rs.${total}  ·  ${payment}` : `Total: Rs.${total}`);
  }
  if (customer != null) lines.push(customer);
  if (address != null) lines.push(address);

  // Last resort: an order reference beats a blank notification.
  if (lines.length === 0) {
    const ref = _nonEmpty(data['orderDisplayId']) ?? _nonEmpty(data['orderId']);
    if (ref != null) lines.push(`Order #${ref} is waiting for review.`);
  }
  return lines.join('\n');
}

/**
 * Background push handler — has no access to app state, so it needs its own
 * Firebase configuration before touching any Firebase API. RN: register it
 * from `index.ts` with `messaging().setBackgroundMessageHandler`.
 *
 * `new_order` pushes to the restaurant are sent `dataOnly` (no `notification`
 * block) precisely so the OS never auto-displays a plain alert here — that
 * path can't carry the Accept/Reject action buttons. This handler builds that
 * local notification itself instead. Other push types still include a
 * `notification` block and are shown by the OS as before.
 */
export async function firebaseMessagingBackgroundHandler(message: FirebaseMessagingTypes.RemoteMessage): Promise<void> {
  try {
    await ensureFirebaseInitialized();
  } catch {
    // Best-effort — the OS-rendered notification doesn't depend on this.
  }
  const data = _dataOf(message);

  // A cancelled order must take its new-order alert down with it. The
  // customer's own cancel arrives as `order_cancelled`, but support's arrives as
  // a plain `order_status_update` — which this handler used to ignore, so the
  // notification the restaurant had never answered stayed up with its buttons.
  if (isOrderWithdrawnPush(data)) {
    const orderId = _orderIdFromData(data);
    if (orderId != null) {
      try {
        await LocalNotificationService.instance.initialize({ onResponse: () => {}, requestPermission: false });
        await LocalNotificationService.instance.cancelForOrder(orderId);
      } catch {
        // ignore
      }
    }
    return;
  }

  if (data['type'] == null || String(data['type']) !== 'new_order') return;

  // On Android the native layer owns this alert: NewOrderFcmReceiver raises the
  // lock-screen card, or NewOrderNotifier posts the loud fallback when the card
  // cannot draw. Posting here as well put a second notification — with its own
  // Accept/Reject — on top of the card, for the same order.
  if (Platform.OS === 'android') return;

  if (__DEV__) {
    console.log(`[FCM background] new_order push received: ${JSON.stringify(data)}`);
  }

  try {
    // requestPermission: false — no Activity exists here, and asking can throw
    // and abort the whole handler before show() runs. A plain tap here has
    // nothing useful to do, so onResponse is empty.
    await LocalNotificationService.instance.initialize({ onResponse: () => {}, requestPermission: false });
    const orderId = _orderIdFromData(data);
    const shown = await LocalNotificationService.instance.show({
      title: _nonEmpty(data['title']) ?? 'New order received',
      body: buildOrderNotificationBody(data),
      payload: _encodeTapPayload({ type: 'new_order', orderId }),
      isNewOrder: true,
      // Lets NewOrderOverlay take this notification down when its card is up.
      orderId,
    });

    if (__DEV__) {
      console.log(`[FCM background] LocalNotificationService.show() returned ${shown}`);
    }

    // Only take down the OS-rendered copy once ours is provably on screen.
    // The tag is set by the backend and the two must agree.
    if (shown) await cancelFcmTrayCopy(orderId);
  } catch (e) {
    // Deliberately leaves the OS tray copy in place — it is the only thing
    // left telling the restaurant an order arrived.
    if (__DEV__) console.log(`[FCM background] new_order handling threw: ${e}`);
  }
}

/**
 * Whether a push says a new order no longer needs answering here: withdrawn
 * by the customer, cancelled by support, or already accepted or rejected —
 * possibly on another phone logged in to the same restaurant.
 */
export function isOrderWithdrawnPush(data: Json): boolean {
  const type = data['type'] == null ? '' : String(data['type']);
  if (type === 'order_cancelled' || type === 'cancel_order' || type === 'order_taken') {
    return true;
  }
  const rawStatus = data['orderStatus'] ?? data['status'];
  const status = rawStatus == null ? '' : String(rawStatus);
  return type === 'order_status_update' && status.length > 0 && status !== 'created' && status !== 'pending_payment';
}

/**
 * Removes the OS-rendered copy of the new-order push.
 *
 * The push is hybrid: FCM posts a tray notification itself, tagged
 * `order_<id>` by the backend, so ROMs that refuse to start the app in the
 * background still alert the restaurant. Wherever the app's own alert does
 * show, this takes the tray copy down so only one is visible.
 */
export async function cancelFcmTrayCopy(orderId: string | null | undefined): Promise<void> {
  if (orderId == null || orderId.length === 0) return;
  try {
    await Notifications.dismissNotificationAsync(`order_${orderId}`);
  } catch {
    // Worst case the tray copy stays — a duplicate, not a missed order.
  }
}

/**
 * Wraps device push-token registration against the two endpoints the
 * backend exposes for restaurant partners: `/fcm-tokens/mobile/save` and
 * `/fcm-tokens/remove`. Token saves are best-effort — a failure here should
 * never block login or app startup.
 */
export class FcmService {
  constructor(
    private readonly _dio: AxiosInstance,
    private readonly _ref: Ref,
  ) {}

  private get _messaging() {
    return messaging();
  }
  private _foregroundHandlingWired = false;

  /** Responses already acted on — the launch response can also reach the live listener. */
  private readonly _handledResponses = new Set<string>();

  async requestPermission(): Promise<void> {
    try {
      await this._messaging.requestPermission({ alert: true, badge: true, sound: true });
    } catch {
      // Permission prompt failing (e.g. unsupported platform) shouldn't crash startup.
    }
  }

  /**
   * Why the last registration attempt failed, for the diagnostics screen.
   *
   * Every step here used to swallow its error, so a restaurant with no push
   * notifications produced no evidence anywhere — on the device or the server.
   * Keeping the reason costs nothing and turns "notifications don't work"
   * into an answerable question.
   */
  static lastRegistrationError: string | null = null;

  async currentToken(): Promise<string | null> {
    try {
      const token = await this._messaging.getToken();
      if (token == null || token.length === 0) {
        FcmService.lastRegistrationError = 'FCM returned no token for this device';
      }
      return token;
    } catch (e) {
      FcmService.lastRegistrationError = `FCM getToken failed: ${e}`;
      if (__DEV__) console.log(`[FCM] getToken failed: ${e}`);
      return null;
    }
  }

  /**
   * Registers this device against the logged-in restaurant.
   *
   * Retried, because the common failure is a race rather than a permanent
   * fault: this runs immediately after login, and a token save that lands
   * before the access token is readable comes back 401 and was then simply
   * dropped — leaving the restaurant permanently unreachable until the next
   * login happened to win the race. Push is how a restaurant learns it has an
   * order, so one silent miss is worth three cheap retries.
   */
  async saveTokenToServer(): Promise<boolean> {
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt > 0) {
        await new Promise((r) => setTimeout(r, attempt * 2 * 1000));
      }

      const token = await this.currentToken();
      if (token == null || token.length === 0) continue;

      try {
        await this._dio.post('/fcm-tokens/mobile/save', { token });
        FcmService.lastRegistrationError = null;
        console.log(`[FCM] token registered ${token.slice(0, 20)}…`);
        return true;
      } catch (e) {
        FcmService.lastRegistrationError = `Token save failed: ${e}`;
        if (__DEV__) console.log(`[FCM] save attempt ${attempt + 1} failed: ${e}`);
      }
    }
    return false;
  }

  async removeTokenFromServer(): Promise<void> {
    const token = await this.currentToken();
    if (token == null || token.length === 0) return;
    try {
      await this._dio.delete('/fcm-tokens/remove', { data: { token } });
    } catch {
      // Best-effort — logging out should proceed regardless.
    }
  }

  listenForTokenRefresh(onRefresh: () => void): void {
    this._messaging.onTokenRefresh(() => onRefresh());
  }

  /**
   * Sets up everything needed for a push to actually be *visible*:
   * - foreground messages (never auto-displayed by the OS) get shown via
   *   [LocalNotificationService], and a `new_order` also pops an immediate
   *   in-app accept/reject dialog so the restaurant doesn't have to notice
   *   and tap a system notification while the app is already open.
   * - taps on a background/terminated notification, and taps on the local
   *   one we show ourselves, both route through [_navigateForType] straight
   *   to the Order Details screen.
   *
   * Safe to call multiple times — wiring only happens once.
   */
  async initForegroundHandling(): Promise<void> {
    if (this._foregroundHandlingWired) return;
    this._foregroundHandlingWired = true;

    // No prompts here: this runs inside checkSession while the splash is still up.
    // askNotificationPermission (after splash) and askOrderAlertPermissions (Orders) ask instead.
    await LocalNotificationService.instance.initialize({
      onResponse: (r) => this._handleNotificationResponse(r),
      requestPermission: false,
    });

    // The OS can rotate the FCM token at any time (rare, but it happens) —
    // keep the backend's copy in sync or pushes silently stop working.
    this.listenForTokenRefresh(() => void this.saveTokenToServer());

    // Explicitly save the token on initialization in case it wasn't saved yet.
    // Not awaited: its retries (up to ~6s) used to hold the splash.
    void this.saveTokenToServer();

    this._messaging.onMessage(async (message) => {
      const data = _dataOf(message);
      // Keep the bell badge and inbox current with what just arrived.
      void this._ref.read(notificationsControllerProvider.notifier).refresh();
      const notification = message.notification;
      const type = data['type'] == null ? null : String(data['type']);
      const orderId = _orderIdFromData(data);
      const isNewOrder = type === 'new_order';

      // Same path as the socket's cancellation, so one handler rings for it.
      if (AdminCancelAlert.isAdminCancel(data)) {
        this._ref.read(orderCancelledBusProvider).add({ ...data });
      }

      // The same order normally arrives on the socket as well, and whichever
      // lands first rings. The second leg just refreshes the list.
      if (isNewOrder && !NewOrderAlert.claim(orderId)) {
        void this._ref.read(liveOrdersControllerProvider.notifier).refresh();
        return;
      }

      const title =
        _nonEmpty(notification?.title) ??
        _nonEmpty(data['title']) ??
        (isNewOrder ? 'New order received' : 'QuickSpicy Restaurant Partner');
      const body = isNewOrder
        ? buildOrderNotificationBody(data)
        : (_nonEmpty(notification?.body) ?? _nonEmpty(data['body']) ?? '');

      // A data-only push is the server keeping this app current (accepted,
      // ready, picked up...): the restaurant is shown only "New order" and
      // "Order delivered", which come with a notification block. Showing the
      // silent ones put up blank "QuickSpicy Restaurant Partner" alerts.
      const silentPush = notification == null && !isNewOrder;
      if (!silentPush) void LocalNotificationService.instance
        .show({
          title,
          body,
          payload: _encodeTapPayload(data),
          isNewOrder,
          orderId,
          // The app is already in the foreground here, about to show its own
          // "new order" dialog below — a full-screen takeover on top of that
          // races the in-app dialog.
          fullScreenIntent: false,
          // The dialog below rings on a loop until it is answered. Letting
          // the channel chime as well just plays the same file twice.
          silent: isNewOrder,
        })
        .then((shown) => {
          if (__DEV__ && isNewOrder) {
            console.log(`[FCM foreground] LocalNotificationService.show() returned ${shown}`);
          }
          // Cancelled only once ours is provably on screen — same reason as the
          // background handler.
          if (isNewOrder && shown) void cancelFcmTrayCopy(orderId);
        });

      if (type != null && _kOrderNotificationTypes.has(type)) {
        void this._ref.read(liveOrdersControllerProvider.notifier).refresh();
      } else {
        // Withdrawal approved/rejected: the Payouts history should show it now.
        if (type != null && type.includes('withdraw')) {
          void this._ref.read(withdrawalsControllerProvider.notifier).refresh();
        }
        void this._ref.read(notificationsControllerProvider.notifier).refresh();
      }

      // App is already open — surface the order immediately instead of
      // making the restaurant dig it out of the notification tray. Through the
      // handoff, which shares one "already answered" set with the socket and
      // the lock-screen card, so an order that arrived twice asks once.
      if (isNewOrder && orderId != null) {
        void this._ref.read(incomingOrderHandoffProvider.notifier).showById(orderId, { fromLiveEvent: true });
      }
    });

    this._messaging.onNotificationOpenedApp((message) => {
      openNotificationTarget(this._ref, _dataOf(message));
    });

    // Accept launches the app, so when it was TERMINATED the button press
    // arrives as the launch response rather than at the live listener. Without
    // this the app simply opened and the order was never accepted.
    const launchDetails = await LocalNotificationService.instance.launchDetails();
    const launchResponse = launchDetails?.notificationResponse;
    if ((launchDetails?.didNotificationLaunchApp ?? false) && launchResponse != null) {
      this._handleNotificationResponse(launchResponse);
    }

    const initialMessage = await this._messaging.getInitialNotification();
    if (initialMessage != null) {
      // Runs inside the session restore the splash awaits; while the splash
      // is up the target is held and replayed after its go('/orders').
      openNotificationTarget(this._ref, _dataOf(initialMessage));
    }
  }

  /**
   * Sends the restaurant to "Display over other apps" the first time only.
   *
   * Without this grant a new order arriving while the phone is unlocked can
   * only be a heads-up banner — Android refuses to let a full-screen intent
   * take over a device someone is using, so the overlay is the only thing that
   * can show the order over whatever they are doing.
   *
   * Asked once and never again: there is no API to grant it from here, so a
   * restaurant who declines would otherwise be thrown into Settings on every
   * single launch. They can still turn it on from the app's own settings.
   */
  private async _askForOverlayPermissionOnce(): Promise<boolean> {
    if (await NewOrderOverlayBridge.hasPermission()) return false;
    if ((await AsyncStorage.getItem(FcmService._overlayPromptShownKey)) === 'true') return false;
    await AsyncStorage.setItem(FcmService._overlayPromptShownKey, 'true');
    await NewOrderOverlayBridge.requestPermission();
    return true;
  }

  /** The notification dialog — asked right after the splash, for everyone. */
  async askNotificationPermission(): Promise<void> {
    try {
      const n = await Notifications.getPermissionsAsync();
      // Not gated on canAskAgain: it can wrongly read false, and Android silently refuses a real "don't ask again".
      if (!n.granted) await Notifications.requestPermissionsAsync();
    } catch {
      // A failed prompt must not stop the app.
    }
    await this.requestPermission();
  }

  /**
   * The new-order alert permissions, both Settings pages on Android: full-screen
   * intent (Android 14+) and "display over other apps". At most one page per
   * launch so they never stack; asked from Orders, once signed in.
   */
  async askOrderAlertPermissions(): Promise<void> {
    if (Platform.OS !== 'android') return;
    try {
      if (!(await NewOrderOverlayBridge.hasFullScreenIntentPermission())) {
        await NewOrderOverlayBridge.requestFullScreenIntentPermission();
        return;
      }
      await this._askForOverlayPermissionOnce();
    } catch {
      // Best-effort: missing these only downgrades the alert to a heads-up banner.
    }
  }

  private static readonly _overlayPromptShownKey = 'overlay_permission_prompt_shown';

  /**
   * Routes an Accept/Reject action button or a plain notification tap.
   *
   * Shared by the live-tap callback and the cold-start path, because which of
   * the two fires depends only on whether the app happened to be running — and
   * both have to perform the action, not merely open the order.
   *
   * The action is delegated to [notificationBackgroundResponseHandler] so there
   * is exactly one implementation: it is self-contained (reads the token from
   * secure storage, uses its own axios) and behaves identically either way.
   */
  private _handleNotificationResponse(response: NotificationResponse): void {
    if (response.id != null) {
      if (this._handledResponses.has(response.id)) return;
      this._handledResponses.add(response.id);
    }
    const actionId = response.actionId;
    const isAccept = actionId === orderAcceptActionId;
    const isReject = actionId === orderRejectActionId;

    if (isAccept || isReject) {
      void notificationBackgroundResponseHandler(response).then(async () => {
        // The order list is stale the moment the status changes. Awaited now:
        // OrderDetailsScreen takes a fast path straight off this cache, so
        // navigating before it lands re-shows the order with its pre-accept
        // status — and the Accept button with it.
        await this._ref.read(liveOrdersControllerProvider.notifier).refresh();

        // Accept opens the app on Orders, where the accepted order now sits;
        // the details open from its eye button. Reject stays put.
        if (isAccept) {
          if (navigationRef.isReady()) router.go('/orders');
        }
      });
      return;
    }

    openNotificationTarget(this._ref, _decodeTapPayload(response.payload) ?? {});
  }
}

export const fcmServiceProvider = Provider<FcmService>((ref) => {
  return new FcmService(ref.watch(dioProvider), ref);
});
