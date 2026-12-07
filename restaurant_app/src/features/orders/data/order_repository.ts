import type { AxiosInstance } from 'axios';
import { Provider } from '../../../core/state/riverpod';
import { dioProvider } from '../../../core/network/dio_client';
import { OrderModel } from '../domain/order_model';

export class OrderListPage {
  readonly orders: OrderModel[];
  readonly total: number;
  readonly totalPages: number;
  constructor(p: { orders: OrderModel[]; total: number; totalPages: number }) {
    this.orders = p.orders;
    this.total = p.total;
    this.totalPages = p.totalPages;
  }
}

export class OrderRepository {
  constructor(private readonly dio: AxiosInstance) {}

  async list({ page = 1, limit = 20, search }: { page?: number; limit?: number; search?: string | null } = {}): Promise<OrderListPage> {
    const response = await this.dio.get('/food/restaurant/orders', {
      params: {
        page,
        limit,
        ...(search != null && search !== '' ? { search } : {}),
      },
    });
    const data: Record<string, any> = response.data ?? {};
    const list: any[] = Array.isArray(data['data']) ? data['data'] : [];
    const meta: Record<string, any> = data['meta'] ?? {};
    return new OrderListPage({
      orders: list.map((e) => OrderModel.fromJson(e)),
      total: typeof meta['total'] === 'number' ? Math.trunc(meta['total']) : list.length,
      totalPages: typeof meta['totalPages'] === 'number' ? Math.trunc(meta['totalPages']) : 1,
    });
  }

  /// Live/current orders view — a generous single page covering everything
  /// the Orders screen buckets into its 7 tabs (client-side, see
  /// [OrderModel.restaurantBucket]).
  async listCurrent({ limit = 100 }: { limit?: number } = {}): Promise<OrderModel[]> {
    const page = await this.list({ page: 1, limit });
    return page.orders;
  }

  async getById(orderId: string): Promise<OrderModel> {
    const response = await this.dio.get(`/food/restaurant/orders/${orderId}`);
    const data: Record<string, any> = response.data;
    return OrderModel.fromJson(data['order']);
  }

  /// [packingMinutes] is the prep time chosen when accepting. The server
  /// ignores it until it supports the field, so sending it is always safe.
  async updateStatus(
    orderId: string,
    orderStatus: string,
    { note, packingMinutes }: { note?: string | null; packingMinutes?: number | null } = {},
  ): Promise<OrderModel> {
    const response = await this.dio.patch(`/food/restaurant/orders/${orderId}/status`, {
      orderStatus,
      ...(note != null && note !== '' ? { note } : {}),
      ...(packingMinutes != null ? { packingMinutes } : {}),
    });
    const data: Record<string, any> = response.data;
    return OrderModel.fromJson(data['order']);
  }

  /// Offered when a server has no list of its own — or is not yet running a
  /// build that serves one. Rejecting must never be blocked on this call.
  static readonly defaultRejectionReasons: readonly string[] = [
    'Item out of stock',
    'Kitchen is too busy',
    'Restaurant is closing soon',
    'Unable to deliver to this address',
  ];

  /// Reasons the restaurant may pick from when rejecting an order.
  ///
  /// Server-driven so the list can change without shipping a build; falls back
  /// to [defaultRejectionReasons] if the server does not answer with one.
  async fetchRejectionReasons(): Promise<readonly string[]> {
    try {
      const response = await this.dio.get('/food/restaurant/orders/rejection-reasons');
      const data: Record<string, any> = response.data ?? {};
      const list: any[] = Array.isArray(data['reasons']) ? data['reasons'] : [];
      const reasons = list.map((e) => String(e).trim()).filter((e) => e !== '');
      return reasons.length === 0 ? OrderRepository.defaultRejectionReasons : reasons;
    } catch {
      return OrderRepository.defaultRejectionReasons;
    }
  }

  async resendNotification(orderId: string): Promise<void> {
    await this.dio.post(`/food/restaurant/orders/${orderId}/resend-notification`);
  }
}

export const orderRepositoryProvider = Provider<OrderRepository>((ref) => {
  return new OrderRepository(ref.watch(dioProvider));
});
