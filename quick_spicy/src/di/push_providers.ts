import { Provider } from '../core/state/riverpod';
import { PushService } from '../platform/notifications/push_service';
import { accountRemoteDataSourceProvider } from './account_providers';

export const pushServiceProvider = Provider<PushService>((ref) => {
  const service = new PushService(ref.watch(accountRemoteDataSourceProvider));
  ref.onDispose(() => service.dispose());
  return service;
});
