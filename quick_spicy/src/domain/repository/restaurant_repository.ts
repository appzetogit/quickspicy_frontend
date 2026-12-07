import type { ApiResponse } from '../../core/network/api_response';
import type { RestaurantModel } from '../../data/models/restaurant_model';
import type { CategoryModel } from '../../data/models/category_model';
import type { FoodModel } from '../../data/models/food_model';

export abstract class RestaurantRepository {
  /**
   * [onCache], where supported, fires synchronously with a cached copy (if
   * any) before the network call resolves — lets a caller paint instantly
   * and then replace with the live result.
   */
  abstract getCategories(opts?: {
    onCache?: ((v: CategoryModel[]) => void) | null;
  }): Promise<ApiResponse<CategoryModel[]>>;
  abstract getFeaturedRestaurants(): Promise<ApiResponse<RestaurantModel[]>>;
  abstract getPopularRestaurants(opts?: {
    onCache?: ((v: RestaurantModel[]) => void) | null;
  }): Promise<ApiResponse<RestaurantModel[]>>;
  abstract getRestaurantMenu(restaurantId: string): Promise<ApiResponse<FoodModel[]>>;
  abstract getPopularFoods(opts?: { onCache?: ((v: FoodModel[]) => void) | null }): Promise<ApiResponse<FoodModel[]>>;
  abstract getBestOffers(opts?: { onCache?: ((v: FoodModel[]) => void) | null }): Promise<ApiResponse<FoodModel[]>>;
}
