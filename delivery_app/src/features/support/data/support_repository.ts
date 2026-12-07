import axios, { type AxiosInstance } from 'axios';

import { Provider } from '../../../core/state/riverpod';
import { Result, NetworkError, type AppError } from '../../../core/error/result';
import { ApiEndpoints } from '../../../core/network/api_endpoints';
import { dioProvider } from '../../../core/network/dio_client';

type Json = Record<string, any>;

const isMap = (v: unknown): v is Json => v != null && typeof v === 'object' && !Array.isArray(v);

export class SupportRepository {
  constructor(private readonly _dio: AxiosInstance) {}

  createSupportTicket({
    subject,
    description,
    category,
    orderId,
  }: {
    subject: string;
    description: string;
    category?: string | null;
    orderId?: string | null;
  }): Promise<Result<Json, AppError>> {
    return this._post(ApiEndpoints.supportTickets, {
      subject,
      description,
      ...(category != null ? { category } : {}),
      ...(orderId != null ? { orderId } : {}),
    });
  }

  getSupportTickets(): Promise<Result<Json[], AppError>> {
    return this._getList(ApiEndpoints.supportTickets);
  }

  getSupportTicketDetails(id: string): Promise<Result<Json, AppError>> {
    return this._get(ApiEndpoints.supportTicketDetails(id));
  }

  createEmergencyRequest({
    orderId,
    reason,
    notes,
  }: {
    orderId: string;
    reason: string;
    notes?: string | null;
  }): Promise<Result<Json, AppError>> {
    return this._post(ApiEndpoints.emergencyRequests, {
      orderId,
      reason,
      ...(notes != null ? { notes } : {}),
    });
  }

  getEmergencyRequests(): Promise<Result<Json[], AppError>> {
    return this._getList(ApiEndpoints.emergencyRequests);
  }

  getEmergencyRequestDetails(id: string): Promise<Result<Json, AppError>> {
    return this._get(ApiEndpoints.emergencyRequestDetails(id));
  }

  getEmergencyHelp(): Promise<Result<Json, AppError>> {
    return this._get(ApiEndpoints.emergencyHelp);
  }

  private async _get(path: string): Promise<Result<Json, AppError>> {
    try {
      const res = await this._dio.get(path);
      return Result.success(res.data['data'] as Json);
    } catch (e) {
      if (!axios.isAxiosError(e)) throw e;
      return Result.failure(this._mapError(e));
    }
  }

  private async _getList(path: string): Promise<Result<Json[], AppError>> {
    try {
      const res = await this._dio.get(path);
      const data = res.data['data'];
      // GET /support-tickets answers { data: { tickets: [...] } }; other lists
      // nest under `data` or come back bare.
      const list = (isMap(data) ? (data['tickets'] ?? data['requests'] ?? data['data']) : data) as unknown[] | null | undefined;
      return Result.success((list ?? []).filter(isMap));
    } catch (e) {
      if (!axios.isAxiosError(e)) throw e;
      return Result.failure(this._mapError(e));
    }
  }

  private async _post(path: string, data: Json): Promise<Result<Json, AppError>> {
    try {
      const res = await this._dio.post(path, data);
      return Result.success(res.data['data'] as Json);
    } catch (e) {
      if (!axios.isAxiosError(e)) throw e;
      return Result.failure(this._mapError(e));
    }
  }

  private _mapError(e: { response?: { data?: unknown }; message?: string }): AppError {
    const responseData = e.response?.data;
    const message = isMap(responseData)
      ? ((responseData['message'] as string | undefined) ??
        (responseData['error'] as string | undefined) ??
        e.message ??
        'Something went wrong')
      : (e.message ?? 'Something went wrong');
    return new NetworkError(message);
  }
}

export const supportRepositoryProvider = Provider<SupportRepository>((ref) => {
  return new SupportRepository(ref.read(dioProvider));
});
