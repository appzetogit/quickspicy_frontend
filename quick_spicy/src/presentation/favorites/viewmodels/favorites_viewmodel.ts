import { AsyncData, AsyncNotifier, AsyncNotifierProvider, Provider } from '../../../core/state/riverpod';
import type { FoodModel } from '../../../data/models/food_model';
import type { RestaurantModel } from '../../../data/models/restaurant_model';
import { favoritesRepositoryProvider } from '../../../di/favorites_providers';
import type { FavoritesRepository } from '../../../domain/repository/favorites_repository';
import { authViewModelProvider } from '../../auth/viewmodels/auth_viewmodel';

export class FavoritesState {
  readonly restaurantIds: Set<string>;
  readonly foodIds: Set<string>;
  readonly restaurants: RestaurantModel[];
  readonly foods: FoodModel[];

  constructor(
    p: {
      restaurantIds?: Set<string>;
      foodIds?: Set<string>;
      restaurants?: RestaurantModel[];
      foods?: FoodModel[];
    } = {},
  ) {
    this.restaurantIds = p.restaurantIds ?? new Set();
    this.foodIds = p.foodIds ?? new Set();
    this.restaurants = p.restaurants ?? [];
    this.foods = p.foods ?? [];
  }

  copyWith(p: {
    restaurantIds?: Set<string>;
    foodIds?: Set<string>;
    restaurants?: RestaurantModel[];
    foods?: FoodModel[];
  }): FavoritesState {
    return new FavoritesState({
      restaurantIds: p.restaurantIds ?? this.restaurantIds,
      foodIds: p.foodIds ?? this.foodIds,
      restaurants: p.restaurants ?? this.restaurants,
      foods: p.foods ?? this.foods,
    });
  }

  toString(): string {
    return `FavoritesState(restaurantIds: ${this.restaurantIds.size}, foodIds: ${this.foodIds.size})`;
  }
}

export class FavoritesViewModel extends AsyncNotifier<FavoritesState> {
  private repository!: FavoritesRepository; // re-assigned on every rebuild
  private readonly pendingToggles = new Set<string>();

  async build(): Promise<FavoritesState> {
    this.repository = this.ref.watch(favoritesRepositoryProvider);
    // Rebuilt — and so re-fetched from the server — when the signed-in customer
    // changes: built as a guest, it never loaded the account's favourites (QA 167).
    const userId = this.ref.watch(authViewModelProvider.select((s) => s.value?.id ?? null));

    const localR = await this.repository.getFavoriteIds();
    const localF = await this.repository.getFavoriteFoodIds();
    const initialState = new FavoritesState({ restaurantIds: new Set(localR), foodIds: new Set(localF) });

    console.log(
      `[FAVORITE] [Initial State Built] Restaurant Count: ${initialState.restaurantIds.size} | Food Count: ${initialState.foodIds.size}`,
    );

    // The server is the source of truth; the local ids only paint the hearts until it answers.
    if (userId != null) void Promise.resolve().then(() => this.syncWithBackend());

    return initialState;
  }

  private async syncWithBackend(): Promise<void> {
    try {
      console.log('[FAVORITE] [Backend Sync Started]');
      const remoteRes = await this.repository.getRemoteFavorites();
      const current = this.state.value ?? new FavoritesState();

      // A heart tapped while the list was in flight: its own call settles it.
      if (remoteRes != null && this.pendingToggles.size === 0) {
        const updatedState = current.copyWith({
          restaurantIds: new Set(remoteRes.restaurantIds),
          foodIds: new Set(remoteRes.foodIds),
          restaurants: remoteRes.restaurants,
          foods: remoteRes.foods,
        });
        this.state = new AsyncData(updatedState);
        console.log(`[FAVORITE] [Backend Sync Success & State Updated] State: ${updatedState}`);
      }
    } catch (e) {
      console.log(`[FAVORITE] [Backend Sync Failed] Exception: ${e}`);
    }
  }

  isRestaurantFavorite(restaurantId: string): boolean {
    return this.state.value?.restaurantIds.has(restaurantId) ?? false;
  }

  isFoodFavorite(foodId: string): boolean {
    return this.state.value?.foodIds.has(foodId) ?? false;
  }

  /**
   * Toggles favorite status for a restaurant with optimistic update,
   * rapid-tap prevention, backend sync, and graceful error revert.
   */
  async toggle(restaurantId: string, restaurant?: RestaurantModel | null): Promise<void> {
    const key = `r_${restaurantId}`;
    console.log(`[FAVORITE] [Tap Detected] Entity Type: Restaurant | Entity ID: ${restaurantId}`);

    if (this.pendingToggles.has(key)) {
      console.log(`[FAVORITE] [Duplicate Tap Blocked] Request already in-flight for Restaurant ID: ${restaurantId}`);
      return;
    }
    this.pendingToggles.add(key);

    const current = this.state.value ?? new FavoritesState();
    const currentR = new Set(current.restaurantIds);
    const isCurrentlyFav = currentR.has(restaurantId);
    const isAdding = !isCurrentlyFav;

    console.log(
      `[FAVORITE] [State Before Update] Restaurant ID: ${restaurantId} | Is Favorite: ${isCurrentlyFav} | Next Action: ${isAdding ? 'ADD' : 'REMOVE'}`,
    );

    let updatedRList = [...current.restaurants];
    if (isAdding) {
      currentR.add(restaurantId);
      if (restaurant != null && !updatedRList.some((r) => r.id === restaurantId)) {
        updatedRList.push(restaurant);
      }
    } else {
      currentR.delete(restaurantId);
      updatedRList = updatedRList.filter((r) => r.id !== restaurantId);
    }

    // 1. Optimistic UI update immediately with updated IDs and model list
    const nextState = current.copyWith({ restaurantIds: currentR, restaurants: updatedRList });
    this.state = new AsyncData(nextState);

    console.log(
      `[FAVORITE] [State After Update / UI Rebuild Triggered] Restaurant ID: ${restaurantId} | New State: ${currentR.has(restaurantId)}`,
    );

    // 2. Persist locally and sync with backend
    try {
      await this.repository.toggleFavoriteRestaurant(restaurantId, isAdding);
      console.log(`[FAVORITE] [Persist & API Success] Restaurant ID: ${restaurantId}`);
    } catch (e) {
      // 3. Revert on failure
      console.log(`[FAVORITE] [API Failed - Reverting State] Restaurant ID: ${restaurantId} | Error: ${e}`);
      this.state = new AsyncData(current);
    } finally {
      this.pendingToggles.delete(key);
    }
  }

  /**
   * Toggles favorite status for a food item with optimistic update,
   * rapid-tap prevention, backend sync, and graceful error revert.
   */
  async toggleFood(foodId: string, food?: FoodModel | null): Promise<void> {
    const key = `f_${foodId}`;
    console.log(`[FAVORITE] [Tap Detected] Entity Type: Food/Dish | Entity ID: ${foodId}`);

    if (this.pendingToggles.has(key)) {
      console.log(`[FAVORITE] [Duplicate Tap Blocked] Request already in-flight for Food ID: ${foodId}`);
      return;
    }
    this.pendingToggles.add(key);

    const current = this.state.value ?? new FavoritesState();
    const currentF = new Set(current.foodIds);
    const isCurrentlyFav = currentF.has(foodId);
    const isAdding = !isCurrentlyFav;

    console.log(
      `[FAVORITE] [State Before Update] Food ID: ${foodId} | Is Favorite: ${isCurrentlyFav} | Next Action: ${isAdding ? 'ADD' : 'REMOVE'}`,
    );

    let updatedFList = [...current.foods];
    if (isAdding) {
      currentF.add(foodId);
      if (food != null && !updatedFList.some((f) => f.id === foodId)) {
        updatedFList.push(food);
      }
    } else {
      currentF.delete(foodId);
      updatedFList = updatedFList.filter((f) => f.id !== foodId);
    }

    // 1. Optimistic UI update immediately with updated IDs and model list
    const nextState = current.copyWith({ foodIds: currentF, foods: updatedFList });
    this.state = new AsyncData(nextState);

    console.log(`[FAVORITE] [State After Update / UI Rebuild Triggered] Food ID: ${foodId} | New State: ${currentF.has(foodId)}`);

    // 2. Persist locally and sync with backend
    try {
      await this.repository.toggleFavoriteFood(foodId, isAdding);
      console.log(`[FAVORITE] [Persist & API Success] Food ID: ${foodId}`);
    } catch (e) {
      // 3. Revert on failure
      console.log(`[FAVORITE] [API Failed - Reverting State] Food ID: ${foodId} | Error: ${e}`);
      this.state = new AsyncData(current);
    } finally {
      this.pendingToggles.delete(key);
    }
  }
}

export const favoritesViewModelProvider = AsyncNotifierProvider<FavoritesViewModel, FavoritesState>(
  () => new FavoritesViewModel(),
);

const EMPTY_IDS: Set<string> = new Set();
export const favoriteFoodIdsProvider = Provider<Set<string>>((ref) => {
  return ref.watch(favoritesViewModelProvider).value?.foodIds ?? EMPTY_IDS;
});
