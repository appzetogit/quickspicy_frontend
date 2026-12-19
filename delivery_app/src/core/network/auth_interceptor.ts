/**
 * Port of core/network/auth_interceptor.dart (Dio Interceptor → axios
 * request / response-error interceptors; see dio_client.ts).
 */
import axios, { type AxiosInstance, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';
import { AppConstants } from '../constants/app_constants';
import type { TokenStorage } from '../storage/token_storage';
import { ApiEndpoints } from './api_endpoints';
import type { AuthEventBus } from './auth_event_bus';

/** Returned by [_doRefresh] when the server could not be reached. */
const _unreachable = '\u0000unreachable';

/**
 * Attaches the bearer access token to authenticated requests and
 * transparently refreshes it once on a 401 before retrying.
 */
export class AuthInterceptor {
  readonly tokenStorage: TokenStorage;
  readonly authEventBus: AuthEventBus;
  private readonly _refreshDio: AxiosInstance;

  constructor({ tokenStorage, authEventBus }: { tokenStorage: TokenStorage; authEventBus: AuthEventBus }) {
    this.tokenStorage = tokenStorage;
    this.authEventBus = authEventBus;
    // Every request waits on the refresh, and React Native has no timeout of
    // its own: one stalled connection froze the whole app.
    this._refreshDio = axios.create({ baseURL: AppConstants.baseUrl, timeout: 20000 });
  }

  private static readonly _noAuthPaths: string[] = [
    ApiEndpoints.requestOtp,
    ApiEndpoints.verifyOtp,
    ApiEndpoints.refreshToken,
    ApiEndpoints.register,
  ];

  private _refreshFuture: Promise<string | null> | null = null;

  private _isNoAuth(path: string): boolean {
    return AuthInterceptor._noAuthPaths.some((p) => path.includes(p)) || path.includes('/check-vehicle/');
  }

  /** axios request interceptor (Dio `onRequest`). */
  onRequest = async (options: InternalAxiosRequestConfig): Promise<InternalAxiosRequestConfig> => {
    if (!this._isNoAuth(options.url ?? '')) {
      const token = await this.tokenStorage.getAccessToken();
      if (token != null && token.length > 0) {
        options.headers.set('Authorization', `Bearer ${token}`);
      }
    }
    return options;
  };

  /**
   * axios response-error interceptor (Dio `onError`). Resolving returns the
   * retried response (`handler.resolve`); throwing passes the error on
   * (`handler.next`).
   */
  onError = async (err: unknown): Promise<AxiosResponse> => {
    if (!axios.isAxiosError(err) || !err.config) throw err;
    const statusCode = err.response?.status;
    const requestPath = err.config.url ?? '';

    // A request sent without a token (a rider mid-KYC has none) is refused
    // by design: that is no dead session, and clearing storage here wiped the
    // registration token, so KYC submit bounced to the login screen.
    if (statusCode === 401 && !err.config.headers?.Authorization) throw err;

    if (statusCode === 401 && !this._isNoAuth(requestPath)) {
      const newAccessToken = await this._refreshAccessToken();
      // Could not reach the server to renew: a dropped connection, not a dead
      // session. Pass the error on and keep the rider signed in.
      if (newAccessToken === _unreachable) throw err;
      if (newAccessToken != null) {
        const retryOptions = err.config;
        retryOptions.headers.set('Authorization', `Bearer ${newAccessToken}`);
        // A failed retry rejects with its own error (`handler.next(retryError)`).
        return this._refreshDio.request(retryOptions);
      }
      await this.tokenStorage.clear();
      this.authEventBus.emitForceLogout();
    }
    throw err;
  };

  /**
   * Renews the access token for auth outside HTTP — the realtime socket,
   * whose handshake the server refuses once the token expires — through the
   * same single-flight refresh, so a socket and a burst of 401s never renew
   * twice. True: a fresh token is stored. False: the refresh token was
   * refused. Null: the server could not be reached.
   */
  async refreshAccessToken(): Promise<boolean | null> {
    const token = await this._refreshAccessToken();
    if (token === _unreachable) return null;
    return token != null;
  }

  private _refreshAccessToken(): Promise<string | null> {
    return (this._refreshFuture ??= this._doRefresh().finally(() => {
      this._refreshFuture = null;
    }));
  }

  private async _doRefresh(): Promise<string | null> {
    const refreshToken = await this.tokenStorage.getRefreshToken();
    if (refreshToken == null || refreshToken.length === 0) return null;

    try {
      const response = await this._refreshDio.post(ApiEndpoints.refreshToken, { refreshToken });
      const data = response.data?.['data'] as Record<string, any> | null | undefined;
      const newAccessToken = (data?.['accessToken'] as string | undefined) ?? null;
      const newRefreshToken = (data?.['refreshToken'] as string | undefined) ?? refreshToken;
      if (newAccessToken == null) return null;
      await this.tokenStorage.saveTokens({ accessToken: newAccessToken, refreshToken: newRefreshToken });
      return newAccessToken;
    } catch (e) {
      if (!axios.isAxiosError(e)) throw e;
      // No response (offline, timeout), a server error, or rate limiting says
      // nothing about the refresh token. Only a real refusal ends the session
      // — this used to sign riders out whenever the signal dropped at the
      // moment a token needed renewing.
      const code = e.response?.status;
      if (code == null || code >= 500 || code === 429 || code === 408) {
        return _unreachable;
      }
      return null;
    }
  }
}
