import type { FavoritesResponse } from '../../data/datasources/favorites_remote_datasource';

/** Contract for favorited restaurant and food IDs, synchronized with backend. */
export abstract class FavoritesRepository {
  abstract getFavoriteIds(): Promise<Set<string>>;
  abstract saveFavoriteIds(ids: Set<string>): Promise<void>;

  abstract getFavoriteFoodIds(): Promise<Set<string>>;
  abstract saveFavoriteFoodIds(ids: Set<string>): Promise<void>;

  abstract getRemoteFavorites(): Promise<FavoritesResponse | null>;
  abstract syncWithBackend(): Promise<void>;
  abstract toggleFavoriteRestaurant(restaurantId: string, isFavorite: boolean): Promise<void>;
  abstract toggleFavoriteFood(foodId: string, isFavorite: boolean): Promise<void>;

  /**
   * Drops the cached ids. The cache is not keyed by user, so without this the
   * next account to log in on the device inherits the previous one's hearts.
   */
  abstract clearLocal(): Promise<void>;
}
