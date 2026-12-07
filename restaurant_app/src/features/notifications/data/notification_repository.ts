import type { AxiosInstance } from 'axios';
import { Provider } from '../../../core/state/riverpod';
import { dioProvider } from '../../../core/network/dio_client';
import { NotificationModel } from '../domain/notification_model';

export class NotificationInboxPage {
  readonly items: NotificationModel[];
  readonly total: number;
  readonly totalPages: number;
  readonly unreadCount: number;
  constructor(p: { items: NotificationModel[]; total: number; totalPages: number; unreadCount: number }) {
    this.items = p.items;
    this.total = p.total;
    this.totalPages = p.totalPages;
    this.unreadCount = p.unreadCount;
  }
}

export class NotificationRepository {
  constructor(private readonly dio: AxiosInstance) {}

  async getInbox({ page = 1, limit = 50 }: { page?: number; limit?: number } = {}): Promise<NotificationInboxPage> {
    const response = await this.dio.get('/food/notifications/inbox', { params: { page, limit } });
    const data: Record<string, any> = response.data ?? {};
    const items = (Array.isArray(data['items']) ? data['items'] : []).map((e: any) => NotificationModel.fromJson(e));
    const pagination: Record<string, any> = data['pagination'] ?? {};
    return new NotificationInboxPage({
      items,
      total: typeof pagination['total'] === 'number' ? Math.trunc(pagination['total']) : items.length,
      totalPages: typeof pagination['totalPages'] === 'number' ? Math.trunc(pagination['totalPages']) : 1,
      unreadCount: typeof data['unreadCount'] === 'number' ? Math.trunc(data['unreadCount']) : 0,
    });
  }

  async markRead(id: string): Promise<void> {
    await this.dio.patch(`/food/notifications/${id}/read`);
  }

  async dismiss(id: string): Promise<void> {
    await this.dio.delete(`/food/notifications/${id}`);
  }

  async dismissAll(): Promise<void> {
    await this.dio.delete('/food/notifications/inbox/all');
  }
}

export const notificationRepositoryProvider = Provider<NotificationRepository>((ref) => {
  return new NotificationRepository(ref.watch(dioProvider));
});
