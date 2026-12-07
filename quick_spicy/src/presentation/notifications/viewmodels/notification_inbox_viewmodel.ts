import { Notifier, NotifierProvider } from '../../../core/state/riverpod';
import { Failure } from '../../../core/error/failures';
import { AppNotification } from '../../../data/models/wallet_model';
import { accountRemoteDataSourceProvider } from '../../../di/account_providers';
import { ReceivedPushStore } from '../../../platform/notifications/received_push_store';
import { authViewModelProvider } from '../../auth/viewmodels/auth_viewmodel';

/**
 * Paginated notification inbox from `GET /food/notifications/inbox`.
 *
 * This endpoint uses the `{ items, pagination }` envelope — different from
 * orders (`{ data, meta }`) and restaurants (flat `total`).
 */
export class NotificationInboxState {
  readonly items: AppNotification[];
  readonly unreadCount: number;
  readonly isLoading: boolean;
  readonly isLoadingMore: boolean;
  readonly error: string | null;
  readonly page: number;
  readonly totalPages: number;

  constructor(
    p: {
      items?: AppNotification[];
      unreadCount?: number;
      isLoading?: boolean;
      isLoadingMore?: boolean;
      error?: string | null;
      page?: number;
      totalPages?: number;
    } = {},
  ) {
    this.items = p.items ?? [];
    this.unreadCount = p.unreadCount ?? 0;
    this.isLoading = p.isLoading ?? false;
    this.isLoadingMore = p.isLoadingMore ?? false;
    this.error = p.error ?? null;
    this.page = p.page ?? 1;
    this.totalPages = p.totalPages ?? 1;
  }

  get hasMore(): boolean {
    return this.page < this.totalPages;
  }

  get isEmpty(): boolean {
    return this.items.length === 0 && !this.isLoading && this.error == null;
  }

  copyWith(p: {
    items?: AppNotification[];
    unreadCount?: number;
    isLoading?: boolean;
    isLoadingMore?: boolean;
    error?: string | null;
    page?: number;
    totalPages?: number;
    clearError?: boolean;
  }): NotificationInboxState {
    return new NotificationInboxState({
      items: p.items ?? this.items,
      unreadCount: p.unreadCount ?? this.unreadCount,
      isLoading: p.isLoading ?? this.isLoading,
      isLoadingMore: p.isLoadingMore ?? this.isLoadingMore,
      error: p.clearError ? null : (p.error ?? this.error),
      page: p.page ?? this.page,
      totalPages: p.totalPages ?? this.totalPages,
    });
  }
}

/** Same notification, read. Keeps `data` and the picture, or a tap stops routing / the image vanishes. */
const asRead = (n: AppNotification) => new AppNotification({ ...n, isRead: true });

export class NotificationInboxViewModel extends Notifier<NotificationInboxState> {
  build(): NotificationInboxState {
    this.ref.listen(authViewModelProvider, (previous, next) => {
      if (previous?.value?.id === next.value?.id) return;
      if (next.value == null) {
        this.state = new NotificationInboxState();
        // This customer's pushes are not the next one's.
        void ReceivedPushStore.clear();
      } else {
        void this.refresh();
      }
    });

    // After build returns: refresh() starts by reading `state`, which does
    // not exist until then.
    if (this.ref.read(authViewModelProvider).value != null) {
      void Promise.resolve().then(() => this.refresh());
    }
    return new NotificationInboxState({ isLoading: true });
  }

  async refresh(): Promise<void> {
    this.state = this.state.copyWith({ isLoading: true, clearError: true });
    try {
      const result = await this.ref.read(accountRemoteDataSourceProvider).getInbox({ page: 1 });
      // Pushes kept on the phone, for those the server's inbox does not hold.
      const local = await ReceivedPushStore.load();
      const items = ReceivedPushStore.mergeWithServer(result.items, local);
      const localUnread = items.filter((n) => n.id.startsWith(ReceivedPushStore.localPrefix) && !n.isRead).length;
      this.state = new NotificationInboxState({
        items,
        unreadCount: result.unreadCount + localUnread,
        totalPages: result.totalPages,
        page: 1,
      });
    } catch (e) {
      if (e instanceof Failure) {
        this.state = this.state.copyWith({ isLoading: false, error: e.message });
      } else {
        this.state = this.state.copyWith({ isLoading: false, error: 'Could not load notifications.' });
      }
    }
  }

  async loadMore(): Promise<void> {
    if (this.state.isLoadingMore || !this.state.hasMore) return;
    this.state = this.state.copyWith({ isLoadingMore: true, clearError: true });
    const next = this.state.page + 1;
    try {
      const result = await this.ref.read(accountRemoteDataSourceProvider).getInbox({ page: next });
      this.state = this.state.copyWith({
        items: [...this.state.items, ...result.items],
        unreadCount: result.unreadCount,
        page: next,
        totalPages: result.totalPages,
        isLoadingMore: false,
      });
    } catch (e) {
      if (e instanceof Failure) {
        this.state = this.state.copyWith({ isLoadingMore: false, error: e.message });
      } else {
        this.state = this.state.copyWith({ isLoadingMore: false, error: 'Could not load more.' });
      }
    }
  }

  /** Optimistic: flips locally, then persists. Reverts if the server rejects. */
  async markRead(id: string): Promise<void> {
    const previous = this.state;
    this.state = this.state.copyWith({
      items: this.state.items.map((n) => (n.id === id ? asRead(n) : n)),
      unreadCount: Math.min(Math.max(this.state.unreadCount - 1, 0), 1 << 30),
    });
    try {
      if (id.startsWith(ReceivedPushStore.localPrefix)) {
        await ReceivedPushStore.markRead(id);
      } else {
        await this.ref.read(accountRemoteDataSourceProvider).markRead(id);
      }
    } catch {
      this.state = previous;
    }
  }

  /** Optimistic like [markRead]; PATCH /food/notifications/inbox/read-all. */
  async markAllRead(): Promise<void> {
    const previous = this.state;
    this.state = this.state.copyWith({
      items: this.state.items.map((n) => (n.isRead ? n : asRead(n))),
      unreadCount: 0,
    });
    try {
      await ReceivedPushStore.markAllRead();
      await this.ref.read(accountRemoteDataSourceProvider).markAllRead();
    } catch {
      this.state = previous;
    }
  }

  async remove(id: string): Promise<void> {
    const previous = this.state;
    this.state = this.state.copyWith({ items: this.state.items.filter((n) => n.id !== id) });
    try {
      if (id.startsWith(ReceivedPushStore.localPrefix)) {
        await ReceivedPushStore.remove(id);
        return;
      }
      await this.ref.read(accountRemoteDataSourceProvider).deleteNotification(id);
    } catch {
      this.state = previous;
    }
  }

  async clearAll(): Promise<void> {
    const previous = this.state;
    this.state = this.state.copyWith({ items: [], unreadCount: 0 });
    try {
      await ReceivedPushStore.clear();
      await this.ref.read(accountRemoteDataSourceProvider).clearInbox();
    } catch {
      this.state = previous;
    }
  }
}

export const notificationInboxProvider = NotifierProvider<NotificationInboxViewModel, NotificationInboxState>(
  () => new NotificationInboxViewModel(),
);
