import { Failure } from '../../core/error/failures';
import { ApiResponse } from '../../core/network/api_response';
import type { RestaurantRepository } from '../../domain/repository/restaurant_repository';
import type { CatalogRemoteDataSource } from '../datasources/catalog_remote_datasource';
import type { CategoryModel } from '../models/category_model';
import type { FoodModel } from '../models/food_model';
import type { RestaurantModel } from '../models/restaurant_model';
import { UserLocation } from '../../presentation/home/viewmodels/user_location_provider';

/**
 * Backend-backed catalog repository.
 *
 * [zoneIdProvider] is a callback rather than a value so every call picks up
 * the zone detected after location permission, without this repository being
 * rebuilt or holding a stale id.
 */
export class RestaurantRepositoryImpl implements RestaurantRepository {
  constructor(
    private readonly _remote: CatalogRemoteDataSource,
    private readonly _zoneId: () => string | null,
  ) {}

  /**
   * Where the order is going, for distance-aware listings: the picked delivery
   * address, falling back to the phone. The backend only computes
   * `distanceInKm` when it is given lat/lng — omitting them is why every
   * restaurant card rendered without a real distance. Null (no address and
   * location off) simply means the response carries no distance, which the UI
   * already shows as an em dash rather than inventing a number.
   */
  private get _here(): { lat: number; lng: number } | null {
    return UserLocation.discoveryPoint ?? null;
  }

  getCategories({
    onCache,
  }: { onCache?: ((list: CategoryModel[]) => void) | null } = {}): Promise<ApiResponse<CategoryModel[]>> {
    return this._guard(() => this._remote.getCategories({ zoneId: this._zoneId(), onCache }));
  }

  getFeaturedRestaurants(): Promise<ApiResponse<RestaurantModel[]>> {
    return this._guard(() =>
      this._remote.getRestaurants({
        zoneId: this._zoneId(),
        sortBy: 'rating',
        limit: 20,
        lat: this._here?.lat,
        lng: this._here?.lng,
      }),
    );
  }

  getPopularRestaurants({
    onCache,
  }: { onCache?: ((list: RestaurantModel[]) => void) | null } = {}): Promise<ApiResponse<RestaurantModel[]>> {
    return this._guard(() =>
      this._remote.getRestaurants({
        zoneId: this._zoneId(),
        limit: 50,
        lat: this._here?.lat,
        lng: this._here?.lng,
        onCache,
      }),
    );
  }

  getRestaurantMenu(restaurantId: string): Promise<ApiResponse<FoodModel[]>> {
    return this._guard(() => this._remote.getRestaurantMenu(restaurantId));
  }

  getPopularFoods({
    onCache,
  }: { onCache?: ((list: FoodModel[]) => void) | null } = {}): Promise<ApiResponse<FoodModel[]>> {
    return this._guard(() => this._remote.getPublicFoods({ zoneId: this._zoneId(), onCache }));
  }

  /** The ₹99 rail — returns only foods where final selling price <= 99 */
  getBestOffers({
    onCache,
  }: { onCache?: ((list: FoodModel[]) => void) | null } = {}): Promise<ApiResponse<FoodModel[]>> {
    return this._guard(async () => {
      const eligible = (f: FoodModel) => f.price <= 99.0;
      const foods = await this._remote.getPublicFoods({
        zoneId: this._zoneId(),
        promo: 'switch99',
        onCache: onCache == null ? null : (cached) => onCache(cached.filter(eligible)),
      });
      return foods.filter(eligible);
    });
  }

  private async _guard<T>(run: () => Promise<T>): Promise<ApiResponse<T>> {
    try {
      return ApiResponse.success(await run());
    } catch (f) {
      if (f instanceof Failure) return ApiResponse.error<T>(f.message);
      return ApiResponse.error<T>('Something went wrong. Please try again.');
    }
  }
}
