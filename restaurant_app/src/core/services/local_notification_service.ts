import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';

import { NewOrderOverlayBridge } from './new_order_overlay_bridge';
import {
  orderAcceptActionId,
  orderRejectActionId,
  type NotificationResponse,
} from './order_notification_action_handler';

/** flutter_local_notifications' `NotificationAppLaunchDetails`. */
export interface NotificationAppLaunchDetails {
  didNotificationLaunchApp: boolean;
  notificationResponse: NotificationResponse | null;
}

interface AndroidNotificationChannel {
  id: string;
  name: string;
  description: string;
  importance: Notifications.AndroidImportance;
  sound?: string;
}

/** Category carrying the Accept / Reject buttons of a new-order alert. */
const _newOrderCategory = 'new_order_actions';

/** expo-notifications response → [NotificationResponse]. */
export function toNotificationResponse(r: Notifications.NotificationResponse): NotificationResponse {
  const data = (r.notification.request.content.data ?? {}) as Record<string, any>;
  const payload = typeof data['payload'] === 'string' ? (data['payload'] as string) : null;
  const actionId = r.actionIdentifier === Notifications.DEFAULT_ACTION_IDENTIFIER ? null : r.actionIdentifier;
  return {
    actionId,
    payload,
    id: `${r.notification.request.identifier}|${r.actionIdentifier}|${r.notification.date}`,
  };
}

/**
 * Displays a system notification for FCM messages that arrive while the
 * app is in the foreground — Android/iOS never auto-display those (only
 * background/terminated pushes with a `notification` block do), so without
 * this the restaurant would never see a "new order" alert while the app is
 * open.
 *
 * Every channel the backend can name must be created here. Android silently
 * ignores an unknown channel id and falls back to a low-importance default, so
 * a mismatch looks exactly like the push never arriving. The backend uses
 * `high_importance_channel` for ordinary alerts (FCM_DEFAULT_CHANNEL_ID) and
 * omits the channel entirely for data-only new-order pushes, where the app
 * picks its own — see `Backend/src/core/notifications/firebase.service.js`.
 */
export class LocalNotificationService {
  private constructor() {}
  static readonly instance = new LocalNotificationService();

  private _initialized = false;
  private _responseSub: Notifications.Subscription | null = null;

  private static readonly _defaultChannel: AndroidNotificationChannel = {
    id: 'default',
    name: 'General notifications',
    description: 'Order updates and general alerts from QuickSpicy Restaurant Partner.',
    importance: Notifications.AndroidImportance.HIGH,
  };

  /**
   * The backend's FCM_DEFAULT_CHANNEL_ID. Order status updates arrive WITH a
   * notification block, so the OS renders them against this id directly — and
   * the app previously never created it, leaving those alerts on Android's
   * fallback channel with no heads-up display.
   */
  private static readonly _highImportanceChannel: AndroidNotificationChannel = {
    id: 'high_importance_channel',
    name: 'Order updates',
    description: 'Order status updates and alerts from QuickSpicy Restaurant Partner.',
    importance: Notifications.AndroidImportance.MAX,
  };

  // Android locks a channel's sound/importance the first time it's created —
  // creating it again with the same id and different settings is silently
  // ignored. Any device that already got this channel from an earlier build is
  // stuck with that old sound forever, so changing the ringtone means changing
  // the id too. _v3 is the move to the current new-order ringtone (now assets/audio/new_order.mp3). Whenever this id
  // changes, `androidChannelId` in the backend's order.helpers.js has to change
  // with it — a mismatch there still delivers the push, it just lands silently.
  private static readonly _newOrderChannel: AndroidNotificationChannel = {
    id: 'new_order_channel_v3',
    name: 'Order Alerts',
    description: 'High priority alerts for new orders.',
    importance: Notifications.AndroidImportance.MAX,
    sound: 'new_order.mp3',
  };

  private static async _createChannel(c: AndroidNotificationChannel): Promise<void> {
    await Notifications.setNotificationChannelAsync(c.id, {
      name: c.name,
      description: c.description,
      importance: c.importance,
      ...(c.sound != null ? { sound: c.sound } : {}),
    });
  }

  /**
   * The notification id a new-order alert is posted under.
   *
   * Java's `String.hashCode`, reimplemented — `NewOrderOverlay.notificationId()`
   * on the Kotlin side computes the same value to cancel this notification from
   * a process that cannot see the JS runtime that posted it.
   */
  static notificationIdFor(orderId: string): number {
    let hash = 0;
    for (let i = 0; i < orderId.length; i++) {
      hash = (Math.imul(31, hash) + orderId.charCodeAt(i)) >>> 0;
    }
    return hash & 0x7fffffff;
  }

  /**
   * [requestPermission] must be false when called from a background handler.
   *
   * There is no Activity there, so asking for the notification permission can
   * throw or hang — and since the background handler wraps this whole call in a
   * try/catch, a throw here meant initialization never completed, show() was
   * never reached, and the failure was swallowed silently. The permission is a
   * startup concern anyway: by the time a push arrives it has already been
   * granted or denied.
   */
  async initialize({
    onResponse,
    requestPermission = true,
  }: {
    onResponse: (response: NotificationResponse) => void;
    requestPermission?: boolean;
  }): Promise<void> {
    if (this._initialized) return;

    // RN: expo-notifications only displays a notification posted while the app
    // is in the foreground when a handler says so (Flutter's plugin always did).
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowAlert: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });

    // Accept opens the app: the restaurant has just taken the order and needs
    // to start preparing it, so landing them on the order is the point.
    // Reject deliberately does NOT launch the app — declining an order should
    // not drag the restaurant out of whatever they were doing.
    await Notifications.setNotificationCategoryAsync(_newOrderCategory, [
      { identifier: orderAcceptActionId, buttonTitle: 'Accept & Prepare', options: { opensAppToForeground: true } },
      { identifier: orderRejectActionId, buttonTitle: 'Reject', options: { opensAppToForeground: false } },
    ]);

    this._responseSub?.remove();
    this._responseSub = Notifications.addNotificationResponseReceivedListener((r) => {
      onResponse(toNotificationResponse(r));
    });

    if (Platform.OS === 'android') {
      await LocalNotificationService._createChannel(LocalNotificationService._defaultChannel);
      await LocalNotificationService._createChannel(LocalNotificationService._highImportanceChannel);
      await LocalNotificationService._createChannel(LocalNotificationService._newOrderChannel);
    }

    // Set once the categories and channels really exist, and BEFORE the
    // permission request below — that request is optional and must never be
    // able to leave the service permanently uninitialized.
    this._initialized = true;

    if (requestPermission) {
      try {
        await Notifications.requestPermissionsAsync();

        // Android 14+ revokes USE_FULL_SCREEN_INTENT by default for apps that
        // are not phone/alarm apps, even with the manifest entry — so a
        // full-screen alert silently downgrades to an ordinary heads-up banner
        // without this explicit grant. No-op on older versions or once granted.
        if (!(await NewOrderOverlayBridge.hasFullScreenIntentPermission())) {
          await NewOrderOverlayBridge.requestFullScreenIntentPermission();
        }
      } catch (e) {
        // Never fatal: a denied or unavailable prompt must not stop us posting
        // notifications the user has already allowed.
        if (__DEV__) console.log(`requestNotificationsPermission failed: ${e}`);
      }
    }
  }

  /**
   * The interaction that launched the app, if any.
   *
   * An Accept press on a terminated app is delivered here rather than through
   * the live response callback, so the caller must check it or the action is
   * lost.
   */
  async launchDetails(): Promise<NotificationAppLaunchDetails | null> {
    try {
      const last = await Notifications.getLastNotificationResponseAsync();
      return {
        didNotificationLaunchApp: last != null,
        notificationResponse: last != null ? toNotificationResponse(last) : null,
      };
    } catch {
      return null;
    }
  }

  /** Takes down one notification by id, e.g. a native alert's. */
  async cancelId(id: number): Promise<void> {
    try {
      await Notifications.dismissNotificationAsync(String(id));
    } catch {
      // not showing
    }
  }

  /**
   * Takes down every alert for [orderId] — ours, and the OS-rendered FCM copy.
   *
   * Called once the order is decided or withdrawn. Left up, the tray entry kept
   * its Accept/Reject buttons for an order that was already settled, and a
   * still-sounding new-order notification kept ringing.
   */
  async cancelForOrder(orderId: string): Promise<void> {
    if (orderId.length === 0) return;
    try {
      await Notifications.dismissNotificationAsync(String(LocalNotificationService.notificationIdFor(orderId)));
    } catch {
      // not showing
    }
    try {
      await Notifications.dismissNotificationAsync(`order_${orderId}`);
    } catch {
      // not showing
    }
  }

  /**
   * Returns true only if the notification is actually on screen.
   *
   * Callers use the result to decide whether to take down the OS-rendered copy
   * of the same push — told it had worked when it had not, they removed the
   * only alert the restaurant had left.
   */
  async show({
    title,
    body,
    payload,
    isNewOrder = false,
    // Only meaningful when [isNewOrder] is true. A full-screen takeover is
    // appropriate when the app is backgrounded and the screen may be locked,
    // but firing it while the app is already open races the in-app "new order"
    // dialog this same event triggers. Foreground callers pass `false`.
    fullScreenIntent = true,
    orderId,
    // Posts without playing the sound. The foreground path uses it: the in-app
    // dialog it opens starts its own looping ringtone, and the chime on top of
    // that is just the same sound twice.
    silent = false,
  }: {
    title: string;
    body: string;
    payload?: string | null;
    isNewOrder?: boolean;
    fullScreenIntent?: boolean;
    orderId?: string | null;
    silent?: boolean;
  }): Promise<boolean> {
    if (!this._initialized) {
      if (__DEV__) console.log('[LocalNotification] show() skipped — not initialized');
      return false;
    }

    const channel = isNewOrder ? LocalNotificationService._newOrderChannel : LocalNotificationService._defaultChannel;
    const useFullScreen = isNewOrder && fullScreenIntent;

    if (__DEV__ && isNewOrder) {
      const perm = await Notifications.getPermissionsAsync();
      console.log(
        '[LocalNotification] about to show new_order notification — ' +
          `channel: ${channel.id}, sound: new_order, silent: ${silent}, ` +
          `actions: [Accept(${orderAcceptActionId}), Reject(${orderRejectActionId})], ` +
          `notificationsEnabledAtOsLevel: ${perm.granted}`,
      );
    }

    try {
      await Notifications.scheduleNotificationAsync({
        // A new order gets a stable id derived from the order, not the clock:
        // NewOrderOverlay cancels this notification from Kotlin when it puts its
        // own card up, and it can only do that if it can work the id out for
        // itself. Everything else keeps the timestamp, so unrelated alerts still
        // stack instead of replacing one another.
        identifier:
          orderId == null
            ? String(Math.floor(Date.now() / 1000))
            : String(LocalNotificationService.notificationIdFor(orderId)),
        content: {
          title,
          body,
          data: payload != null ? { payload } : {},
          priority: Notifications.AndroidNotificationPriority.HIGH,
          // A new order can't be swiped away without acting on it while it is
          // the lock-screen alert. RN: expo-notifications has no full-screen
          // intent; the native overlay covers the locked-screen takeover.
          sticky: useFullScreen,
          autoDismiss: !useFullScreen,
          // RN: on Android 8+ the channel owns the sound; `silent` only mutes
          // where the platform honours a per-notification sound (iOS).
          sound: silent ? false : isNewOrder ? 'new_order.mp3' : 'default',
          ...(isNewOrder ? { categoryIdentifier: _newOrderCategory } : {}),
          // Cuts through Focus modes and shows on the lock screen at full
          // prominence — matches the Android `max` importance channel.
          interruptionLevel: isNewOrder ? 'timeSensitive' : 'active',
        },
        trigger: Platform.OS === 'android' ? { channelId: channel.id } : null,
      });
      if (__DEV__ && isNewOrder) {
        console.log('[LocalNotification] new_order notification posted OK');
      }
      return true;
    } catch (e) {
      if (__DEV__) {
        console.log(`[LocalNotification] show() threw for isNewOrder=${isNewOrder}: ${e}`);
      }
      return false;
    }
  }
}
