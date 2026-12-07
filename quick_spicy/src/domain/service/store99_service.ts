import { ApiResponse } from '../../core/network/api_response';
import type { RestaurantModel } from '../../data/models/restaurant_model';
import type { Store99Brand } from '../model/store99_brand';
import type { Store99Cuisine } from '../model/store99_cuisine';
import type { Store99Product } from '../model/store99_product';
import type { Store99Repository } from '../repository/store99_repository';

/** Business domain service for 99 Store rules, filtering, and data orchestration. */
export class Store99Service {
  private readonly _repository: Store99Repository;

  constructor(repository: Store99Repository) {
    this._repository = repository;
  }

  getCuisines(): Promise<ApiResponse<Store99Cuisine[]>> {
    return this._repository.getCuisines();
  }

  getBrands(): Promise<ApiResponse<Store99Brand[]>> {
    return this._repository.getBrands();
  }

  async getTrendingDishes(): Promise<ApiResponse<Store99Product[]>> {
    const response = await this._repository.getTrendingDishes();
    if (response.isSuccess && response.data != null) {
      const eligible = response.data.filter((p) => p.price <= 99.0);
      return ApiResponse.success(eligible);
    }
    return response;
  }

  async fetchProductsPage({
    cuisineId = 'all',
    page = 1,
    limit = 10,
  }: { cuisineId?: string; page?: number; limit?: number } = {}): Promise<ApiResponse<Store99Product[]>> {
    const response = await this._repository.getExploreProducts({ cuisineId, page, limit });

    if (response.isSuccess && response.data != null) {
      // Enforce business rule: keep only products with selling price <= 99
      const products = response.data.filter((p) => p.price <= 99.0);
      return ApiResponse.success(products);
    }

    return response;
  }

  async findRestaurant(restaurantId: string): Promise<RestaurantModel | null> {
    const response = await this._repository.getRestaurantForProduct(restaurantId);
    return response.data;
  }
}
