import type { AxiosResponse, InternalAxiosRequestConfig } from 'axios';

/**
 * The backend's error, as every failed request rejects with it.
 *
 * RN: Dart's interceptor threw a DioException with this nested in `.error`.
 * Here the interceptor rejects with the ApiException itself, so
 * `e instanceof ApiException` works directly; it also carries the axios
 * error fields (`isAxiosError`, `response`, `config`, `code`) so
 * `axios.isAxiosError(e)` / `e.response?.status` keep working, and `.error`
 * points back at itself for callers that unwrap the Dio shape.
 */
export class ApiException extends Error {
  readonly statusCode?: number;
  readonly data: any;

  // axios-compatible fields (see class doc).
  isAxiosError = false;
  response?: AxiosResponse;
  config?: InternalAxiosRequestConfig;
  code?: string;

  constructor(message: string, opts: { statusCode?: number | null; data?: any } = {}) {
    super(message);
    this.name = 'ApiException';
    this.statusCode = opts.statusCode ?? undefined;
    this.data = opts.data;
    Object.setPrototypeOf(this, ApiException.prototype);
  }

  /** Dart `DioException.error` — the nested ApiException (this one). */
  get error(): ApiException {
    return this;
  }

  override toString(): string {
    return this.message;
  }
}

/**
 * Dart extension `ApiErrorMessage on Object` → `apiMessage(err, fallback)`.
 *
 * dio_client's interceptor rejects with the real [ApiException] (or, in the
 * Dart shape, nests it in `.error`) — this unwraps either, so catch blocks
 * show the backend's actual message instead of their generic fallback.
 */
export function apiMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiException) return err.message;
  const nested = (err as { error?: unknown } | null | undefined)?.error;
  if (nested instanceof ApiException) return nested.message;
  return fallback;
}
