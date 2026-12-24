import { Platform } from 'react-native';
import firebase from '@react-native-firebase/app';
import messaging, { type FirebaseMessagingTypes } from '@react-native-firebase/messaging';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { AppConstants } from '../../core/constants/app_constants';
import { StreamController, type Stream } from '../../core/state/riverpod';
import type { AccountRemoteDataSource } from '../../data/datasources/account_remote_datasource';
import type { UserModel } from '../../data/models/user_model';
import { ReceivedPushStore } from './received_push_store';
import { PromoBannerModel } from '../../data/models/promo_banner_model';
import { RouteNames } from '../../presentation/navigation/route_names';

/**
 * Fired when a push should navigate somewhere. The router listens to this
 * rather than the service reaching into navigation itself.
 */
export type PushDeepLinkHandler = (link: PushDeepLink) => void;

/**
 * A routed push.
 *
 * Payloads carry `data.type` (`order_created`,
 * `order_created_pending_payment`, `payment_success`) plus `orderId`,
 * `orderMongoId` and a `link` like `/food/user/orders/<id>`.
 */
export class PushDeepLink {
  readonly type: string;
  readonly orderId: string | null;
  readonly orderMongoId: string | null;
  readonly link: string | null;
  /** Chat pushes: who wrote, from the reader's side — `support` or `rider`. */
  readonly peerRole: string | null;
  /** Order pushes: the status the order moved to. */
  readonly orderStatus: string | null;

  constructor(p: { orderStatus?: string | null; type: string; orderId?: string | null; orderMongoId?: string | null; link?: string | null; peerRole?: string | null }) {
    this.type = p.type;
    this.orderId = p.orderId ?? null;
    this.orderMongoId = p.orderMongoId ?? null;
    this.link = p.link ?? null;
    this.peerRole = p.peerRole ?? null;
    this.orderStatus = p.orderStatus ?? null;
  }

  /** An order called off by the restaurant or support, not by the customer. */
  get isOrderCancelledForCustomer(): boolean {
    const status = this.orderStatus ?? '';
    return status.startsWith('cancelled') && status !== 'cancelled_by_user' && !this.isChat;
  }

  /**
   * The id to open a tracking screen with — the Mongo id is what
   * `GET /food/orders/:orderId` expects.
   */
  get trackableOrderId(): string | null {
    return this.orderMongoId ?? this.orderId;
  }

  /** A chat message from the rider or support — opens that chat. */
  get isChat(): boolean {
    // The server sends `type: 'chat'` with `event: 'chat_message'`; fromData
    // folds the event into the type for older builds' sake.
    return this.type === 'chat_message' || this.type === 'chat';
  }

  /**
   * Where a tap (tray push or inbox row) lands — never nowhere (QA #135).
   * Chat is opened by the caller (it needs ChatArgs). Wallet/refund → wallet,
   * referral → referral, order event → tracking, a linked page → that page,
   * offer/coupon → offers, anything else → home (the notifications list is hidden).
   * May return an http(s) URL from an admin campaign link.
   */
  get route(): string {
    const t = this.type.toLowerCase();
    const id = this.trackableOrderId;
    if (t.includes('wallet') || t.includes('refund') || t.includes('cashback')) return RouteNames.wallet;
    if (t.includes('referral') || t.includes('refer_')) return RouteNames.referral;
    // An unlocked reward: named order_* but about a coupon, not an order.
    if (t === 'order_offer_unlocked') return RouteNames.allOffers;
    if (this.isOrderEvent && id != null && id.length > 0) return `/orders/track/${id}`;
    const linked = PushDeepLink.appRoute(this.link);
    if (linked != null) return linked;
    if (t.includes('offer') || t.includes('coupon') || t.includes('promo')) return RouteNames.allOffers;
    return RouteNames.home;
  }

  /** A server link (`/food/user/orders/<id>`, `/food/user/wallet`, a campaign) as an app route. */
  static appRoute(link: string | null | undefined): string | null {
    const l = (link ?? '').trim().replace(/^\/food\/user(?=\/)/, '');
    if (l.length === 0) return null;
    const order = /^\/orders?\/([A-Za-z0-9_-]+)$/.exec(l);
    if (order != null) return `/orders/details/${order[1]}`;
    return PromoBannerModel.resolveLink(l);
  }

  get isOrderEvent(): boolean {
    return (
      this.type.startsWith('order_') ||
      this.type.startsWith('delivery_') ||
      this.type === 'payment_success' ||
      this.type === 'delivery_accepted'
    );
  }

  static fromData(data: Record<string, any>): PushDeepLink {
    const s = (v: unknown) => (v == null ? null : `${v}`);
    return new PushDeepLink({
      type: `${data['type'] ?? ''}`,
      orderId: s(data['orderId']),
      orderMongoId: s(data['orderMongoId']),
      link: s(data['link']),
      peerRole: s(data['peerRole']),
      orderStatus: s(data['orderStatus']),
    });
  }
}

/** Ensures Firebase is initialized before any FCM calls. */
export async function ensureFirebaseInitialized(): Promise<boolean> {
  if (firebase.apps.length > 0) return true;
  // RN: the default app is created natively from google-services.json /
  // GoogleService-Info.plist; reaching here means that config is missing, so
  // go straight to the AppConstants options (Flutter's fallback path).
  console.log('[FCM] Firebase.initializeApp() started');
  console.log('[FCM] Standard Firebase initializeApp failed: no native config. Using AppConstants FirebaseOptions...');
  try {
    await firebase.initializeApp({
      apiKey: AppConstants.firebaseApiKey,
      appId: AppConstants.firebaseAppId,
      messagingSenderId: AppConstants.firebaseMessagingSenderId,
      projectId: AppConstants.firebaseProjectId,
      databaseURL: AppConstants.firebaseDatabaseUrl,
    });
    console.log('[FCM] Firebase Initialized');
    return true;
  } catch (fallbackErr) {
    console.log(`[FCM] Firebase initialization failed: ${fallbackErr}`);
    return false;
  }
}

function titleOf(message: FirebaseMessagingTypes.RemoteMessage): string {
  return `${message.notification?.title ?? message.data?.['title'] ?? 'Order Update'}`;
}

function bodyOf(message: FirebaseMessagingTypes.RemoteMessage): string {
  return `${message.notification?.body ?? message.data?.['body'] ?? ''}`;
}

/**
 * Background handler.
 *
 * Registered from `main.tsx` via `messaging().setBackgroundMessageHandler`,
 * outside the React tree; initializes Firebase itself.
 */
export async function firebaseMessagingBackgroundHandler(message: FirebaseMessagingTypes.RemoteMessage): Promise<void> {
  await ensureFirebaseInitialized();
  // For the Notifications screen — the server does not keep these yet.
  await ReceivedPushStore.add(message);
  const title = titleOf(message);
  const body = bodyOf(message);
  const payload = { ...(message.data ?? {}) };
  const link = PushDeepLink.fromData(payload);

  console.log(`[FCM] Background Notification Received
Notification Title: ${title}
Notification Body: ${body}
Payload: ${JSON.stringify(payload)}
Order ID: ${link.trackableOrderId ?? 'N/A'}
Notification Type: ${link.type}`);
}

const CHANNEL_ID = 'high_importance_channel';
const CHANNEL_NAME = 'High Importance Notifications';
const CHANNEL_DESCRIPTION = 'This channel is used for order status push notifications.';

/**
 * Firebase Cloud Messaging wiring.
 *
 * Covers all three delivery states:
 *  * **foreground** — system heads-up notification via expo-notifications
 *  * **background** — `onNotificationOpenedApp` when the user taps the tray item
 *  * **terminated** — `getInitialNotification()` on start
 */
export class PushService {
  private static readonly _localFcmKey = 'fcm_token_local';

  constructor(private readonly _account: AccountRemoteDataSource) {}

  private get _messaging(): FirebaseMessagingTypes.Module {
    return messaging();
  }

  private _onMessageSub: (() => void) | null = null;
  private _onOpenedSub: (() => void) | null = null;
  private _onTokenRefreshSub: (() => void) | null = null;
  private _onLocalTapSub: Notifications.Subscription | null = null;

  private _onDeepLink: PushDeepLinkHandler | null = null;

  private readonly _foreground = new StreamController<FirebaseMessagingTypes.RemoteMessage>();
  get onForeground(): Stream<FirebaseMessagingTypes.RemoteMessage> {
    return this._foreground.stream;
  }

  private _token: string | null = null;
  get token(): string | null {
    return this._token;
  }

  private _firebaseInitialized = false;
  private _permissionGranted = false;
  private _backendSaveSuccess = false;

  private _logNotificationDetails(source: string, message: FirebaseMessagingTypes.RemoteMessage) {
    const title = titleOf(message);
    const body = bodyOf(message);
    const payload = { ...(message.data ?? {}) };
    const link = PushDeepLink.fromData(payload);

    console.log(`[FCM] Notification Details (${source}):
Notification Title: ${title}
Notification Body: ${body}
Payload: ${JSON.stringify(payload)}
Order ID: ${link.trackableOrderId ?? 'N/A'}
Notification Type: ${link.type}`);
  }

  /** Shows the notification permission dialog (or reports a permanent denial). */
  async askPermission(onPermanentlyDenied?: (() => void) | null): Promise<void> {
    try {
      // expo's canAskAgain also reads false after a dismissed dialog, so it is not
      // trusted: ask whenever not granted. Android answers at once, without a
      // dialog, only when the user chose "Don't ask again" — then Settings is the way.
      this._log('Permission Requested');
      const status = await Notifications.getPermissionsAsync();
      if (status.status === Notifications.PermissionStatus.GRANTED) {
        this._log('Permission Result: granted');
        this._permissionGranted = true;
      } else {
        const askedAt = Date.now();
        const requested = await Notifications.requestPermissionsAsync();
        if (requested.status === Notifications.PermissionStatus.GRANTED) {
          this._log('Permission Result: granted');
          this._permissionGranted = true;
        } else if (Date.now() - askedAt < 500) {
          // ponytail: 500ms "no dialog was shown" heuristic; Android gives no direct signal.
          this._log('Permission Result: permanentlyDenied');
          onPermanentlyDenied?.();
        } else {
          this._log('Permission Result: denied');
        }
      }

      const fcmStatus = await this._messaging.requestPermission({ alert: true, badge: true, sound: true });
      if (
        fcmStatus === messaging.AuthorizationStatus.AUTHORIZED ||
        fcmStatus === messaging.AuthorizationStatus.PROVISIONAL
      ) {
        this._permissionGranted = true;
      }
    } catch (e) {
      this._log(`Permission request failed: ${e}`);
    }
  }

  /**
   * Wires listeners and fetches the token. Asks for notification permission only
   * when [askPermission] is true; the app root passes false and calls
   * [askPermission] itself once the splash is gone, so no dialog covers the splash.
   */
  async initialize({
    onDeepLink,
    onPermanentlyDenied,
    askPermission = true,
  }: {
    onDeepLink?: PushDeepLinkHandler | null;
    onPermanentlyDenied?: (() => void) | null;
    askPermission?: boolean;
  } = {}): Promise<void> {
    this._onDeepLink = onDeepLink ?? null;

    try {
      this._firebaseInitialized = await ensureFirebaseInitialized();

      // STEP: INITIALIZE LOCAL NOTIFICATIONS FOR SYSTEM HEADS-UP NOTIFICATIONS
      Notifications.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowAlert: true,
          shouldPlaySound: true,
          shouldSetBadge: false,
        }),
      });

      this._onLocalTapSub?.remove();
      this._onLocalTapSub = Notifications.addNotificationResponseReceivedListener((response) => {
        this._log('Notification clicked.');
        const payload = response.notification.request.content.data?.['payload'];
        if (typeof payload === 'string' && payload.length > 0) {
          try {
            const data = JSON.parse(payload) as Record<string, any>;
            const link = PushDeepLink.fromData(data);
            this._onDeepLink?.(link);
          } catch (e) {
            this._log(`Error handling notification tap payload: ${e}`);
          }
        }
      });

      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
          name: CHANNEL_NAME,
          description: CHANNEL_DESCRIPTION,
          importance: Notifications.AndroidImportance.MAX,
          sound: 'default',
          enableVibrate: true,
        });
      }

      if (askPermission) await this.askPermission(onPermanentlyDenied);

      // STEP 3: TOKEN GENERATION
      this._log('Fetching FCM token...');
      const token = await this._messaging.getToken();
      if (token != null && token.length > 0) {
        this._token = token;
        this._log(`Generated Token:\n${token}`);

        // STEP 7: LOCAL STORAGE
        await this._saveTokenLocally(token);

        // STEP 5 & 6: BACKEND REQUEST
        this._backendSaveSuccess = await this._save(token);
      } else {
        this._log('Generated Token: NULL - getToken() returned empty or null');
      }

      // STEP 9: FOREGROUND HANDLER REGISTERED (SHOW SYSTEM HEADS-UP NOTIFICATION VIA EXPO-NOTIFICATIONS)
      this._onMessageSub?.();
      this._onMessageSub = this._messaging.onMessage(async (message) => {
        this._logNotificationDetails('Foreground', message);
        this._log('Foreground message received.');
        await ReceivedPushStore.add(message);

        if (!this._foreground.isClosed) {
          this._foreground.add(message);
        }

        // Data-only pushes refresh the app and are not shown: the customer is
        // shown only the order pushes the server sends with a notification.
        if (message.notification == null && message.data?.['title'] == null) {
          this._log('Data-only message, not displayed.');
          return;
        }
        const title = titleOf(message);
        const body = bodyOf(message);

        this._log('Displaying local notification.');
        try {
          await Notifications.scheduleNotificationAsync({
            identifier: message.messageId,
            content: {
              title,
              body,
              sound: 'default',
              priority: Notifications.AndroidNotificationPriority.HIGH,
              data: { payload: JSON.stringify(message.data ?? {}) },
            },
            trigger: Platform.OS === 'android' ? { channelId: CHANNEL_ID } : null,
          });
          this._log('Local notification displayed successfully.');
        } catch (e) {
          this._log(`Failed to display local notification: ${e}`);
        }
      });

      // STEP 12: NOTIFICATION CLICK (BACKGROUND)
      this._onOpenedSub?.();
      this._onOpenedSub = this._messaging.onNotificationOpenedApp((message) => {
        this._logNotificationDetails('Background', message);
        this._route(message);
      });

      // STEP 11: TERMINATED NOTIFICATION
      const initial = await this._messaging.getInitialNotification();
      this._log('Initial Message Checked');
      if (initial != null) {
        this._logNotificationDetails('Terminated', initial);
        this._route(initial);
      }

      // STEP 4: TOKEN REFRESH
      this._onTokenRefreshSub?.();
      this._onTokenRefreshSub = this._messaging.onTokenRefresh((newToken) => {
        const oldToken = this._token;
        this._token = newToken;
        this._log(`Token Refreshed\nOld Token:\n${oldToken ?? 'NULL'}\nNew Token:\n${newToken}`);
        void this._saveTokenLocally(newToken).catch(() => {});
        void this._save(newToken);
      });

      console.log('[APP] Notification Service Initialized');

      // STEP 13: SUMMARY
      this._printDebugSummary();
    } catch (e) {
      this._log(`initialize failed: ${e}`);
    }
  }

  /** Registers the device against the signed-in account. Call after login. */
  async registerToken({ user }: { user?: UserModel | null } = {}): Promise<void> {
    try {
      await ensureFirebaseInitialized();
      this._log('Fetching FCM token...');
      const token = await this._messaging.getToken();
      if (token == null || token.length === 0) {
        this._log('ERROR: FCM Token is NULL');
        return;
      }
      this._token = token;
      this._log(`FCM Token Generated:\n${token}`);
      await this._saveTokenLocally(token);
      this._backendSaveSuccess = await this._save(token, { user });
      this._printDebugSummary();
    } catch (e) {
      this._log(`registerToken failed: ${e}`);
    }
  }

  /** App Start launch check (Step 8). */
  async performAppStartCheck({ isLoggedIn, user }: { isLoggedIn: boolean; user?: UserModel | null }): Promise<void> {
    const storedToken = await this.getStoredTokenLocally();
    const currentToken = await this._safeToken();
    this._log(
      `App Launch Check:\nLogged In: ${isLoggedIn}\nUser ID: ${user?.id ?? 'N/A'}\nPhone: ${user?.phone ?? 'N/A'}\nStored Token: ${storedToken ?? 'NULL'}\nCurrent Firebase Token: ${currentToken ?? 'NULL'}`,
    );

    if (currentToken != null && currentToken.length > 0) {
      await this._saveTokenLocally(currentToken);
      if (isLoggedIn || user != null) {
        this._log('Registering FCM token on fresh launch...');
        await this.registerToken({ user });
      }
    }
  }

  /**
   * Unregisters on logout — the device must stop being targeted at all
   * three levels (backend record, Firebase-issued token, local cache), plus
   * any tray notification still showing from the outgoing session.
   *
   * Idempotent: reads the token from local storage rather than
   * `messaging().getToken()`, which would silently mint a *new* token (and
   * undo the `deleteToken` call below) if this runs twice — it does, once
   * from `AuthViewModel.logout` itself and again from the reactive listener
   * in `food_user_application.tsx` that also covers a forced logout on
   * session expiry.
   */
  async unregisterToken(): Promise<void> {
    try {
      await Notifications.dismissAllNotificationsAsync();
    } catch (e) {
      this._log(`cancelAll failed: ${e}`);
    }

    const token = this._token ?? (await this.getStoredTokenLocally());
    if (token == null || token.length === 0) return;

    try {
      await this._account.removeFcmToken(token);
    } catch (e) {
      this._log(`backend unregisterToken failed: ${e}`);
    }
    try {
      await ensureFirebaseInitialized();
      await this._messaging.deleteToken();
    } catch (e) {
      this._log(`deleteToken failed: ${e}`);
    }

    this._token = null;
    await SecureStore.deleteItemAsync(PushService._localFcmKey);
  }

  private async _saveTokenLocally(token: string): Promise<void> {
    this._log('Saving token locally...');
    await SecureStore.setItemAsync(PushService._localFcmKey, token);
    this._log('Local save successful.');
    const readBack = await SecureStore.getItemAsync(PushService._localFcmKey);
    this._log(`Local Token:\n${readBack}`);
  }

  async getStoredTokenLocally(): Promise<string | null> {
    return await SecureStore.getItemAsync(PushService._localFcmKey);
  }

  private async _safeToken(): Promise<string | null> {
    try {
      await ensureFirebaseInitialized();
      return await this._messaging.getToken();
    } catch (_) {
      return null;
    }
  }

  private async _save(token: string, { user }: { user?: UserModel | null } = {}): Promise<boolean> {
    try {
      return await this._account.saveFcmToken(token, { user });
    } catch (e) {
      this._log(`token save skipped: ${e}`);
      return false;
    }
  }

  private _route(message: FirebaseMessagingTypes.RemoteMessage) {
    const link = PushDeepLink.fromData({ ...(message.data ?? {}) });
    this._log('Notification clicked.');
    this._onDeepLink?.(link);
  }

  private _printDebugSummary() {
    console.log(`
=========================
FCM DEBUG SUMMARY
=========================
Firebase Initialized: ${this._firebaseInitialized ? 'YES' : 'NO'}
Permission Granted: ${this._permissionGranted ? 'YES' : 'NO'}
Token Generated: ${this._token != null && this._token.length > 0 ? 'YES' : 'NO'}
Token:
${this._token ?? 'NULL'}
Backend Save Success: ${this._backendSaveSuccess ? 'YES' : 'NO'}
Local Save Success: YES
Notification Channel Created: YES
Foreground Handler Registered: ${this._onMessageSub != null ? 'YES' : 'NO'}
Background Handler Registered: YES
=========================
`);
  }

  dispose() {
    this._onMessageSub?.();
    this._onOpenedSub?.();
    this._onTokenRefreshSub?.();
    this._onLocalTapSub?.remove();
    this._onMessageSub = null;
    this._onOpenedSub = null;
    this._onTokenRefreshSub = null;
    this._onLocalTapSub = null;
    this._foreground.close();
  }

  private _log(msg: string) {
    console.log(`[FCM] ${msg}`);
  }
}
