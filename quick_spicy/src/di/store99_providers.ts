import { Provider } from '../core/state/riverpod';
import { Store99RepositoryImpl } from '../data/repository/store99_repository_impl';
import type { Store99Repository } from '../domain/repository/store99_repository';
import { Store99Service } from '../domain/service/store99_service';
import { catalogRemoteDataSourceProvider } from './catalog_providers';

export const store99RepositoryProvider = Provider<Store99Repository>((ref) => {
  return new Store99RepositoryImpl(
    ref.watch(catalogRemoteDataSourceProvider),
    // Restaurants are shown by distance range, not by zone: zones decide
    // delivery fees and COD, not which restaurants a customer may see. A
    // customer in one zone kept seeing nothing from the next one 5 km away.
    () => null,
  );
});

export const store99ServiceProvider = Provider<Store99Service>((ref) => {
  return new Store99Service(ref.watch(store99RepositoryProvider));
});
