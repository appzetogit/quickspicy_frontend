import { FutureProvider, Provider } from '../core/state/riverpod';
import { CatalogRemoteDataSource } from '../data/datasources/catalog_remote_datasource';
import type { FoodModel } from '../data/models/food_model';
import type { FoodAddon } from '../data/models/food_variant';
import type { RestaurantModel } from '../data/models/restaurant_model';
import { hiddenRestaurantsProvider } from '../presentation/restaurant/viewmodels/hidden_restaurants';
import { apiClientProvider } from './network_providers';

/**
 * Discovery transport — shared by the catalog repository, zone detection and
 * search, so they all go through the one HTTP client instance.
 */
export const catalogRemoteDataSourceProvider = Provider<CatalogRemoteDataSource>((ref) => {
  const hidden: Record<string, string> | Map<string, string> = ref.watch(hiddenRestaurantsProvider);
  const ids = hidden instanceof Map ? [...hidden.keys()] : Object.keys(hidden);
  return new CatalogRemoteDataSource(ref.watch(apiClientProvider), new Set(ids));
});

/**
 * Restaurant-scoped add-ons, cached per restaurant for the session.
 *
 * Returns an empty list on failure so the variant sheet still shows sizes
 * when the add-on endpoint is unavailable.
 */
export const restaurantAddonsProvider = FutureProvider.family<FoodAddon[], string>(async (ref, restaurantId) => {
  if (restaurantId.length === 0) return [];
  try {
    return await ref.watch(catalogRemoteDataSourceProvider).getAddons(restaurantId);
  } catch (_) {
    return [];
  }
});

/**
 * Resolves any restaurant by id regardless of whether it's in the current
 * "nearby" list — used by the cart header, which must show the right name
 * even if the user has since moved out of that zone.
 */
export const restaurantByIdProvider = FutureProvider.family<RestaurantModel | null, string>(
  async (ref, restaurantId) => {
    if (restaurantId.length === 0) return null;
    try {
      return await ref.watch(catalogRemoteDataSourceProvider).getRestaurantById(restaurantId);
    } catch (_) {
      return null;
    }
  },
);

/** The restaurant's full public detail, for the info screen. */
export const restaurantDetailProvider = FutureProvider.family<Record<string, any> | null, string>(
  (ref, restaurantId) => {
    return ref.watch(catalogRemoteDataSourceProvider).getRestaurantDetail(restaurantId);
  },
);

/**
 * Resolves any food item by foodId and optional restaurantId from the backend.
 * Used for deep linking when opening a shared product link directly.
 */
export const foodByIdProvider = FutureProvider.family<FoodModel | null, { foodId: string; restaurantId: string }>(
  async (ref, args) => {
    if (args.foodId.length === 0) return null;
    const dataSource = ref.watch(catalogRemoteDataSourceProvider);

    if (args.restaurantId.length > 0) {
      try {
        const menu = await dataSource.getRestaurantMenu(args.restaurantId);
        const match = menu.find((f) => f.id === args.foodId) ?? null;
        if (match != null) return match;
      } catch (_) {}
    }

    try {
      const foods = await dataSource.getPublicFoods({ limit: 200 });
      return foods.find((f) => f.id === args.foodId) ?? null;
    } catch (_) {
      return null;
    }
  },
);
