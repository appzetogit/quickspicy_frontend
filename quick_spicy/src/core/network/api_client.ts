import axios, {
  AxiosError,
  type AxiosInstance,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { ApiConfig, ApiPaths } from '../config/api_config';
import {
  AuthFailure,
  Failure,
  NetworkFailure,
  NotFoundFailure,
  RateLimitFailure,
  ServerFailure,
  TimeoutFailure,
  ValidationFailure,
} from '../error/failures';
import { TokenStorage } from '../storage/token_storage';

// Dio's `Options.extra` — per-request flags our interceptors read.
declare module 'axios' {
  interface AxiosRequestConfig {
    extra?: { skipAuth?: boolean; cacheTtl?: number; [k: string]: unknown };
  }
}

type Query = Record<string, any>;

enum _Refresh {
  succeeded,
  rejected,
  unreachable,
}

/**
 * The single axios instance for the whole app.
 *
 * Responsibilities, all in one place so no call site repeats them:
 *  * base URL + timeouts
 *  * attach `Authorization: Bearer <token>`
 *  * unwrap the `{ success, message, data }` envelope so models parse `data`
 *    directly and never see `success` / `message`
 *  * on 401, refresh the token **once** (single-flight) and replay the request;
 *    if refresh fails, clear the session and notify the app
 *  * map every transport/HTTP error onto a typed [Failure]
 */
export class ApiClient {
  private readonly _dio: AxiosInstance;
  private readonly _tokens: TokenStorage;

  /**
   * Invoked when the session is unrecoverable (refresh failed / no refresh
   * token). The auth layer listens to this to drop the user to guest mode.
   */
  readonly onSessionExpired?: () => void;

  /** Guards against N concurrent 401s firing N refresh calls. */
  private _refreshInFlight: Promise<_Refresh> | null = null;

  /**
   * In-memory GET cache. Opt in per call via [get]'s `cacheTtl`; feeds an
   * instant paint via `onCache` and stands in for the network when offline.
   */
  private readonly _cacheInterceptor = new _CacheInterceptor();

  /**
   * For a customer's own data (addresses, orders, wallet). The age only
   * affects the instant-paint path; offline, the saved copy is served however
   * old it is — something on screen beats an empty page. (ms; Dart: 5 minutes)
   */
  static readonly keepForOffline: number = 5 * 60 * 1000;

  constructor({
    tokens,
    onSessionExpired,
    dio,
  }: {
    tokens: TokenStorage;
    onSessionExpired?: () => void;
    dio?: AxiosInstance;
  }) {
    this._tokens = tokens;
    this.onSessionExpired = onSessionExpired;
    this._dio = dio ?? axios.create();
    // The cache now holds the customer's own orders, addresses and wallet, so
    // it must end with their session — otherwise the next person to sign in
    // on this phone would be shown them offline.
    this._tokens.addClearListener(() => void this._cacheInterceptor.clear());

    const d = this._dio.defaults;
    d.baseURL = ApiConfig.baseUrl;
    // RN: axios has a single overall timeout; Dio split it into connect (20s)
    // and receive (30s). The receive timeout bounds the whole request here.
    d.timeout = ApiConfig.receiveTimeout;
    d.headers.common['Content-Type'] = 'application/json';
    d.headers.common['Accept'] = 'application/json';
    // We handle non-2xx ourselves so the envelope's `message` survives.
    d.validateStatus = (s) => s != null && s < 500;
    // Dio's default list format (`a=1&a=2`), not axios's `a[]=1&a[]=2`.
    d.paramsSerializer = { indexes: null };

    // Request: only the auth/log interceptor (Dio's cache interceptor has no onRequest).
    this._dio.interceptors.request.use((options) => this._onRequest(options));
    // Response/error interceptors run in registration order, as in Dio.
    this._dio.interceptors.response.use(
      (r) => this._cacheInterceptor.onResponse(r),
      (e) => this._cacheInterceptor.onError(e),
    );
    this._dio.interceptors.response.use(
      (r) => this._onResponse(r),
      (e) => this._onError(e),
    );
  }

  get raw(): AxiosInstance {
    return this._dio;
  }

  private async _onRequest(options: InternalAxiosRequestConfig): Promise<InternalAxiosRequestConfig> {
    if (options.extra?.skipAuth !== true) {
      const token = await this._tokens.accessToken;
      if (token != null && token.length > 0) {
        options.headers.set('Authorization', `Bearer ${token}`);
      }
    }
    // Dio switches to multipart for FormData bodies by itself; axios would
    // otherwise JSON-serialise the FormData because of the default header.
    if (typeof FormData !== 'undefined' && options.data instanceof FormData) {
      options.headers.set('Content-Type', 'multipart/form-data');
    }
    this._log(`→ ${(options.method ?? 'get').toUpperCase()} ${options.url ?? ''}`);
    return options;
  }

  private _onResponse(response: AxiosResponse): AxiosResponse {
    // A copy served by the cache's error fallback skips the following
    // interceptors in Dio (handler.resolve), so it isn't logged here either.
    if ((response as any)._fromCache !== true) {
      this._log(`← ${response.status} ${response.config?.url ?? ''}`);
    }
    return response;
  }

  private _onError(e: unknown): Promise<never> {
    if (axios.isAxiosError(e)) {
      this._log(`✗ ${e.config?.url ?? ''} — ${e.code} ${e.message}`);
    }
    return Promise.reject(e);
  }

  private _log(msg: string) {
    if (__DEV__) console.log(`[API] ${msg}`);
  }

  // ---------------------------------------------------------------- verbs

  /**
   * [onCache] fires synchronously — before this returns — with whatever's
   * still cached for this request, so a caller can paint that immediately
   * while the real response is in flight. The promise always resolves with
   * the network result; if the network is unreachable, the cache interceptor
   * stands in and it resolves with the last-known-good copy instead.
   *
   * `cacheTtl` is a duration in ms.
   */
  get<T = any>(
    path: string,
    {
      query,
      auth = true,
      cacheTtl,
      onCache,
    }: {
      query?: Query | null;
      auth?: boolean;
      cacheTtl?: number | null;
      onCache?: ((cached: T) => void) | null;
    } = {},
  ): Promise<T> {
    if (onCache != null) {
      const cached = this._cacheInterceptor.peek<T>(path, this._clean(query));
      if (cached != null) onCache(cached);
    }
    return this._send<T>(() =>
      this._dio.get(path, { params: this._clean(query) ?? undefined, ...this._opts(auth, cacheTtl) }),
    );
  }

  /**
   * A plain-text body -- the printable bill -- with the same auth, token
   * refresh and error mapping as every JSON call. Deliberately uncached: a
   * bill is one customer's financial record.
   */
  getText(path: string, { auth = true }: { auth?: boolean } = {}): Promise<string> {
    return this._send<string>(() =>
      this._dio.get(path, {
        responseType: 'text',
        transformResponse: [(data) => data],
        extra: { skipAuth: !auth },
      }),
    );
  }

  /**
   * A binary body -- the bill PDF -- as base64, ready for
   * `FileSystem.writeAsStringAsync(..., { encoding: Base64 })`. Same auth,
   * refresh and error mapping as every other call; uncached like [getText].
   */
  async getBase64(path: string): Promise<string> {
    const buffer = await this._send<ArrayBuffer>(() =>
      this._dio.get(path, { responseType: 'arraybuffer', transformResponse: [(data) => data] }),
    );
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return btoa(binary);
  }

  post<T = any>(
    path: string,
    { body, query, auth = true }: { body?: unknown; query?: Query | null; auth?: boolean } = {},
  ): Promise<T> {
    return this._send<T>(() =>
      this._dio.post(path, body, { params: this._clean(query) ?? undefined, ...this._opts(auth) }),
    );
  }

  patch<T = any>(path: string, { body, auth = true }: { body?: unknown; auth?: boolean } = {}): Promise<T> {
    return this._send<T>(() => this._dio.patch(path, body, this._opts(auth)));
  }

  put<T = any>(path: string, { body, auth = true }: { body?: unknown; auth?: boolean } = {}): Promise<T> {
    return this._send<T>(() => this._dio.put(path, body, this._opts(auth)));
  }

  delete<T = any>(path: string, { body, auth = true }: { body?: unknown; auth?: boolean } = {}): Promise<T> {
    return this._send<T>(() => this._dio.delete(path, { data: body, ...this._opts(auth) }));
  }

  private _opts(auth: boolean, cacheTtl?: number | null) {
    const extra: { skipAuth: boolean; cacheTtl?: number } = { skipAuth: !auth };
    if (cacheTtl != null) extra.cacheTtl = cacheTtl;
    return { extra };
  }

  /** Drops null-valued query params so we never send `?city=null`. */
  private _clean(q: Query | null | undefined): Query | null {
    if (q == null) return null;
    const out: Query = {};
    for (const [k, v] of Object.entries(q)) {
      if (v != null) out[k] = v;
    }
    return Object.keys(out).length === 0 ? null : out;
  }

  // ------------------------------------------------------------ execution

  private async _send<T>(call: () => Promise<AxiosResponse>, didRetry = false): Promise<T> {
    let response: AxiosResponse;
    try {
      response = await call();
    } catch (e) {
      throw this._mapDioException(e);
    }
    const status = response.status ?? 0;

    if (status === 401 && !didRetry) {
      const refreshed = await this._refreshOnce();
      if (refreshed === _Refresh.succeeded) return this._send<T>(call, true);
      // Could not reach the server to renew: a dropped connection, not a
      // dead session. Say so, and keep the customer signed in.
      if (refreshed === _Refresh.unreachable) throw new NetworkFailure();
      this.onSessionExpired?.();
      throw new AuthFailure(this._messageOf(response) ?? 'Session expired. Please log in again.');
    }

    if (status >= 200 && status < 300) return this._unwrap<T>(response);

    throw this._failureFor(status, this._messageOf(response), response.data);
  }

  /**
   * Unwraps `{ success, message, data }`. Bodies that aren't enveloped
   * (e.g. `/health`) pass through untouched.
   */
  private _unwrap<T>(response: AxiosResponse): T {
    const body = response.data;
    if (_isMap(body)) {
      if (body['success'] === false) {
        throw this._failureFor(response.status ?? 0, this._messageOf(response), body);
      }
      if (Object.prototype.hasOwnProperty.call(body, 'data')) return body['data'] as T;
    }
    return body as T;
  }

  /**
   * The API is inconsistent about where the human-readable reason lives:
   * success/auth envelopes use `message`, validation rejections use `error`
   * (e.g. "OTP must be exactly 4 digits"). Read both or you lose the useful half.
   */
  private _messageOf(response: AxiosResponse | undefined | null): string | null {
    const body = response?.data;
    if (!_isMap(body)) return null;
    for (const key of ['message', 'error']) {
      const value = body[key];
      if (typeof value === 'string' && value.length > 0) return value;
    }
    return null;
  }

  private _failureFor(status: number, message: string | null, body: any): Failure {
    switch (status) {
      case 400:
      case 422:
        return new ValidationFailure(message ?? 'Please check the details and try again.', this._fieldErrors(body));
      case 401:
      case 403:
        return new AuthFailure(message ?? 'Session expired. Please log in again.');
      case 404:
        return new NotFoundFailure(message ?? 'Not found.');
      case 429:
        return new RateLimitFailure(message ?? 'Too many attempts. Please wait and try again.');
      default:
        return new ServerFailure(message ?? 'Something went wrong. Please try again.', status);
    }
  }

  /**
   * Best-effort extraction of `errors: [{ path/field, msg/message }]`,
   * which is what express-validator emits.
   */
  private _fieldErrors(body: any): Record<string, string> {
    if (!_isMap(body)) return {};
    const errors = body['errors'];
    if (!Array.isArray(errors)) return {};
    const out: Record<string, string> = {};
    for (const e of errors) {
      if (_isMap(e)) {
        const rawKey = e['path'] ?? e['param'] ?? e['field'];
        const rawMsg = e['msg'] ?? e['message'];
        const key = rawKey != null ? String(rawKey) : null;
        const msg = rawMsg != null ? String(rawMsg) : null;
        if (key != null && msg != null) out[key] = msg;
      }
    }
    return out;
  }

  private _mapDioException(e: unknown): Failure {
    if (e instanceof Failure) return e;
    if (!axios.isAxiosError(e)) return new NetworkFailure();
    // Dio: connectionTimeout / sendTimeout / receiveTimeout.
    if (e.code === AxiosError.ECONNABORTED || e.code === AxiosError.ETIMEDOUT) {
      return new TimeoutFailure();
    }
    // Dio: cancel.
    if (e.code === AxiosError.ERR_CANCELED || axios.isCancel(e)) {
      return new ServerFailure('Request cancelled.');
    }
    // Dio: badResponse.
    if (e.response != null) {
      const r = e.response;
      return this._failureFor(r.status ?? 0, this._messageOf(r), r.data);
    }
    // Dio: connectionError. RN: a TLS failure (Dio's badCertificate →
    // 'Secure connection failed.') is indistinguishable from it in axios.
    if (e.code === AxiosError.ERR_NETWORK) return new NetworkFailure();
    return e.cause instanceof Failure ? e.cause : new NetworkFailure();
  }

  // -------------------------------------------------------------- refresh

  /**
   * For auth outside HTTP — the realtime socket, whose handshake the server
   * refuses once the access token expires. Goes through the same
   * single-flight refresh, so a refused socket and a burst of 401s never
   * renew twice. True when a fresh access token is now in [TokenStorage].
   */
  async refreshAccessToken(): Promise<boolean> {
    return (await this._refreshOnce()) === _Refresh.succeeded;
  }

  /** Single-flight refresh: concurrent 401s all await the same call. */
  private _refreshOnce(): Promise<_Refresh> {
    return (this._refreshInFlight ??= this._doRefresh().finally(() => {
      this._refreshInFlight = null;
    }));
  }

  /**
   * Renews the access token.
   *
   * Only a refresh token the server actually refuses ends the session. This
   * used to clear the tokens on any failure — so losing signal at the moment a
   * token needed renewing signed the customer out.
   */
  private async _doRefresh(): Promise<_Refresh> {
    const refresh = await this._tokens.refreshToken;
    if (refresh == null || refresh.length === 0) return _Refresh.rejected;
    try {
      const res = await this._dio.post(ApiPaths.refreshToken, { refreshToken: refresh }, { extra: { skipAuth: true } });
      // Statuses below 500 arrive here rather than throwing (see
      // validateStatus). Being rate limited is temporary, not a verdict.
      if (res.status === 429 || res.status === 408) {
        return _Refresh.unreachable;
      }
      const data = _isMap(res.data) ? res.data['data'] : null;
      const access: string | null = _isMap(data) ? ((data['accessToken'] as string | null | undefined) ?? null) : null;
      const newRefresh: string | null = _isMap(data)
        ? ((data['refreshToken'] as string | null | undefined) ?? null)
        : null;
      if (res.status === 400 || res.status === 401 || res.status === 403) {
        // A real refusal. Kept, the dead token was sent again and again.
        await this._tokens.clear();
        this.onSessionExpired?.();
        return _Refresh.rejected;
      }
      if (access == null || access.length === 0) return _Refresh.unreachable;
      await this._tokens.save({ accessToken: access, refreshToken: newRefresh ?? refresh });
      this._log('token refreshed');
      return _Refresh.succeeded;
    } catch (e) {
      if (axios.isAxiosError(e)) {
        // No response at all — offline, timed out, DNS — says nothing about the
        // token. A 5xx is the server's own trouble. Only a 4xx is a verdict.
        const code = e.response?.status;
        if (code == null || code >= 500) return _Refresh.unreachable;
        await this._tokens.clear();
        return _Refresh.rejected;
      }
      await this._tokens.clear();
      return _Refresh.rejected;
    }
  }
}

function _isMap(v: unknown): v is Record<string, any> {
  return v != null && typeof v === 'object' && !Array.isArray(v);
}

/** Dart `DateTime.tryParse` on an ISO string. */
function _tryParseDate(s: unknown): Date | null {
  if (typeof s !== 'string') return null;
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

class _CacheEntry {
  readonly data: any;
  readonly expiresAt: Date;
  readonly storedAt: Date;

  /**
   * The request's key with the location fields dropped; null for entries
   * saved before this existed, which then only ever match exactly.
   */
  readonly looseKey: string | null;

  constructor(data: any, expiresAt: Date, { storedAt, looseKey }: { storedAt?: Date | null; looseKey?: string | null } = {}) {
    this.data = data;
    this.expiresAt = expiresAt;
    this.storedAt = storedAt ?? expiresAt;
    this.looseKey = looseKey ?? null;
  }
}

/**
 * Caches successful GET responses in memory, backed by AsyncStorage so a
 * kill-and-relaunch doesn't lose them (opt in via `cacheTtl` in
 * [ApiClient.get]). Never short-circuits the network — a request always
 * goes out — but offers two ways to fall back on the cached copy:
 *  * [peek] — a synchronous read a caller can use to paint a screen
 *    immediately, before the live response lands.
 *  * [onError] — if the request itself fails (no connection, timeout,
 *    server down), resolve with whatever's cached instead of erroring, no
 *    matter its age. Something on screen beats a failure toast.
 */
class _CacheInterceptor {
  private static readonly _prefsKey = 'http_cache_v1';

  private readonly _cache = new Map<string, _CacheEntry>();

  constructor() {
    void this._hydrate();
  }

  private async _hydrate(): Promise<void> {
    const raw = await AsyncStorage.getItem(_CacheInterceptor._prefsKey);
    if (raw == null) return;
    try {
      const decoded = JSON.parse(raw) as Record<string, any>;
      for (const [key, value] of Object.entries(decoded)) {
        const entry = value as Record<string, any>;
        const expiresAt = new Date(entry['expiresAt'] as string);
        if (isNaN(expiresAt.getTime())) throw new Error('bad expiresAt');
        this._cache.set(
          key,
          new _CacheEntry(entry['data'], expiresAt, {
            storedAt: _tryParseDate(`${entry['storedAt']}`),
            looseKey: (entry['looseKey'] as string | null | undefined) ?? null,
          }),
        );
      }
    } catch (_) {
      // Corrupt or old-shape cache — start fresh rather than crash on it.
    }
  }

  /** A still-fresh cached value, or null if nothing usable is cached. */
  peek<T>(path: string, query: Query | null | undefined): T | null {
    const hit = this._cache.get(this._keyFor(path, query));
    if (hit == null || hit.expiresAt.getTime() < Date.now()) return null;
    return hit.data as T;
  }

  onResponse(response: AxiosResponse): AxiosResponse {
    const ttl = response.config?.extra?.cacheTtl;
    const status = response.status ?? 0;
    if (ttl != null && status >= 200 && status < 300) {
      const path = response.config.url ?? '';
      const query = response.config.params as Query | undefined;
      const now = new Date();
      this._cache.set(
        this._keyFor(path, query),
        new _CacheEntry(response.data, new Date(now.getTime() + ttl), {
          storedAt: now,
          looseKey: this._looseKeyFor(path, query),
        }),
      );
      this._prune();
      this._persistSoon();
    }
    return response;
  }

  onError(err: unknown): AxiosResponse | Promise<never> {
    if (axios.isAxiosError(err) && err.config?.extra?.cacheTtl != null) {
      const path = err.config.url ?? '';
      const query = err.config.params as Query | undefined;
      const hit = this._cache.get(this._keyFor(path, query)) ?? this._latestLooseMatch(path, query);
      if (hit != null) {
        const resolved: AxiosResponse & { _fromCache: boolean } = {
          data: hit.data,
          status: 200,
          statusText: 'OK',
          headers: {},
          config: err.config,
          request: err.request,
          _fromCache: true,
        };
        return resolved;
      }
    }
    return Promise.reject(err);
  }

  /** Oldest answers go first; every place and menu ever opened used to stay. */
  private _prune(): void {
    if (this._cache.size <= 60) return;
    const oldest = [...this._cache.entries()].sort((a, b) => a[1].storedAt.getTime() - b[1].storedAt.getTime());
    for (const [key] of oldest.slice(0, this._cache.size - 60)) this._cache.delete(key);
  }

  private _persistTimer: ReturnType<typeof setTimeout> | undefined;

  /**
   * Saves once, a moment after the last answer of a burst. Writing the cache
   * out is a single long JSON.stringify: done after every answer it froze
   * taps and the back button for seconds while Home loaded.
   */
  private _persistSoon(): void {
    clearTimeout(this._persistTimer);
    this._persistTimer = setTimeout(() => void this._persist(), 3000);
  }

  /**
   * Writes the cache back as one blob: the newest copy of each request, which
   * is all the offline fallback reads, and no single restaurant's pages.
   */
  private async _persist(): Promise<void> {
    const newest = new Map<string, [string, _CacheEntry]>();
    this._cache.forEach((v, k) => {
      if (/\/restaurants\/[^/?]+/.test(k)) return;
      const best = newest.get(v.looseKey ?? k);
      if (best == null || v.storedAt > best[1].storedAt) newest.set(v.looseKey ?? k, [k, v]);
    });
    const json: Record<string, any> = {};
    newest.forEach(([k, v]) => {
      json[k] = {
        data: v.data,
        expiresAt: v.expiresAt.toISOString(),
        storedAt: v.storedAt.toISOString(),
        looseKey: v.looseKey,
      };
    });
    await AsyncStorage.setItem(_CacheInterceptor._prefsKey, JSON.stringify(json));
  }

  /**
   * Where the customer is, which zone that fell in, how far to look. They
   * change between launches — offline the zone cannot even be looked up — so
   * an exact match on them meant the feed saved online was never found
   * offline, and Home read "Couldn't load" with a full cache behind it.
   */
  private static readonly _volatileParams = new Set(['lat', 'lng', 'zoneId', 'radiusKm']);

  private _looseKeyFor(path: string, query: Query | null | undefined): string {
    const q: Query = { ...(query ?? {}) };
    for (const k of Object.keys(q)) {
      if (_CacheInterceptor._volatileParams.has(k)) delete q[k];
    }
    return this._keyFor(path, q);
  }

  /**
   * Offline fallback when nothing matches exactly: the newest copy of the
   * same request with the location fields ignored — the last list shown.
   */
  private _latestLooseMatch(path: string, query: Query | null | undefined): _CacheEntry | null {
    const loose = this._looseKeyFor(path, query);
    let best: _CacheEntry | null = null;
    for (const entry of this._cache.values()) {
      if (entry.looseKey !== loose) continue;
      if (best == null || entry.storedAt.getTime() > best.storedAt.getTime()) best = entry;
    }
    return best;
  }

  /** Forgets everything — on logout, account deletion, or a refused session. */
  async clear(): Promise<void> {
    this._cache.clear();
    clearTimeout(this._persistTimer);
    await AsyncStorage.removeItem(_CacheInterceptor._prefsKey);
  }

  private _keyFor(path: string, query: Query | null | undefined): string {
    const sorted = Object.entries(query ?? {}).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    return `${path}?${sorted.map(([k, v]) => `${k}=${v}`).join('&')}`;
  }
}
