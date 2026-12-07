import { Provider } from '../core/state/riverpod';
import { AccountRemoteDataSource } from '../data/datasources/account_remote_datasource';
import { apiClientProvider, tokenStorageProvider } from './network_providers';

export const accountRemoteDataSourceProvider = Provider<AccountRemoteDataSource>((ref) => {
  return new AccountRemoteDataSource(ref.watch(apiClientProvider), ref.watch(tokenStorageProvider));
});
