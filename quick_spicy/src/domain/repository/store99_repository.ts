import type { ApiResponse } from '../../core/network/api_response';
import type { RestaurantModel } from '../../data/models/restaurant_model';
import type { Store99Brand } from '../model/store99_brand';
import type { Store99Cuisine } from '../model/store99_cuisine';
import type { Store99Product } from '../model/store99_product';

/** Repository interface for 99 Store operations following Clean Architecture. */
export abstract class Store99Repository {
  abstract getCuisines(): Promise<ApiResponse<Store99Cuisine[]>>;
  abstract getBrands(): Promise<ApiResponse<Store99Brand[]>>;
  abstract getTrendingDishes(): Promise<ApiResponse<Store99Product[]>>;
  /** Defaults: cuisineId = 'all', page = 1, limit = 10. */
  abstract getExploreProducts(opts?: {
    cuisineId?: string;
    page?: number;
    limit?: number;
  }): Promise<ApiResponse<Store99Product[]>>;
  abstract getRestaurantForProduct(restaurantId: string): Promise<ApiResponse<RestaurantModel | null>>;
}
