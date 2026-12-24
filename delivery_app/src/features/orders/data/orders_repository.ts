import axios, { type AxiosInstance } from 'axios';

import { Provider } from '../../../core/state/riverpod';
import { Result, NetworkError, type AppError } from '../../../core/error/result';
import { ApiEndpoints } from '../../../core/network/api_endpoints';
import { dioProvider } from '../../../core/network/dio_client';
import { DeliveryOrder } from './models/delivery_order';

type Json = Record<string, any>;

const isMap = (v: unknown): v is Json => v != null && typeof v === 'object' && !Array.isArray(v);


/** The rider's position sent with a "Reached" tap. */
export type LiveAt = { lat: number; lng: number };

/** How close (metres) unlocks each "Reached" button: the admin's setting, sent with the active trips. */
export const reachMeters = { restaurant: 50, customer: 50 };

export class OrdersRepository {
  constructor(private readonly dio: AxiosInstance) {}

  async getAvailableOrders({ page = 1, limit = 20 }: { page?: number; limit?: number } = {}): Promise<
    Result<DeliveryOrder[], AppError>
  > {
    try {
      const res = await this.dio.get(ApiEndpoints.ordersAvailable, { params: { page, limit } });
      const data = res.data['data'];
      const list = (isMap(data) ? data['data'] : data) as unknown[] | null | undefined;
      const orders = (list ?? []).filter(isMap).map((j) => DeliveryOrder.fromJson(j));
      return Result.success(orders);
    } catch (e) {
      return Result.failure(this.mapError(e));
    }
  }

  async getCurrentOrder(): Promise<Result<DeliveryOrder | null, AppError>> {
    try {
      const res = await this.dio.get(ApiEndpoints.ordersCurrent);
      const data = res.data['data'] as Json | null | undefined;
      const activeOrder = data?.['activeOrder'];
      if (activeOrder == null) return Result.success(null);
      return Result.success(DeliveryOrder.fromJson(activeOrder as Json));
    } catch (e) {
      return Result.failure(this.mapError(e));
    }
  }

  /**
   * Every accepted, unfinished trip of this rider, oldest accepted first.
   *
   * An older server has no `/orders/active` and answers 404; its single
   * `/orders/current` trip is then the whole list.
   */
  async getActiveOrders(): Promise<Result<DeliveryOrder[], AppError>> {
    try {
      const res = await this.dio.get(ApiEndpoints.ordersActive);
      const data = res.data['data'] as Json | null | undefined;
      const list = data?.['orders'] as unknown[] | null | undefined;
      const reach = isMap(data?.['reach']) ? data['reach'] : {};
      reachMeters.restaurant = Number(reach['restaurantMeters']) || reachMeters.restaurant;
      reachMeters.customer = Number(reach['customerMeters']) || reachMeters.customer;
      const orders = (list ?? []).filter(isMap).map((j) => DeliveryOrder.fromJson(j));
      return Result.success(orders);
    } catch (e) {
      if (axios.isAxiosError(e) && e.response?.status === 404) {
        const current = await this.getCurrentOrder();
        return current.when<Result<DeliveryOrder[], AppError>>({
          success: (order) => Result.success(order == null ? [] : [order]),
          failure: (error) => Result.failure(error),
        });
      }
      return Result.failure(this.mapError(e));
    }
  }

  async getOrderDetails(orderId: string): Promise<Result<DeliveryOrder, AppError>> {
    try {
      const res = await this.dio.get(ApiEndpoints.orderDetails(orderId));
      const data = res.data['data'] as Json;
      const order = data['order'] ?? data;
      return Result.success(DeliveryOrder.fromJson(order as Json));
    } catch (e) {
      return Result.failure(this.mapError(e));
    }
  }

  accept(orderId: string): Promise<Result<DeliveryOrder, AppError>> {
    return this.patchOrder(ApiEndpoints.orderAccept(orderId));
  }

  reject(orderId: string): Promise<Result<DeliveryOrder, AppError>> {
    return this.patchOrder(ApiEndpoints.orderReject(orderId));
  }

  /** [at]: the rider's live GPS, which the server checks against [reachMeters]. */
  reachedPickup(orderId: string, at?: LiveAt | null): Promise<Result<DeliveryOrder, AppError>> {
    return this.patchOrder(ApiEndpoints.orderReachedPickup(orderId), { data: at ?? null });
  }

  confirmPickup(orderId: string, { billImageUrl }: { billImageUrl?: string | null } = {}) {
    return this.patchOrder(ApiEndpoints.orderConfirmPickup(orderId), {
      data: billImageUrl != null ? { billImageUrl } : null,
    });
  }

  reachedDrop(orderId: string, at?: LiveAt | null): Promise<Result<DeliveryOrder, AppError>> {
    return this.patchOrder(ApiEndpoints.orderReachedDrop(orderId), { data: at ?? null });
  }

  async verifyDropOtp(orderId: string, otp: string): Promise<Result<DeliveryOrder, AppError>> {
    try {
      const res = await this.dio.post(ApiEndpoints.orderVerifyDropOtp(orderId), { otp });
      const data = res.data['data'] as Json;
      const order = data['order'] ?? data;
      return Result.success(DeliveryOrder.fromJson(order as Json));
    } catch (e) {
      return Result.failure(this.mapError(e));
    }
  }

  complete(orderId: string): Promise<Result<DeliveryOrder, AppError>> {
    return this.patchOrder(ApiEndpoints.orderComplete(orderId));
  }

  async collectQr(
    orderId: string,
    { name, email, phone }: { name?: string | null; email?: string | null; phone?: string | null } = {},
  ): Promise<Result<Json, AppError>> {
    try {
      const body: Json = {};
      if (name != null) body['name'] = name;
      if (email != null) body['email'] = email;
      if (phone != null) body['phone'] = phone;
      const res = await this.dio.post(ApiEndpoints.collectQr(orderId), body);
      return Result.success(res.data['data'] as Json);
    } catch (e) {
      return Result.failure(this.mapError(e));
    }
  }

  async paymentStatus(orderId: string): Promise<Result<Json, AppError>> {
    try {
      const res = await this.dio.get(ApiEndpoints.paymentStatus(orderId));
      return Result.success(res.data['data'] as Json);
    } catch (e) {
      return Result.failure(this.mapError(e));
    }
  }

  async getRoute(
    orderId: string,
    { lat, lng, target }: { lat: number; lng: number; target: string },
  ): Promise<Result<Json, AppError>> {
    try {
      const res = await this.dio.get(ApiEndpoints.orderRoute(orderId), { params: { lat, lng, target } });
      return Result.success(res.data['data'] as Json);
    } catch (e) {
      return Result.failure(this.mapError(e));
    }
  }

  async collectCash(orderId: string): Promise<Result<boolean, AppError>> {
    try {
      const res = await this.dio.post(ApiEndpoints.collectCash(orderId));
      const data = res.data['data'] as Json | null | undefined;
      const success = data?.['success'];
      return Result.success(typeof success === 'boolean' ? success : true);
    } catch (e) {
      return Result.failure(this.mapError(e));
    }
  }

  /** Rider confirms the customer paid the company UPI QR; `utr` is optional. */
  async confirmUpiPayment(orderId: string, utr?: string | null): Promise<Result<Json, AppError>> {
    return this.post(ApiEndpoints.collectUpiConfirm(orderId), utr != null && utr.length > 0 ? { utr } : {});
  }

  /** Records change the rider could not hand back, to be credited to the customer's wallet. */
  submitChangeOwed(
    orderId: string,
    body: { amount: number; cashCollected: number; note?: string },
  ): Promise<Result<Json, AppError>> {
    return this.post(ApiEndpoints.changeOwed(orderId), body);
  }

  /** The order's change-to-wallet request, or null when none was made. */
  async getChangeOwed(orderId: string): Promise<Result<Json | null, AppError>> {
    try {
      const res = await this.dio.get(ApiEndpoints.changeOwed(orderId));
      const credit = (res.data['data'] as Json | null | undefined)?.['changeCredit'];
      return Result.success(isMap(credit) ? credit : null);
    } catch (e) {
      return Result.failure(this.mapError(e));
    }
  }

  runningLate(
    orderId: string,
    body: { reason: string; extraMinutes: number; note?: string },
  ): Promise<Result<Json, AppError>> {
    return this.post(ApiEndpoints.runningLate(orderId), body);
  }

  private async post(path: string, body: Json): Promise<Result<Json, AppError>> {
    try {
      const res = await this.dio.post(path, body);
      return Result.success((res.data['data'] ?? {}) as Json);
    } catch (e) {
      return Result.failure(this.mapError(e));
    }
  }

  async rateCustomer(
    orderId: string,
    { rating, comment }: { rating: number; comment?: string | null },
  ): Promise<Result<boolean, AppError>> {
    try {
      const body: Json = { rating };
      if (comment != null && comment.length > 0) body['comment'] = comment;
      const res = await this.dio.patch(ApiEndpoints.orderRateCustomer(orderId), body);
      const success = res.data['success'];
      return Result.success(typeof success === 'boolean' ? success : true);
    } catch (e) {
      return Result.failure(this.mapError(e));
    }
  }

  private async patchOrder(path: string, { data }: { data?: unknown } = {}): Promise<Result<DeliveryOrder, AppError>> {
    try {
      const res = await this.dio.patch(path, data ?? undefined);
      const body = res.data['data'] as Json;
      const order = body['order'] ?? body;
      return Result.success(DeliveryOrder.fromJson(order as Json));
    } catch (e) {
      return Result.failure(this.mapError(e));
    }
  }

  /** Dart caught only DioException; anything else still propagates. */
  private mapError(e: unknown): AppError {
    if (!axios.isAxiosError(e)) throw e;
    const responseData = e.response?.data;
    const str = (v: unknown) => (typeof v === 'string' ? v : null);
    const message = isMap(responseData)
      ? str(responseData['message']) ?? str(responseData['error']) ?? e.message ?? 'Something went wrong'
      : e.message || 'Something went wrong';
    return new NetworkError(message);
  }
}

export const ordersRepositoryProvider = Provider<OrdersRepository>((ref) => {
  return new OrdersRepository(ref.read(dioProvider));
});
