import { Provider } from '../core/state/riverpod';
import { OrderRemoteDataSource } from '../data/datasources/order_remote_datasource';
import { OrderRtdbDataSource } from '../data/datasources/order_rtdb_datasource';
import { apiClientProvider } from './network_providers';

export const orderRemoteDataSourceProvider = Provider<OrderRemoteDataSource>((ref) => {
  return new OrderRemoteDataSource(ref.watch(apiClientProvider));
});

export const orderRtdbDataSourceProvider = Provider<OrderRtdbDataSource>((ref) => {
  return new OrderRtdbDataSource();
});
