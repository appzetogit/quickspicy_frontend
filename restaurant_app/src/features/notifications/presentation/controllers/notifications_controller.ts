import { AsyncData, AsyncNotifier, AsyncNotifierProvider, AsyncValue } from '../../../../core/state/riverpod';
import { notificationRepositoryProvider } from '../../data/notification_repository';
import { NotificationModel } from '../../domain/notification_model';

const _pageSize = 50;

export class NotificationsState {
  readonly items: NotificationModel[];
  readonly unreadCount: number;
  readonly total: number;
  constructor(p: { items: NotificationModel[]; unreadCount: number; total: number }) {
    this.items = p.items;
    this.unreadCount = p.unreadCount;
    this.total = p.total;
  }
}

/// Backs the Notifications screen and the unread badge on the Orders app
/// bar — one shared source of truth so marking/dismissing in the list
/// updates the badge immediately without a second round-trip.
export class NotificationsController extends AsyncNotifier<NotificationsState> {
  build(): Promise<NotificationsState> {
    return this.fetch();
  }

  private async fetch(): Promise<NotificationsState> {
    const page = await this.ref.read(notificationRepositoryProvider).getInbox({ limit: _pageSize });
    return new NotificationsState({ items: page.items, unreadCount: page.unreadCount, total: page.total });
  }

  async refresh(): Promise<void> {
    this.state = await AsyncValue.guard(() => this.fetch());
  }

  private _loadingMore = false;

  /// The next page of the inbox (QA 138: only the newest 50 ever showed).
  /// The page is worked out from what is loaded, so after a dismiss it may
  /// re-read a page; rows already shown are skipped by id.
  async loadMore(): Promise<void> {
    const current = this.state.value;
    if (current == null || this._loadingMore || current.items.length >= current.total) return;
    this._loadingMore = true;
    try {
      const page = await this.ref
        .read(notificationRepositoryProvider)
        .getInbox({ page: Math.floor(current.items.length / _pageSize) + 1, limit: _pageSize });
      const latest = this.state.value ?? current;
      const seen = new Set(latest.items.map((n) => n.id));
      this.state = new AsyncData(
        new NotificationsState({
          items: [...latest.items, ...page.items.filter((n) => !seen.has(n.id))],
          unreadCount: page.unreadCount,
          total: page.total,
        }),
      );
    } catch {
      // Keep what is shown; the button stays for another try.
    } finally {
      this._loadingMore = false;
    }
  }

  async markRead(id: string): Promise<void> {
    const current = this.state.value;
    if (current == null) return;
    const target = current.items.find((n) => n.id === id);
    if (target == null || target.isRead) return;

    this.state = new AsyncData(
      new NotificationsState({
        items: current.items.map((n) => (n.id === id ? n.copyWith({ isRead: true }) : n)),
        unreadCount: Math.max(0, current.unreadCount - 1),
        total: current.total,
      }),
    );
    try {
      await this.ref.read(notificationRepositoryProvider).markRead(id);
    } catch {
      await this.refresh();
    }
  }

  async dismiss(id: string): Promise<void> {
    const current = this.state.value;
    if (current == null) return;
    const target = current.items.find((n) => n.id === id);
    if (target == null) return;
    const wasUnread = !target.isRead;

    this.state = new AsyncData(
      new NotificationsState({
        items: current.items.filter((n) => n.id !== id),
        unreadCount: wasUnread ? Math.max(0, current.unreadCount - 1) : current.unreadCount,
        total: Math.max(0, current.total - 1),
      }),
    );
    try {
      await this.ref.read(notificationRepositoryProvider).dismiss(id);
    } catch {
      await this.refresh();
    }
  }

  async dismissAll(): Promise<void> {
    const current = this.state.value;
    if (current == null || current.items.length === 0) return;

    this.state = new AsyncData(new NotificationsState({ items: [], unreadCount: 0, total: 0 }));
    try {
      await this.ref.read(notificationRepositoryProvider).dismissAll();
    } catch {
      await this.refresh();
    }
  }
}

export const notificationsControllerProvider = AsyncNotifierProvider<NotificationsController, NotificationsState>(
  () => new NotificationsController(),
);
