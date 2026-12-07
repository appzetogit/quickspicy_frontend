/**
 * Port of core/network/dio_client.dart. Dio → axios: `dio.get(path, { params })`,
 * `res.data`, and a non-2xx status rejects with an AxiosError (Dio's
 * DioException), exactly as before.
 */
import axios, { type AxiosInstance } from 'axios';
import { Provider } from '../state/riverpod';
import { AppConstants } from '../constants/app_constants';
import { tokenStorageProvider } from '../storage/token_storage';
import { authEventBusProvider } from './auth_event_bus';
import { AuthInterceptor } from './auth_interceptor';

/** The app's HTTP client type (Dart `Dio`). */
export type Dio = AxiosInstance;

/**
 * One interceptor for the app, so the realtime socket renews its token
 * through the same single-flight refresh as every HTTP call.
 */
export const authInterceptorProvider = Provider<AuthInterceptor>((ref) => {
  return new AuthInterceptor({
    tokenStorage: ref.read(tokenStorageProvider),
    authEventBus: ref.read(authEventBusProvider),
  });
});

export const dioProvider = Provider<Dio>((ref) => {
  const dio = axios.create({
    baseURL: AppConstants.baseUrl,
    // RN: axios has one overall timeout; Dio split it into connect (20s),
    // receive (20s) and send (30s). The longest bounds the whole request.
    timeout: 30000,
    // Dio's default list format (`a=1&a=2`), not axios's `a[]=1&a[]=2`.
    paramsSerializer: { indexes: null },
  });

  const auth = ref.read(authInterceptorProvider);
  dio.interceptors.request.use(auth.onRequest);
  dio.interceptors.response.use((r) => r, auth.onError);

  if (__DEV__) {
    // LogInterceptor(requestBody, responseBody, error).
    dio.interceptors.request.use((options) => {
      console.log(`*** Request ***\nuri: ${options.baseURL ?? ''}${options.url ?? ''}\ndata: ${JSON.stringify(options.data ?? null)}`);
      return options;
    });
    dio.interceptors.response.use(
      (r) => {
        console.log(`*** Response ***\nuri: ${r.config.url ?? ''}\nstatusCode: ${r.status}\n${JSON.stringify(r.data)}`);
        return r;
      },
      (e: unknown) => {
        if (axios.isAxiosError(e)) {
          console.log(`*** DioException ***:\nuri: ${e.config?.url ?? ''}\n${e.message}\n${JSON.stringify(e.response?.data ?? null)}`);
        }
        return Promise.reject(e);
      },
    );
  }

  return dio;
});
