import { Platform } from 'react-native';
import axios, { type AxiosInstance } from 'axios';
import messaging, { type FirebaseMessagingTypes } from '@react-native-firebase/messaging';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';

import { ensureFirebaseInitialized } from './firebase_init';
import { AppConstants } from '../constants/app_constants';
import { ApiEndpoints } from '../network/api_endpoints';
import { dioProvider } from '../network/dio_client';
import { AppColors } from '../theme/app_colors';
import { Provider, StreamController, type Stream } from '../state/riverpod';
import { tokenStorageProvider, type TokenStorage } from '../storage/token_storage';
import { offerLog } from './socket_service';
import { NewOrderOverlayBridge } from './new_order_overlay_bridge';
/** Lazy: the router pulls in screens and controllers that import this file. */
function routeNotification(data: Record<string, any>, opts: { fromPush: boolean }): void {
  const m = require('./notification_router') as typeof import('./notification_router');
  m.routeNotification(data, opts);
}

type Json = Record<string, any>;

/**
 * FCM diagnostics.
 *
 * Debug builds only. These lines print the full push payload and the raw FCM
 * registration token — on a shipped app anyone with `adb logcat` could read a
 * partner's token (enough to spoof pushes to them) and every order they were
 * offered.
 */
function _fcmLog(message: string): void {
  console.log(message);
}

/**
 * flutter_local_notifications' `NotificationResponse`: what was tapped and
 * the payload the notification carried (a JSON string).
 */
export interface NotificationResponse {
  payload: string | null;
  actionId: string | null;
}

/** expo-notifications response → [NotificationResponse]. */
function _toResponse(r: Notifications.NotificationResponse): NotificationResponse {
  const data = (r.notification.request.content.data ?? {}) as Json;
  const payload =
    typeof data['payload'] === 'string' ? (data['payload'] as string) : Object.keys(data).length ? JSON.stringify(data) : null;
  const actionId = r.actionIdentifier === Notifications.DEFAULT_ACTION_IDENTIFIER ? null : r.actionIdentifier;
  return { payload, actionId };
}

/**
 * The channel every new-order alert this app posts goes out on.
 *
 * A fresh id, deliberately. Android freezes a channel's importance, sound and
 * vibration at creation and ignores every later edit under the same id, so a
 * device that already holds the old channel would keep whatever it was first
 * created with. A new id is the only way a sound/importance change reaches an
 * existing install without a reinstall.
 */
const _newOrdersChannelId = 'new_orders_v2';

/**
 * The dedicated new-order ringtone, `new_order.mp3` — the same file the in-app
 * alert plays. Only this channel uses it. Order status updates and everything
 * else stay on [FcmService._channel] / [_highImportanceChannel] with the
 * device's normal notification sound.
 */
const _newOrderSound = 'new_order.mp3';

interface AndroidNotificationChannel {
  id: string;
  input: Notifications.NotificationChannelInput;
}

const _newOrdersChannel: AndroidNotificationChannel = {
  id: _newOrdersChannelId,
  input: {
    name: 'New Orders',
    description: 'Incoming order offers that require immediate action',
    importance: Notifications.AndroidImportance.HIGH,
    sound: _newOrderSound,
    // Alarm usage, so the alert is still audible with media volume down — the
    // normal state for someone riding with the phone mounted.
    audioAttributes: { usage: Notifications.AndroidAudioUsage.ALARM },
    enableVibrate: true,
  },
};

/**
 * Still created, even though nothing in this app posts to it any more.
 *
 * `order-dispatch.service.js` sends its own tray copy with
 * `androidChannelId: 'incoming_orders_channel_v3'`, and that copy is the only
 * alert a partner gets on ROMs where the background handler never runs.
 * Android silently demotes a notification whose channel does not exist to a
 * low-importance fallback — no heads-up, no sound — so deleting this would
 * switch off the one path that works when ours doesn't. Retire it once the
 * backend literal is moved to [_newOrdersChannelId].
 */
const _legacyServerChannel: AndroidNotificationChannel = {
  id: 'incoming_orders_channel_v3',
  input: {
    name: 'New Orders (server)',
    description: 'Incoming order offers delivered directly by the server',
    importance: Notifications.AndroidImportance.HIGH,
    sound: _newOrderSound,
    audioAttributes: { usage: Notifications.AndroidAudioUsage.ALARM },
    enableVibrate: true,
  },
};

/**
 * The server's tray copy of a new offer (order-dispatch.service.js). SILENT on
 * purpose: the native card loops its own ringtone, and this channel's sound
 * playing alongside it was the second ring. Without the card, the native
 * fallback (NewOrderNotifier, `new_orders_v2`) is the one that rings.
 */
const _serverOfferChannel: AndroidNotificationChannel = {
  id: 'incoming_orders_channel_v4',
  input: {
    name: 'New Orders (server, silent)',
    description: 'Server copy of an order offer — the order card rings, not this',
    importance: Notifications.AndroidImportance.HIGH,
    sound: null,
    enableVibrate: false,
  },
};

/** Category carrying the Accept / Reject buttons of a new-order alert. */
const _newOrderCategory = 'new_order';

/**
 * Stable notification id for an order's incoming alert.
 *
 * Keying on the order id means the withdrawal push can cancel exactly the
 * alert its order raised. Masked positive because Android ids are ints.
 */
export function incomingOrderNotificationId(orderId: string): number {
  let hash = 0;
  for (let i = 0; i < orderId.length; i++) {
    hash = (Math.imul(hash, 31) + orderId.charCodeAt(i)) | 0;
  }
  return hash & 0x7fffffff;
}

function _orderIdOf(data: Json): string | null {
  const raw = data['orderMongoId'] ?? data['orderId'] ?? data['_id'];
  const id = raw == null ? null : String(raw);
  return id == null || id.length === 0 ? null : id;
}

/**
 * Takes down the incoming-order alert for [orderId] wherever it is showing.
 *
 * Safe to call from the background handler, which is the case that matters: the
 * rider whose app is closed is the one the socket `order_claimed` event cannot
 * reach, so this is the only path that clears their screen.
 */
export async function dismissIncomingOrderAlert(orderId: string): Promise<void> {
  try {
    await Notifications.dismissNotificationAsync(String(incomingOrderNotificationId(orderId)));
  } catch {
    // Not showing.
  }
  await cancelFcmTrayCopy(orderId);
  // The native card too (no-op in the headless background task).
  await NewOrderOverlayBridge.dismissFor(orderId);
}

export async function backgroundNotificationResponseHandler(response: NotificationResponse): Promise<void> {
  const payload = response.payload;
  const actionId = response.actionId;

  if (actionId === 'accept' || actionId === 'reject') {
    const orderId = _orderIdOfPayload(payload);
    if (orderId != null) {
      await _respondToOrderFromBackground({ orderId, accept: actionId === 'accept' });
    }
  }
}

function _orderIdOfPayload(payload: string | null): string | null {
  if (payload == null || payload.length === 0) return null;
  try {
    const decoded = JSON.parse(payload);
    if (decoded != null && typeof decoded === 'object' && !Array.isArray(decoded)) {
      const raw = decoded['orderMongoId'] ?? decoded['orderId'] ?? decoded['_id'];
      const id = raw == null ? null : String(raw);
      return id == null || id.length === 0 ? null : id;
    }
  } catch {
    // not JSON
  }
  return payload;
}

async function _respondToOrderFromBackground({ orderId, accept }: { orderId: string; accept: boolean }): Promise<void> {
  try {
    const token = await SecureStore.getItemAsync('access_token');
    if (token != null && token.length > 0) {
      const dio = axios.create({
        baseURL: AppConstants.baseUrl,
        headers: { Authorization: `Bearer ${token}` },
      });
      await dio.patch(accept ? ApiEndpoints.orderAccept(orderId) : ApiEndpoints.orderReject(orderId));
    }
  } catch (e) {
    _fcmLog(`[FCM Background Action] Error responding to order ${orderId}: ${e}`);
  } finally {
    try {
      await Notifications.dismissNotificationAsync(String(incomingOrderNotificationId(orderId)));
    } catch {
      // ignore
    }
  }
}

/**
 * Removes the OS-rendered copy of the new-order push.
 *
 * The push is hybrid: FCM posts a tray notification itself (tag `order_<id>`,
 * set by the backend — the two must stay in sync) so ROMs that refuse to start
 * the app in the background still ring. Wherever OUR alert does manage to show,
 * this takes the tray copy down so the rider sees one alert, not two. FCM posts
 * tagged notifications under id 0, which is how expo-notifications addresses a
 * notification by its identifier.
 */
export async function cancelFcmTrayCopy(orderId: string): Promise<void> {
  try {
    await Notifications.dismissNotificationAsync(`order_${orderId}`);
  } catch {
    // Worst case the tray copy stays — a duplicate, not a lost order.
  }
}

/**
 * Every field the alert needs, read straight off the push. The payload is
 * already in hand the moment the handler runs, so nothing is stored and
 * re-read from elsewhere.
 */
export class NewOrderPush {
  /** The Mongo id — what every API call keys on. Never empty. */
  readonly orderId: string;

  /**
   * The readable code the partner sees ("AZ10567"). The push puts the Mongo
   * id in `orderId` and the readable code in `orderDisplayId`.
   */
  readonly displayId: string;
  readonly earning: string;
  readonly data: Json;

  private constructor(p: { orderId: string; displayId: string; earning: string; data: Json }) {
    this.orderId = p.orderId;
    this.displayId = p.displayId;
    this.earning = p.earning;
    this.data = p.data;
  }

  private static _str(d: Json, keys: string[]): string {
    for (const key of keys) {
      const raw = d[key];
      const value = raw == null ? null : String(raw).trim();
      if (value != null && value.length > 0) return value;
    }
    return '';
  }

  /**
   * Returns null when the push carries no usable order id — without one there
   * is nothing to accept, fetch or de-duplicate, so posting an alert would
   * strand the partner on a notification that can't lead anywhere.
   */
  static parse(data: Json): NewOrderPush | null {
    const orderId = NewOrderPush._str(data, ['orderMongoId', '_id', 'orderId']);
    if (orderId.length === 0) return null;
    return new NewOrderPush({
      orderId,
      displayId: NewOrderPush._str(data, ['orderDisplayId', 'orderNumber']),
      earning: NewOrderPush._str(data, ['riderEarning', 'earnings', 'price']),
      data,
    });
  }

  /** What the partner reads on the notification. */
  get reference(): string {
    return this.displayId.length > 0
      ? this.displayId
      : this.orderId.length > 6
        ? `#${this.orderId.substring(this.orderId.length - 6).toUpperCase()}`
        : this.orderId;
  }

  get storeName(): string {
    return NewOrderPush._str(this.data, ['restaurantName', 'storeName']);
  }
  get orderValue(): string {
    return NewOrderPush._str(this.data, ['total', 'orderValue']);
  }
  get itemCount(): string {
    return NewOrderPush._str(this.data, ['itemsCount', 'itemCount', 'totalItems']);
  }

  get notificationBody(): string {
    const headline = [`Order ${this.reference}`, ...(this.earning.length > 0 ? [`₹${this.earning} earning`] : [])].join(
      ' • ',
    );
    const detail = [
      ...(this.storeName.length > 0 ? [this.storeName] : []),
      ...(this.itemCount.length > 0 ? [`${this.itemCount} items`] : []),
      ...(this.orderValue.length > 0 ? [`₹${this.orderValue} order`] : []),
    ].join(' · ');
    return [headline, 'Tap to view and accept the order.', ...(detail.length > 0 ? [detail] : [])].join('\n');
  }
}

/**
 * Posts the incoming-order notification from [push].
 *
 * Shared by the background handler and the foreground path so both produce an
 * identical alert, on one channel, under one id.
 */
export async function showNewOrderNotification(push: NewOrderPush): Promise<void> {
  _fcmLog('[NEW_ORDER_NOTIFICATION] creating notification');
  _fcmLog(`[NEW_ORDER_NOTIFICATION] orderId = ${push.orderId}`);
  _fcmLog(`[NEW_ORDER_NOTIFICATION] channel = ${_newOrdersChannelId}`);
  _fcmLog('[NEW_ORDER_NOTIFICATION] importance = HIGH');

  const body = push.notificationBody;
  await Notifications.scheduleNotificationAsync({
    // Keyed on the order, so the same order arriving twice REPLACES its own
    // notification instead of stacking a second one.
    identifier: String(incomingOrderNotificationId(push.orderId)),
    content: {
      title: '🔔 New Order Received!',
      body,
      sound: _newOrderSound,
      priority: Notifications.AndroidNotificationPriority.HIGH,
      color: AppColors.primary,
      categoryIdentifier: _newOrderCategory,
      interruptionLevel: 'timeSensitive',
      // The full payload rides along, so the tap handler has the order id
      // without needing any stored copy.
      data: { payload: JSON.stringify(push.data) },
    },
    trigger: Platform.OS === 'android' ? { channelId: _newOrdersChannel.id } : null,
  });
}

/**
 * Background push handler. RN: must also be registered from `index.ts` with
 * `messaging().setBackgroundMessageHandler` so it runs while the app is killed.
 */
export async function firebaseMessagingBackgroundHandler(message: FirebaseMessagingTypes.RemoteMessage): Promise<void> {
  await ensureFirebaseInitialized();
  const data = (message.data ?? {}) as Json;

  _fcmLog('[FCM] MESSAGE RECEIVED');
  _fcmLog(`[FCM] messageId = ${message.messageId}`);
  _fcmLog(`[FCM] notification = ${message.notification?.title} / ${message.notification?.body}`);
  _fcmLog(`[FCM] data = ${JSON.stringify(data)}`);

  // Another partner accepted first — pull the alert down instead of leaving it
  // ringing until its own countdown expires.
  if (data['type'] === 'order_taken') {
    const orderId = _orderIdOf(data);
    if (orderId != null) await dismissIncomingOrderAlert(orderId);
    return;
  }

  _fcmLog(`[NEW_ORDER] type = ${data['type']}`);
  if (data['type'] !== 'new_order') return;

  const push = NewOrderPush.parse(data);
  if (push == null) {
    _fcmLog('[NEW_ORDER] orderId = MISSING — push carries no order id, nothing to show');
    return;
  }
  _fcmLog(`[NEW_ORDER] orderId = ${push.orderId}`);
  _fcmLog(`[NEW_ORDER] earning = ${push.earning}`);

  // Android: the server's hybrid push already posts the tray copy on
  // `incoming_orders_channel_v3`; posting from here as well put a second
  // notification on top of it. iOS still renders the APNs alert the server
  // sends, and tapping it routes through onNotificationOpenedApp.
  if (Platform.OS === 'android') {
    _fcmLog('[NEW_ORDER_NOTIFICATION] handled natively — JS posts nothing');
    return;
  }
}

/**
 * The backend's FCM_DEFAULT_CHANNEL_ID, used for every push that is NOT a
 * new-order alert (order status updates and the like).
 *
 * Those arrive WITH a notification block, so the OS renders them against this id
 * directly. Android silently ignores an unknown channel id and drops back to a
 * low-importance default, so never creating this one left every status update
 * without a heads-up — indistinguishable from the push not arriving at all.
 */
const _highImportanceChannel: AndroidNotificationChannel = {
  id: 'high_importance_channel',
  input: {
    name: 'Order updates',
    description: 'Order status updates and alerts',
    importance: Notifications.AndroidImportance.MAX,
  },
};

export class FcmService {
  constructor(
    private readonly _dio: AxiosInstance,
    private readonly _tokenStorage: TokenStorage,
  ) {}

  private readonly _notificationTapController = new StreamController<Json>();
  private readonly _notificationReceivedController = new StreamController<Json>();
  private readonly _subscriptions: Array<() => void> = [];

  get onNotificationTap(): Stream<Json> {
    return this._notificationTapController.stream;
  }

  get onNotificationReceived(): Stream<Json> {
    return this._notificationReceivedController.stream;
  }

  private static readonly _channel: AndroidNotificationChannel = {
    id: 'orders_channel',
    input: {
      name: 'Order Updates',
      description: 'New order alerts and delivery status updates',
      importance: Notifications.AndroidImportance.MAX,
    },
  };

  async initialize(): Promise<void> {
    await ensureFirebaseInitialized();
    messaging().setBackgroundMessageHandler(firebaseMessagingBackgroundHandler);
    // The notification permission is asked right after the splash (LocationService.promptOnStartup), not here.

    // Foreground notifications are shown as heads-up, like the Flutter plugin —
    // but only for a signed-in rider. A push that slips through after logout
    // (token removal failed offline, or a message already in flight) is dropped.
    Notifications.setNotificationHandler({
      handleNotification: async () => {
        const show = await this._signedIn();
        return { shouldShowAlert: show, shouldPlaySound: show, shouldSetBadge: false };
      },
    });

    await Notifications.setNotificationCategoryAsync(_newOrderCategory, [
      { identifier: 'accept', buttonTitle: 'Accept', options: { opensAppToForeground: true } },
      { identifier: 'reject', buttonTitle: 'Reject', options: { opensAppToForeground: true } },
    ]);
    const responseSub = Notifications.addNotificationResponseReceivedListener((r) =>
      this._handleNotificationResponse(_toResponse(r)),
    );
    this._subscriptions.push(() => responseSub.remove());

    if (Platform.OS === 'android') {
      for (const c of [FcmService._channel, _highImportanceChannel, _newOrdersChannel, _legacyServerChannel, _serverOfferChannel]) {
        await Notifications.setNotificationChannelAsync(c.id, c.input);
      }
      _fcmLog(`[NOTIFICATION_CHANNEL] id = ${_newOrdersChannelId}`);
      _fcmLog('[NOTIFICATION_CHANNEL] importance = HIGH');
      _fcmLog('[NOTIFICATION_CHANNEL] sound = new_order.mp3 (alarm usage)');
      _fcmLog('[NOTIFICATION_CHANNEL] vibration = enabled');
    }

    await this.ensureAndroidAlertPermissions();

    const launchResponse = await Notifications.getLastNotificationResponseAsync();
    if (launchResponse != null) {
      const response = _toResponse(launchResponse);
      _fcmLog(`[FCM] NOTIFICATION TAPPED (App Launch): ${response.payload}`);
      void this._handleNotificationResponse(response);
    }

    this._subscriptions.push(messaging().onMessage((m) => this._showForegroundNotification(m)));
    this._subscriptions.push(messaging().onNotificationOpenedApp((m) => this._handleNotificationOpen(m)));

    const initialMessage = await messaging().getInitialNotification();
    if (initialMessage != null) {
      _fcmLog(`[FCM] NOTIFICATION TAPPED (Initial Message): ${JSON.stringify(initialMessage.data)}`);
      this._handleNotificationOpen(initialMessage);
    }

    this._subscriptions.push(
      messaging().onTokenRefresh((token) => {
        _fcmLog(`[FCM] FCM TOKEN REFRESHED: ${token}`);
        // A refresh after logout (deleteToken mints a new one) must not be
        // stored as this device's token for the next session to inherit.
        void this._signedIn().then((signedIn) => {
          if (signedIn) void this._saveToken(token);
        });
      }),
    );
  }

  /**
   * RN: Android 14's full-screen-intent grant has no expo API; the new-order
   * channel is HIGH importance so the alert still shows heads-up.
   */
  async ensureAndroidAlertPermissions(): Promise<void> {
    if (Platform.OS !== 'android') return;
  }

  private async _handleNotificationResponse(response: NotificationResponse): Promise<void> {
    const payload = response.payload;
    const actionId = response.actionId;
    _fcmLog(`[FCM] NOTIFICATION TAPPED: payload=${payload}, actionId=${actionId}`);

    if (actionId === 'accept') {
      const orderId = this._orderIdFromPayload(payload);
      if (orderId != null) {
        await this._respondToOrder({ orderId, accept: true });
        await dismissIncomingOrderAlert(orderId);
      }
      if (payload != null) this._handleLocalNotificationPayload(payload);
      return;
    }

    if (actionId === 'reject') {
      const orderId = this._orderIdFromPayload(payload);
      if (orderId != null) {
        await this._respondToOrder({ orderId, accept: false });
        await dismissIncomingOrderAlert(orderId);
      }
      return;
    }

    if (payload != null) {
      this._handleLocalNotificationPayload(payload);
      routeNotification(this._payloadData(payload), { fromPush: true });
    }
  }

  private _payloadData(payload: string): Json {
    try {
      const decoded = JSON.parse(payload);
      if (decoded != null && typeof decoded === 'object' && !Array.isArray(decoded)) return decoded;
    } catch {
      // not JSON
    }
    return { orderId: payload };
  }

  private _orderIdFromPayload(payload: string | null): string | null {
    if (payload == null || payload.length === 0) return null;
    try {
      const decoded = JSON.parse(payload);
      if (decoded != null && typeof decoded === 'object' && !Array.isArray(decoded)) {
        const raw = decoded['orderMongoId'] ?? decoded['orderId'];
        const id = raw == null ? null : String(raw);
        return id == null || id.length === 0 ? null : id;
      }
    } catch {
      // not JSON
    }
    return payload;
  }

  private async _respondToOrder({ orderId, accept }: { orderId: string; accept: boolean }): Promise<void> {
    try {
      await this._dio.patch(accept ? ApiEndpoints.orderAccept(orderId) : ApiEndpoints.orderReject(orderId));
    } catch {
      // ignore
    }
  }

  private _handleLocalNotificationPayload(payload: string): void {
    try {
      const decoded = JSON.parse(payload);
      if (decoded != null && typeof decoded === 'object' && !Array.isArray(decoded)) {
        this._notificationTapController.add({ ...decoded });
        return;
      }
    } catch {
      // not JSON
    }
    this._notificationTapController.add({ orderId: payload });
  }

  /** Whether a rider session exists on this device. */
  private async _signedIn(): Promise<boolean> {
    try {
      return await this._tokenStorage.hasAccessToken();
    } catch {
      return false;
    }
  }

  async registerToken(): Promise<void> {
    // Called on every resume, including on the login screen after a logout —
    // getToken() would mint a fresh token there and undo the logout's removal.
    if (!(await this._signedIn())) return;
    void NewOrderOverlayBridge.setSignedOut(false);
    let token: string | null;
    try {
      token = await messaging().getToken();
    } catch (e) {
      // SERVICE_NOT_AVAILABLE when offline or without Play services;
      // onTokenRefresh delivers it once FCM is reachable.
      _fcmLog(`[FCM] FCM TOKEN UNAVAILABLE: ${e}`);
      return;
    }
    if (token == null || token.length === 0) {
      _fcmLog('[FCM] FCM TOKEN GENERATED: none returned');
      return;
    }
    _fcmLog(`[FCM] FCM TOKEN GENERATED: ${token}`);
    await this._saveToken(token);
  }

  private async _saveToken(token: string): Promise<void> {
    await this._tokenStorage.saveFcmToken(token);
    _fcmLog(`[FCM] FCM TOKEN SENT TO BACKEND: ${token}`);
    try {
      await this._dio.post(ApiEndpoints.fcmTokenSaveMobile, { token, platform: 'mobile' });
      _fcmLog(`[FCM] FCM TOKEN SAVED SUCCESSFULLY: ${token}`);
    } catch (e) {
      _fcmLog(`[FCM] FCM TOKEN SAVE FAILED: ${token} — ${e}`);
    }
  }

  /**
   * Stops this device receiving the rider's pushes. Order matters: the native
   * receiver is told first, so even a push already in flight is not shown.
   * Returns the token that was removed (for the logout call to detach too).
   */
  async removeToken({ server = true }: { server?: boolean } = {}): Promise<string | null> {
    await NewOrderOverlayBridge.setSignedOut(true);
    void NewOrderOverlayBridge.dismiss();
    let token: string | null | undefined = await this._tokenStorage.getFcmToken();
    if (token == null || token.length === 0) {
      try {
        token = await messaging().getToken();
      } catch {
        token = null;
      }
    }

    // Skipped after a refused session: the call would 401 and re-trigger the
    // forced logout. deleteToken below invalidates the token at FCM anyway.
    if (server) {
      try {
        await this._dio.delete(ApiEndpoints.fcmTokenRemove, {
          data: token != null && token.length > 0 ? { token } : undefined,
        });
      } catch {
        // ignore
      }
    }
    try {
      await messaging().deleteToken();
    } catch {
      // ignore
    }
    try {
      await this._tokenStorage.clearFcmToken();
      // Whatever the previous session left in the tray (offers, chats).
      await Notifications.dismissAllNotificationsAsync();
    } catch {
      // ignore
    }
    return token != null && token.length > 0 ? token : null;
  }

  private async _showForegroundNotification(message: FirebaseMessagingTypes.RemoteMessage): Promise<void> {
    const data = (message.data ?? {}) as Json;
    if (!(await this._signedIn())) {
      _fcmLog(`[FCM] dropped push type=${data['type']} — no rider signed in`);
      return;
    }
    offerLog(`foreground push type=${data['type']} id=${_orderIdOf(data)} display=${data['orderDisplayId']}`);
    _fcmLog(`[FCM] FCM MESSAGE RECEIVED: ${JSON.stringify(data)}`);
    this._notificationReceivedController.add(data);

    if (data['type'] === 'order_taken') {
      const orderId = _orderIdOf(data);
      if (orderId != null) {
        void Notifications.dismissNotificationAsync(String(incomingOrderNotificationId(orderId))).catch(() => {});
      }
      return;
    }

    if (data['type'] === 'new_order') return;
    const notification = message.notification;
    if (notification == null) return;
    void Notifications.scheduleNotificationAsync({
      content: {
        title: notification.title ?? null,
        body: notification.body ?? null,
        priority: Notifications.AndroidNotificationPriority.HIGH,
        // The whole data map, so a tap knows what it was for (a chat message,
        // not just "some order").
        data: { payload: JSON.stringify(data) },
      },
      trigger: Platform.OS === 'android' ? { channelId: FcmService._channel.id } : null,
    }).catch(() => {});
    _fcmLog(`[FCM] NOTIFICATION DISPLAYED: ${notification.title}`);
  }

  private _handleNotificationOpen(message: FirebaseMessagingTypes.RemoteMessage): void {
    const data = (message.data ?? {}) as Json;
    offerLog(`notification tapped type=${data['type']} id=${_orderIdOf(data)}`);
    _fcmLog(`[FCM] NOTIFICATION TAPPED: ${JSON.stringify(data)}`);
    this._notificationTapController.add(data);
    routeNotification(data, { fromPush: true });
  }

  dispose(): void {
    for (const unsub of this._subscriptions) unsub();
    this._subscriptions.length = 0;
    this._notificationTapController.close();
    this._notificationReceivedController.close();
  }
}

export const fcmServiceProvider = Provider<FcmService>((ref) => {
  const service = new FcmService(ref.read(dioProvider), ref.read(tokenStorageProvider));
  ref.onDispose(() => service.dispose());
  return service;
});
