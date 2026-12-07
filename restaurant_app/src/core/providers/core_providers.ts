import { Provider } from '../state/riverpod';
import { TokenStorage, defaultSecureStorage, type FlutterSecureStorage } from '../storage/token_storage';

export const secureStorageProvider = Provider<FlutterSecureStorage>(() => {
  return defaultSecureStorage;
});

export const tokenStorageProvider = Provider<TokenStorage>((ref) => {
  return new TokenStorage(ref.watch(secureStorageProvider));
});
