import { Notifier, NotifierProvider, type StreamSubscription } from '../../../core/state/riverpod';
import { fcmServiceProvider } from '../../../core/services/fcm_service';
import { notificationsRepositoryProvider } from '../data/notifications_repository';

/**
 * Unread badge count, shared by every place that draws one.
 *
 * There were three badges on screen at once and none of them were real: the
 * bottom bar hardcoded `3`, the profile header hardcoded `3`, and the
 * earnings header was wired to the *order* count so it read "0". They now all
 * read this one value, which comes from `unreadCount` on
 * `GET /food/notifications/inbox`.
 *
 * This is presentation state over the existing repository — no new endpoint
 * and no change to the request.
 */
export class UnreadNotificationsNotifier extends Notifier<number> {
  private _fcmSub: StreamSubscription | null = null;

  build(): number {
    // A push is the one event that can change this count while the app is
    // open, so recount when one lands.
    this._fcmSub = this.ref
      .read(fcmServiceProvider)
      .onNotificationReceived.listen(() => void this.refresh());
    this.ref.onDispose(() => this._fcmSub?.cancel());

    void this.refresh();
    return 0;
  }

  async refresh(): Promise<void> {
    const result = await this.ref.read(notificationsRepositoryProvider).getInbox({ limit: 1 });
    result.when({
      // A failed count must not invent one — leave the badge as it was.
      success: (data) => {
        const n = data['unreadCount'];
        this.state = typeof n === 'number' ? Math.trunc(n) : 0;
      },
      failure: () => {},
    });
  }

  /**
   * Called by the inbox screen when it marks rows read locally, so the badge
   * drops immediately rather than after the next round trip.
   */
  setCount(value: number): void {
    this.state = value < 0 ? 0 : value;
  }
}

export const unreadNotificationsProvider = NotifierProvider<UnreadNotificationsNotifier, number>(
  () => new UnreadNotificationsNotifier(),
);
