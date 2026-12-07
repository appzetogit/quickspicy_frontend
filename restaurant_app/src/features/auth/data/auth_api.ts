import axios from "axios";
import { Provider } from "../../../core/state/riverpod";
import { dioProvider, type Dio } from "../../../core/network/dio_client";

const asMap = (data: unknown): Record<string, any> => ({
  ...((data ?? {}) as Record<string, any>),
});

/**
 * Thin wrapper around the raw `/food/auth/restaurant/*` + `/food/restaurant/current`
 * endpoints. Returns the already-unwrapped `data` payload (see the dio
 * response interceptor) as a map.
 */
export class AuthApi {
  constructor(private readonly _dio: Dio) {}

  async requestOtp(phone: string): Promise<Record<string, any>> {
    const response = await this._dio.post("/food/auth/restaurant/request-otp", {
      phone,
    });
    return asMap(response.data);
  }

  async verifyOtp({
    phone,
    otp,
    fcmToken,
    platform = "mobile",
  }: {
    phone: string;
    otp: string;
    fcmToken?: string | null;
    platform?: string;
  }): Promise<Record<string, any>> {
    const response = await this._dio.post("/food/auth/restaurant/verify-otp", {
      phone,
      otp,
      ...(fcmToken != null && fcmToken.length > 0 ? { fcmToken } : {}),
      platform,
    });
    return asMap(response.data);
  }

  async getCurrentRestaurant(): Promise<Record<string, any>> {
    const response = await this._dio.get("/food/restaurant/current");
    return asMap(response.data);
  }

  async logout({
    refreshToken,
    fcmToken,
  }: {
    refreshToken?: string | null;
    fcmToken?: string | null;
  } = {}): Promise<void> {
    // The backend's logout DTO requires a non-empty `refreshToken` string and
    // rejects `null` for `fcmToken`, so absent values are omitted, not nulled.
    if (refreshToken == null || refreshToken.length === 0) return;
    await this._dio.post("/food/auth/logout", {
      refreshToken,
      ...(fcmToken != null && fcmToken.length > 0 ? { fcmToken } : {}),
      platform: "mobile",
    });
  }

  /**
   * `DELETE /food/auth/restaurant/account` (also routed as
   * `/food/auth/account`, `/food/restaurant/account` and
   * `/food/restaurant/profile/account` — all the same handler).
   */
  async deleteAccount(): Promise<void> {
    try {
      await this._dio.delete("/food/auth/restaurant/account");
    } catch (e) {
      if (!axios.isAxiosError(e) || e.response?.status !== 404) throw e;
      await this._dio.delete("/food/restaurant/account");
    }
  }
}

export const authApiProvider = Provider<AuthApi>((ref) => {
  return new AuthApi(ref.watch(dioProvider));
});
