import axios, { type AxiosInstance } from 'axios';

import { Provider } from '../../../core/state/riverpod';
import { Result, NetworkError, UnknownError, type AppError } from '../../../core/error/result';
import { ApiEndpoints } from '../../../core/network/api_endpoints';
import { dioProvider } from '../../../core/network/dio_client';
import { ReferralStats } from './models/referral_stats';

const asMap = (v: unknown): Record<string, any> | null =>
  v != null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, any>) : null;

export class ReferralRepository {
  constructor(private readonly _dio: AxiosInstance) {}

  async getReferralStats(): Promise<Result<ReferralStats, AppError>> {
    try {
      const res = await this._dio.get(ApiEndpoints.referralStats);
      const body = asMap(res.data?.['data']) ?? asMap(res.data);
      const data = asMap(body?.['stats']);
      // Dart's `as Map<String, dynamic>` cast throws here; keep that failure path.
      if (body == null || data == null) throw new TypeError("type 'Null' is not a subtype of type 'Map<String, dynamic>'");
      return Result.success(ReferralStats.fromJson(data));
    } catch (e) {
      if (axios.isAxiosError(e)) {
        let msg = 'Failed to fetch referral stats';
        const respData = e.response?.data as Record<string, any> | undefined;
        if (respData != null && respData['message'] != null) {
          msg = respData['message'] as string;
        }
        return Result.failure(new NetworkError(msg));
      }
      return Result.failure(new UnknownError(String(e)));
    }
  }
}

export const referralRepositoryProvider = Provider<ReferralRepository>((ref) => {
  return new ReferralRepository(ref.read(dioProvider));
});
