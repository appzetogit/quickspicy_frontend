import axios, { type AxiosError, type AxiosInstance } from 'axios';

import { Provider } from '../../../core/state/riverpod';
import { Result, NetworkError, type AppError } from '../../../core/error/result';
import { ApiEndpoints } from '../../../core/network/api_endpoints';
import { dioProvider } from '../../../core/network/dio_client';

export class NotificationsRepository {
  constructor(private readonly _dio: AxiosInstance) {}

  async getInbox({ page = 1, limit = 20 }: { page?: number; limit?: number } = {}): Promise<
    Result<Record<string, any>, AppError>
  > {
    try {
      const res = await this._dio.get(ApiEndpoints.notificationsInbox, {
        params: { page, limit },
      });
      return Result.success(res.data['data'] as Record<string, any>);
    } catch (e) {
      if (!axios.isAxiosError(e)) throw e;
      return Result.failure(this._mapError(e));
    }
  }

  async markRead(id: string): Promise<Result<void, AppError>> {
    try {
      await this._dio.patch(ApiEndpoints.notificationRead(id));
      return Result.success(undefined);
    } catch (e) {
      if (!axios.isAxiosError(e)) throw e;
      return Result.failure(this._mapError(e));
    }
  }

  async delete(id: string): Promise<Result<void, AppError>> {
    try {
      await this._dio.delete(ApiEndpoints.notificationDelete(id));
      return Result.success(undefined);
    } catch (e) {
      if (!axios.isAxiosError(e)) throw e;
      return Result.failure(this._mapError(e));
    }
  }

  async deleteAll(): Promise<Result<void, AppError>> {
    try {
      await this._dio.delete(ApiEndpoints.notificationsDeleteAll);
      return Result.success(undefined);
    } catch (e) {
      if (!axios.isAxiosError(e)) throw e;
      return Result.failure(this._mapError(e));
    }
  }

  async getReferralStats(): Promise<Result<Record<string, any>, AppError>> {
    try {
      const res = await this._dio.get(ApiEndpoints.referralStats);
      return Result.success(res.data['data'] as Record<string, any>);
    } catch (e) {
      if (!axios.isAxiosError(e)) throw e;
      return Result.failure(this._mapError(e));
    }
  }

  private _mapError(e: AxiosError): AppError {
    const responseData = e.response?.data;
    const message =
      responseData != null && typeof responseData === 'object' && !Array.isArray(responseData)
        ? ((responseData as Record<string, any>)['message'] as string | undefined) ??
          ((responseData as Record<string, any>)['error'] as string | undefined) ??
          e.message ??
          'Something went wrong'
        : e.message || 'Something went wrong';
    return new NetworkError(message);
  }
}

export const notificationsRepositoryProvider = Provider<NotificationsRepository>((ref) => {
  return new NotificationsRepository(ref.read(dioProvider));
});
