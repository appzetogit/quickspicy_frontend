import { Provider } from '../core/state/riverpod';
import { RestaurantRepositoryImpl } from '../data/repository/restaurant_repository_impl';
import type { RestaurantRepository } from '../domain/repository/restaurant_repository';
import { catalogRemoteDataSourceProvider } from './catalog_providers';

export const restaurantRepositoryProvider = Provider<RestaurantRepository>((ref) => {
  return new RestaurantRepositoryImpl(
    ref.watch(catalogRemoteDataSourceProvider),
    // Read (not watch) through a callback so a zone arriving later is picked up
    // on the next call without rebuilding the repository mid-flight.
    // Restaurants are shown by distance range, not by zone: zones decide
    // delivery fees and COD, not which restaurants a customer may see. A
    // customer in one zone kept seeing nothing from the next one 5 km away.
    () => null,
  );
});

