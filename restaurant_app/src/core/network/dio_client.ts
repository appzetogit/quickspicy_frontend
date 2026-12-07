import axios, { AxiosError, type AxiosInstance, type AxiosResponse } from 'axios';
import { Provider } from '../state/riverpod';
import { AppConstants } from '../../config/constants/app_constants';
import { ApiException } from './api_exception';
import { tokenStorageProvider } from '../providers/core_providers';
import type { TokenStorage } from '../storage/token_storage';

/** Dart `Dio` → the axios instance every repository takes. */
export type Dio = AxiosInstance;

/**
 * Broadcasts when the session is force-terminated (refresh token invalid).
 * The auth controller listens to this and resets to the logged-out state;
 * the router picks that up and redirects to /login.
 */
export class AuthSessionNotifier {
  private readonly _listeners = new Set<() => void>();

  addListener(listener: () => void): void {
    this._listeners.add(listener);
  }

  removeListener(listener: () => void): void {
    this._listeners.delete(listener);
  }

  notifySessionExpired(): void {
    for (const l of [...this._listeners]) l();
  }
}

export const authSessionProvider = Provider<AuthSessionNotifier>(() => {
  return new AuthSessionNotifier();
});

/**
 * The single-flight token refresh, shared by the HTTP interceptor below and
 * the realtime socket (whose handshake the server refuses once the access
 * token expires), so the two never renew the token twice at once.
 */
export class TokenRefresher {
  constructor(private readonly _storage: TokenStorage) {}

  // Separate, interceptor-free client for the refresh call itself, so a
  // failed refresh can't recursively trigger another refresh attempt.
  private readonly _refreshDio: AxiosInstance = axios.create({ baseURL: AppConstants.baseUrl });

  private _isRefreshing = false;
  private _refreshWaiters: Array<(v: boolean) => void> = [];

  /**
   * Why the last refresh failed. The server being unreachable (offline,
   * timeout, 5xx, rate limited) says nothing about the refresh token, and
   * must not end the session — only a refusal does.
   */
  lastRefreshUnreachable = false;

  /** True when a fresh access token is now stored. */
  async refresh(): Promise<boolean> {
    if (this._isRefreshing) {
      return new Promise<boolean>((resolve) => this._refreshWaiters.push(resolve));
    }
    this._isRefreshing = true;
    this.lastRefreshUnreachable = false;
    let didRefresh = false;
    try {
      const refreshToken = await this._storage.refreshToken;
      if (refreshToken == null || refreshToken.length === 0) {
        return false;
      }
      const response = await this._refreshDio.post('/food/auth/refresh-token', { refreshToken });
      const body = response.data;
      const payload =
        body != null && typeof body === 'object' && body['data'] != null ? body['data'] : body;
      const newAccess = payload?.['accessToken'] as string | undefined;
      const newRefresh = payload?.['refreshToken'] as string | undefined;
      if (newAccess == null || newRefresh == null) {
        return false;
      }
      await this._storage.saveTokens({ accessToken: newAccess, refreshToken: newRefresh });
      didRefresh = true;
      return true;
    } catch (e) {
      if (axios.isAxiosError(e)) {
        const code = e.response?.status;
        this.lastRefreshUnreachable = code == null || code >= 500 || code === 429 || code === 408;
      }
      return false;
    } finally {
      this._isRefreshing = false;
      const waiters = this._refreshWaiters;
      this._refreshWaiters = [];
      for (const waiter of waiters) waiter(didRefresh);
    }
  }
}

export const tokenRefresherProvider = Provider<TokenRefresher>((ref) => {
  return new TokenRefresher(ref.watch(tokenStorageProvider));
});

/** Copies the axios error fields onto [api] so axios-style checks keep working. */
function _withAxiosFields(api: ApiException, error: AxiosError | null, response?: AxiosResponse): ApiException {
  api.isAxiosError = true;
  api.response = response ?? error?.response;
  api.config = (response?.config ?? error?.config) as ApiException['config'];
  api.code = error?.code;
  return api;
}

export const dioProvider = Provider<Dio>((ref) => {
  const tokenStorage = ref.watch(tokenStorageProvider);
  const session = ref.watch(authSessionProvider);
  const refresher = ref.watch(tokenRefresherProvider);

  const dio = axios.create({
    baseURL: AppConstants.baseUrl,
    // RN: axios has one overall timeout; Dart had connect/receive 20s and
    // send 30s — the longer one is used so uploads are not cut off.
    timeout: 30000,
    // RN: no default 'application/json' Content-Type — axios sets it for
    // object bodies, and forcing it would JSON-encode multipart FormData.
  });

  dio.interceptors.request.use(async (options) => {
    const token = await tokenStorage.accessToken;
    if (token != null && token.length > 0) {
      options.headers.set('Authorization', `Bearer ${token}`);
    }
    return options;
  });

  dio.interceptors.response.use(
    (response) => {
      const body = response.data;
      if (body != null && typeof body === 'object' && !Array.isArray(body) && 'success' in body) {
        if (body['success'] === true) {
          response.data = body['data'];
          return response;
        }
        // Dio's handler.reject from onResponse skips the error interceptors.
        return Promise.reject(
          _withAxiosFields(
            new ApiException(body['message']?.toString() ?? 'Something went wrong', {
              statusCode: response.status,
              data: body,
            }),
            null,
            response,
          ),
        );
      }
      return response;
    },
    async (error: unknown) => {
      if (error instanceof ApiException) return Promise.reject(error);
      if (!axios.isAxiosError(error)) return Promise.reject(error);
      const statusCode = error.response?.status;
      const path = error.config?.url ?? '';
      const isAuthEndpoint =
        path.includes('/auth/restaurant/') ||
        path.includes('/auth/refresh-token') ||
        path.includes('/restaurant/register');

      if (statusCode === 401 && !isAuthEndpoint) {
        const refreshed = await refresher.refresh();
        if (refreshed) {
          try {
            const token = await tokenStorage.accessToken;
            const retryOptions = error.config!;
            retryOptions.headers.set('Authorization', `Bearer ${token}`);
            return await dio.request(retryOptions);
          } catch {
            // fall through to structured error below
          }
        } else if (!refresher.lastRefreshUnreachable) {
          // The server refused the refresh token: the session is over. This
          // used to run on any failure, so a dropped connection at the
          // moment a token needed renewing signed the restaurant out.
          await tokenStorage.clear();
          session.notifySessionExpired();
        }
      }

      const apiException = _withAxiosFields(
        new ApiException(_extractMessage(error), {
          statusCode,
          data: error.response?.data,
        }),
        error,
      );
      return Promise.reject(apiException);
    },
  );

  return dio;
});

function _extractMessage(error: AxiosError): string {
  const data = error.response?.data as any;
  if (data != null && typeof data === 'object' && data['message'] != null) {
    return data['message'].toString();
  }
  switch (error.code) {
    case AxiosError.ECONNABORTED:
    case AxiosError.ETIMEDOUT:
      return 'Connection timed out. Please check your internet and try again.';
    case AxiosError.ERR_NETWORK:
      return 'No internet connection. Please try again.';
    default:
      return error.message ?? 'Something went wrong';
  }
}
