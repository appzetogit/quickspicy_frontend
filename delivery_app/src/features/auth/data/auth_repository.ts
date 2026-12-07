import axios, { type AxiosError, type AxiosInstance } from 'axios';

import { Provider } from '../../../core/state/riverpod';
import { Result, NetworkError, type AppError } from '../../../core/error/result';
import { ApiEndpoints } from '../../../core/network/api_endpoints';
import { dioProvider } from '../../../core/network/dio_client';
import { TokenStorage, tokenStorageProvider } from '../../../core/storage/token_storage';
import { AuthVerifyResult } from './models/auth_verify_result';
import { DeliveryPartner } from './models/delivery_partner';

const isMap = (v: unknown): v is Record<string, any> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const asString = (v: unknown): string | null => (typeof v === 'string' ? v : null);

export class AuthRepository {
  constructor(
    private readonly _dio: AxiosInstance,
    private readonly _tokenStorage: TokenStorage,
  ) {}

  async requestOtp(phone: string): Promise<Result<string, AppError>> {
    try {
      const res = await this._dio.post(ApiEndpoints.requestOtp, { phone });
      const body = res.data;
      const message = isMap(body)
        ? (asString(body['message']) ??
          (isMap(body['data']) ? asString(body['data']['message']) : null) ??
          'OTP sent successfully')
        : 'OTP sent successfully';
      return Result.success(message);
    } catch (e) {
      if (axios.isAxiosError(e)) return Result.failure(this._mapError(e));
      return Result.failure(new NetworkError(`Failed to request OTP: ${String(e)}`));
    }
  }

  async verifyOtp({
    phone,
    otp,
    fcmToken,
  }: {
    phone: string;
    otp: string;
    fcmToken?: string | null;
  }): Promise<Result<AuthVerifyResult, AppError>> {
    try {
      const res = await this._dio.post(ApiEndpoints.verifyOtp, {
        phone,
        otp,
        ...(fcmToken != null && fcmToken.length > 0 ? { fcmToken } : {}),
        platform: 'mobile',
      });
      const rawData: Record<string, any> = isMap(res.data) ? res.data : {};
      const data: Record<string, any> = isMap(rawData['data']) ? rawData['data'] : rawData;
      const result = AuthVerifyResult.fromJson(data);
      if (result.isLoggedIn) {
        await this._tokenStorage.saveTokens({
          accessToken: result.accessToken!,
          refreshToken: result.refreshToken ?? '',
        });
      }
      return Result.success(result);
    } catch (e) {
      if (axios.isAxiosError(e)) return Result.failure(this._mapError(e));
      return Result.failure(new NetworkError(`Verification error: ${String(e)}`));
    }
  }

  async getMe(): Promise<Result<DeliveryPartner, AppError>> {
    try {
      const res = await this._dio.get(ApiEndpoints.me);
      const rawData: Record<string, any> = isMap(res.data) ? res.data : {};
      const data: Record<string, any> = isMap(rawData['data']) ? rawData['data'] : rawData;
      const userJson: Record<string, any> = isMap(data['user']) ? data['user'] : data;
      // Kept for opening the app offline — see AuthController.checkAuthStatus.
      await this._tokenStorage.saveProfile(JSON.stringify(userJson));
      return Result.success(DeliveryPartner.fromJson(userJson));
    } catch (e) {
      if (axios.isAxiosError(e)) return Result.failure(this._mapError(e));
      return Result.failure(new NetworkError(`Failed to get profile: ${String(e)}`));
    }
  }

  async register(formData: FormData): Promise<Result<DeliveryPartner, AppError>> {
    try {
      const res = await this._dio.post(ApiEndpoints.register, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const body: Record<string, any> = isMap(res.data) ? res.data : {};
      const data: Record<string, any> = isMap(body['data']) ? body['data'] : body;

      const accessToken = asString(data['accessToken']) ?? asString(body['accessToken']);
      const refreshToken = asString(data['refreshToken']) ?? asString(body['refreshToken']);

      if (accessToken != null && accessToken.length > 0) {
        await this._tokenStorage.saveTokens({
          accessToken,
          refreshToken: refreshToken ?? '',
        });
      }

      const userJson: Record<string, any> = isMap(data['user']) ? data['user'] : data;
      return Result.success(DeliveryPartner.fromJson(userJson));
    } catch (e) {
      if (axios.isAxiosError(e)) return Result.failure(this._mapError(e));
      return Result.failure(new NetworkError(`Registration error: ${String(e)}`));
    }
  }

  async checkVehicleAvailable(number: string): Promise<Result<boolean, AppError>> {
    try {
      const res = await this._dio.get(ApiEndpoints.checkVehicle(number));
      const v = isMap(res.data) ? res.data['isAvailable'] : undefined;
      return Result.success(typeof v === 'boolean' ? v : true);
    } catch (e) {
      if (axios.isAxiosError(e)) return Result.failure(this._mapError(e));
      throw e;
    }
  }

  async logout(fcmToken?: string | null): Promise<void> {
    const refreshToken = await this._tokenStorage.getRefreshToken();
    try {
      // The backend detaches `fcmToken` from every account as part of logout.
      await this._dio.post(ApiEndpoints.logout, {
        refreshToken,
        ...(fcmToken != null ? { fcmToken, platform: 'mobile' } : {}),
      });
    } catch {
      // Ignore network errors on logout — tokens are cleared locally regardless.
    }
    await this._tokenStorage.clear();
  }

  private _mapError(e: AxiosError): AppError {
    const responseData = e.response?.data;
    const message = isMap(responseData)
      ? (asString(responseData['message']) ?? asString(responseData['error']) ?? e.message ?? 'Something went wrong')
      : (e.message || 'Something went wrong');
    return new NetworkError(message);
  }
}

export const authRepositoryProvider = Provider<AuthRepository>((ref) => {
  return new AuthRepository(ref.read(dioProvider), ref.read(tokenStorageProvider));
});
