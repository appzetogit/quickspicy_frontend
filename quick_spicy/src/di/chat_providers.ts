import { Provider } from '../core/state/riverpod';
import { ChatRemoteDataSource } from '../data/datasources/chat_remote_datasource';
import { apiClientProvider } from './network_providers';

export const chatRemoteDataSourceProvider = Provider<ChatRemoteDataSource>((ref) => {
  return new ChatRemoteDataSource(ref.watch(apiClientProvider));
});
