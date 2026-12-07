import AsyncStorage from '@react-native-async-storage/async-storage';
import type { FirebaseMessagingTypes } from '@react-native-firebase/messaging';
import { AppNotification } from '../../data/models/wallet_model';
import { PushDeepLink } from './push_service';

/** Dart `String.hashCode` stand-in — any stable 32-bit string hash. */
function hashCode(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return h;
}

/**
 * Every push this phone has received, kept on the phone.
 *
 * The live server sends order updates as pushes but does not save them to the
 * notification inbox, so the Notifications screen stayed empty while the
 * tray filled up. These are merged into that screen; once the server saves
 * them too, the merge drops the copies (see [mergeWithServer]).
 *
 * Ids start with [localPrefix], so read/remove never reach the server.
 */
export class ReceivedPushStore {
  private constructor() {}

  private static readonly _key = 'received_pushes_v1';
  static readonly localPrefix = 'local:';
  private static readonly _max = 60;

  /** Called from the foreground listener and the background handler. */
  static async add(message: FirebaseMessagingTypes.RemoteMessage): Promise<void> {
    const data: Record<string, any> = { ...(message.data ?? {}) };
    const title = `${message.notification?.title ?? data['title'] ?? ''}`.trim();
    const body = `${message.notification?.body ?? data['body'] ?? ''}`.trim();
    if (title.length === 0 && body.length === 0) return; // silent data-only update

    const link = PushDeepLink.fromData(data);
    const id = `${ReceivedPushStore.localPrefix}${message.messageId ?? `${hashCode(title)}-${Date.now()}`}`;
    const entry: Record<string, any> = {
      id,
      title,
      message: body,
      link:
        link.link ??
        (link.isOrderEvent && link.trackableOrderId != null ? `/food/user/orders/${link.trackableOrderId}` : null),
      category: ReceivedPushStore._categoryOf(link),
      // RN: iOS images arrive in the data payload (`fcm_options.image` is not surfaced).
      imageUrl: message.notification?.android?.imageUrl ?? data['imageUrl'] ?? data['image'] ?? null,
      isRead: false,
      metadata: data,
      createdAt: new Date(message.sentTime ?? Date.now()).toISOString(),
    };

    const list = (await ReceivedPushStore._read()).filter((e) => e['id'] !== id);
    list.unshift(entry);
    await AsyncStorage.setItem(ReceivedPushStore._key, JSON.stringify(list.slice(0, ReceivedPushStore._max)));
  }

  static async load(): Promise<AppNotification[]> {
    return (await ReceivedPushStore._read()).map((e) => AppNotification.fromApi(e));
  }

  static markRead(id: string): Promise<void> {
    return ReceivedPushStore._update(id, (e) => ({ ...e, isRead: true }));
  }

  static async markAllRead(): Promise<void> {
    const list = (await ReceivedPushStore._read()).map((e) => ({ ...e, isRead: true }));
    await AsyncStorage.setItem(ReceivedPushStore._key, JSON.stringify(list));
  }

  static remove(id: string): Promise<void> {
    return ReceivedPushStore._update(id, () => null);
  }

  static async clear(): Promise<void> {
    await AsyncStorage.removeItem(ReceivedPushStore._key);
  }

  /**
   * Server items first-class; a phone copy is dropped when the server has
   * the same title and text from within a few minutes of it.
   */
  static mergeWithServer(server: AppNotification[], local: AppNotification[]): AppNotification[] {
    const onServer = (l: AppNotification) =>
      server.some(
        (s) =>
          s.title.trim() === l.title.trim() &&
          s.message.trim() === l.message.trim() &&
          (s.createdAt == null ||
            l.createdAt == null ||
            Math.abs(Math.trunc((s.createdAt.getTime() - l.createdAt.getTime()) / 60000)) <= 5),
      );

    const merged = [...server, ...local.filter((l) => !onServer(l))];
    // Dart `DateTime(0)` — year 0, local time.
    const epoch0 = new Date(0, 0, 1);
    epoch0.setFullYear(0);
    const t = (d: Date | null | undefined) => (d ?? epoch0).getTime();
    merged.sort((a, b) => {
      const tb = t(b.createdAt);
      const ta = t(a.createdAt);
      return tb < ta ? -1 : tb > ta ? 1 : 0;
    });
    return merged;
  }

  private static _categoryOf(link: PushDeepLink): string {
    const t = link.type.toLowerCase();
    if (link.isOrderEvent || t.includes('order') || t.includes('delivery')) return 'order';
    if (t.includes('offer') || t.includes('promo') || t.includes('coupon')) return 'offer';
    if (t.includes('wallet') || t.includes('refund') || t.includes('referral')) return 'account';
    return '';
  }

  private static async _read(): Promise<Record<string, any>[]> {
    const raw = await AsyncStorage.getItem(ReceivedPushStore._key);
    if (raw == null) return [];
    try {
      const list = JSON.parse(raw);
      if (!Array.isArray(list)) return [];
      return list.filter((e): e is Record<string, any> => e != null && typeof e === 'object' && !Array.isArray(e));
    } catch (_) {
      return [];
    }
  }

  private static async _update(
    id: string,
    change: (e: Record<string, any>) => Record<string, any> | null,
  ): Promise<void> {
    const list: Record<string, any>[] = [];
    for (const e of await ReceivedPushStore._read()) {
      if (e['id'] === id) {
        const next = change(e);
        if (next != null) list.push(next);
      } else {
        list.push(e);
      }
    }
    await AsyncStorage.setItem(ReceivedPushStore._key, JSON.stringify(list));
  }
}
