import { Failure } from '../../core/error/failures';
import { ApiResponse } from '../../core/network/api_response';
import { Store99Brand } from '../../domain/model/store99_brand';
import { Store99Cuisine } from '../../domain/model/store99_cuisine';
import { Store99Product } from '../../domain/model/store99_product';
import type { Store99Repository } from '../../domain/repository/store99_repository';
import type { CatalogRemoteDataSource } from '../datasources/catalog_remote_datasource';
import type { FoodModel } from '../models/food_model';
import type { RestaurantModel } from '../models/restaurant_model';

/**
 * Backend-backed 99 Store.
 *
 * The backend models this as the `switch99` promo slug on the cross-restaurant
 * food feed rather than a price filter, so nothing here filters on price.
 * Cuisines come from the real category list and brands from the restaurant
 * list — there are no dedicated 99-Store endpoints.
 */
export class Store99RepositoryImpl implements Store99Repository {
  constructor(
    private readonly _remote: CatalogRemoteDataSource,
    private readonly _zoneId: () => string | null,
  ) {}

  private static readonly _promo = 'switch99';

  getCuisines(): Promise<ApiResponse<Store99Cuisine[]>> {
    return this._guard(async () => {
      const categories = await this._remote.getCategories({ zoneId: this._zoneId() });
      return [
        new Store99Cuisine({ id: 'all', label: 'All', imagesPath: '' }),
        ...categories.map((c) => new Store99Cuisine({ id: c.id, label: c.name, imagesPath: c.imageUrl })),
      ];
    });
  }

  getBrands(): Promise<ApiResponse<Store99Brand[]>> {
    return this._guard(async () => {
      const restaurants = await this._remote.getRestaurants({ zoneId: this._zoneId(), limit: 12 });
      return restaurants.filter((r) => r.isDeliverable).map((r) => new Store99Brand({ id: r.id, label: r.name, imageUrl: r.imageUrl }));
    });
  }

  getTrendingDishes(): Promise<ApiResponse<Store99Product[]>> {
    return this._guard(async () => {
      const foods = await this._remote.getPublicFoods({
        zoneId: this._zoneId(),
        promo: Store99RepositoryImpl._promo,
        limit: 100,
      });
      // The screen applies its own price cap (₹99, ₹149, …), so no fixed cap here.
      return foods.map((f) => this._toProduct(f));
    });
  }

  getExploreProducts({
    cuisineId = 'all',
    page = 1,
    limit = 10,
  }: { cuisineId?: string; page?: number; limit?: number } = {}): Promise<ApiResponse<Store99Product[]>> {
    return this._guard(async () => {
      const foods = await this._remote.getPublicFoods({
        zoneId: this._zoneId(),
        promo: Store99RepositoryImpl._promo,
        categorySlug: cuisineId === 'all' ? null : cuisineId,
        limit: 200,
      });

      // The screen applies its own price cap, so every promo food is eligible here.
      const eligibleFoods = foods;

      // Client-side pagination windowing
      const start = (page - 1) * limit;
      if (start >= eligibleFoods.length) return [] as Store99Product[];
      return eligibleFoods
        .slice(start, Math.min(Math.max(start + limit, 0), eligibleFoods.length))
        .map((f) => this._toProduct(f));
    });
  }

  getRestaurantForProduct(restaurantId: string): Promise<ApiResponse<RestaurantModel | null>> {
    return this._guard(() => this._remote.getRestaurantById(restaurantId));
  }

  private _toProduct(f: FoodModel): Store99Product {
    return new Store99Product({
      id: f.id,
      restaurantId: f.restaurantId,
      restaurantName: '',
      name: f.name,
      description: f.description,
      price: f.price,
      originalPrice: f.originalPrice,
      imageUrl: f.imageUrl,
      rating: f.rating,
      ratingCount: f.reviewCount,
      deliveryTime: f.deliveryTime,
      isVeg: f.isVeg,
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
