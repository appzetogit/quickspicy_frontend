import { Provider } from '../core/state/riverpod';
import { AddressRemoteDataSource } from '../data/datasources/address_remote_datasource';
import { apiClientProvider } from './network_providers';

export const addressRemoteDataSourceProvider = Provider<AddressRemoteDataSource>((ref) => {
  return new AddressRemoteDataSource(ref.watch(apiClientProvider));
});
