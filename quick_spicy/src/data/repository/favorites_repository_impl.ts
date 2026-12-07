import AsyncStorage from '@react-native-async-storage/async-storage';
import type { FavoritesRepository } from '../../domain/repository/favorites_repository';
import type { FavoritesRemoteDataSource, FavoritesResponse } from '../datasources/favorites_remote_datasource';

/** SharedPreferences `getStringList` / `setStringList` over AsyncStorage (JSON array). */
async function getStringList(key: string): Promise<string[] | null> {
  const raw = await AsyncStorage.getItem(key);
  if (raw == null) return null;
  try {
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list.map((e) => `${e}`) : null;
  } catch (_) {
    return null;
  }
}

async function setStringList(key: string, value: string[]): Promise<void> {
  await AsyncStorage.setItem(key, JSON.stringify(value));
}

/** Favorites store with backend sync and local-storage fallback. */
export class FavoritesRepositoryImpl implements FavoritesRepository {
  private static readonly _keyRestaurant = 'favorite_restaurant_ids';
  private static readonly _keyFood = 'favorite_food_ids';

  constructor(private readonly _remote: FavoritesRemoteDataSource | null = null) {}

  async getFavoriteIds(): Promise<Set<string>> {
    return new Set((await getStringList(FavoritesRepositoryImpl._keyRestaurant)) ?? []);
  }

  async saveFavoriteIds(ids: Set<string>): Promise<void> {
    await setStringList(FavoritesRepositoryImpl._keyRestaurant, [...ids]);
  }

  async getFavoriteFoodIds(): Promise<Set<string>> {
    return new Set((await getStringList(FavoritesRepositoryImpl._keyFood)) ?? []);
  }

  async saveFavoriteFoodIds(ids: Set<string>): Promise<void> {
    await setStringList(FavoritesRepositoryImpl._keyFood, [...ids]);
  }

  async toggleFavoriteRestaurant(restaurantId: string, isFavorite: boolean): Promise<void> {
    const ids = new Set((await getStringList(FavoritesRepositoryImpl._keyRestaurant)) ?? []);

    if (isFavorite) {
      ids.add(restaurantId);
    } else {
      ids.delete(restaurantId);
    }

    if (this._remote != null) {
      try {
        await this._remote.toggleFavoriteRestaurant(restaurantId, isFavorite);
        await setStringList(FavoritesRepositoryImpl._keyRestaurant, [...ids]);
      } catch (e) {
        console.log(
          `[FAVORITE] [Repository Error] Toggle restaurant failed for ID: ${restaurantId} | Action: ${isFavorite ? 'ADD' : 'REMOVE'} | Error: ${e}`,
        );
        throw e;
      }
    } else {
      await setStringList(FavoritesRepositoryImpl._keyRestaurant, [...ids]);
    }
  }

  async toggleFavoriteFood(foodId: string, isFavorite: boolean): Promise<void> {
    const ids = new Set((await getStringList(FavoritesRepositoryImpl._keyFood)) ?? []);

    if (isFavorite) {
      ids.add(foodId);
    } else {
      ids.delete(foodId);
    }

    if (this._remote != null) {
      try {
        await this._remote.toggleFavoriteFood(foodId, isFavorite);
        await setStringList(FavoritesRepositoryImpl._keyFood, [...ids]);
      } catch (e) {
        console.log(
          `[FAVORITE] [Repository Error] Toggle food failed for ID: ${foodId} | Action: ${isFavorite ? 'ADD' : 'REMOVE'} | Error: ${e}`,
        );
        throw e;
      }
    } else {
      await setStringList(FavoritesRepositoryImpl._keyFood, [...ids]);
    }
  }

  async getRemoteFavorites(): Promise<FavoritesResponse | null> {
    if (this._remote == null) return null;
    try {
      const res = await this._remote.getFavorites();
      await setStringList(FavoritesRepositoryImpl._keyRestaurant, [...res.restaurantIds]);
      await setStringList(FavoritesRepositoryImpl._keyFood, [...res.foodIds]);
      return res;
    } catch (e) {
      console.log(`[FAVORITE] Repository getRemoteFavorites Error: ${e}`);
      return null;
    }
  }

  async syncWithBackend(): Promise<void> {
    await this.getRemoteFavorites();
  }

  async clearLocal(): Promise<void> {
    await AsyncStorage.removeItem(FavoritesRepositoryImpl._keyRestaurant);
    await AsyncStorage.removeItem(FavoritesRepositoryImpl._keyFood);
  }
}
