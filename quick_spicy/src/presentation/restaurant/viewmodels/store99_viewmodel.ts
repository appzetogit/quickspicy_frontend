import { Notifier, NotifierProvider } from '../../../core/state/riverpod';
import type { RestaurantModel } from '../../../data/models/restaurant_model';
import { store99ServiceProvider } from '../../../di/store99_providers';
import type { Store99Service } from '../../../domain/service/store99_service';
import { Store99State } from './store99_state';

const _pageSize = 6;

export class Store99ViewModel extends Notifier<Store99State> {
  private _service!: Store99Service;

  build(): Store99State {
    this._service = this.ref.watch(store99ServiceProvider);
    // Initialize data asynchronously
    void Promise.resolve().then(() => this.loadInitialData());
    return new Store99State({ isLoading: true });
  }

  async loadInitialData(): Promise<void> {
    this.state = this.state.copyWith({ isLoading: true, errorMessage: null });

    try {
      const cuisinesResp = await this._service.getCuisines();
      const brandsResp = await this._service.getBrands();
      const trendingResp = await this._service.getTrendingDishes();
      const exploreResp = await this._service.fetchProductsPage({
        cuisineId: this.state.selectedCuisineId,
        page: 1,
        limit: _pageSize,
      });

      const cuisines = cuisinesResp.data ?? [];
      const brands = brandsResp.data ?? [];
      const trending = trendingResp.data ?? [];
      const explore = exploreResp.data ?? [];

      this.state = this.state.copyWith({
        cuisines,
        brands,
        trendingDishes: trending,
        exploreDishes: explore,
        page: 1,
        hasMore: explore.length >= _pageSize,
        isLoading: false,
      });
    } catch {
      this.state = this.state.copyWith({
        isLoading: false,
        errorMessage: 'Failed to load 99 Store products. Please try again.',
      });
    }
  }

  async selectCuisine(cuisineId: string): Promise<void> {
    if (this.state.selectedCuisineId === cuisineId) return;

    this.state = this.state.copyWith({
      selectedCuisineId: cuisineId,
      isLoading: true,
      page: 1,
      hasMore: true,
    });

    try {
      const exploreResp = await this._service.fetchProductsPage({
        cuisineId,
        page: 1,
        limit: _pageSize,
      });

      const explore = exploreResp.data ?? [];

      this.state = this.state.copyWith({
        exploreDishes: explore,
        page: 1,
        hasMore: explore.length >= _pageSize,
        isLoading: false,
      });
    } catch {
      this.state = this.state.copyWith({
        isLoading: false,
        errorMessage: 'Failed to filter by cuisine.',
      });
    }
  }

  async loadMoreProducts(): Promise<void> {
    if (this.state.isLoadingMore || !this.state.hasMore || this.state.isLoading) return;

    const nextPage = this.state.page + 1;
    this.state = this.state.copyWith({ isLoadingMore: true });

    try {
      const response = await this._service.fetchProductsPage({
        cuisineId: this.state.selectedCuisineId,
        page: nextPage,
        limit: _pageSize,
      });

      const newProducts = response.data ?? [];

      if (newProducts.length === 0) {
        this.state = this.state.copyWith({
          isLoadingMore: false,
          hasMore: false,
        });
      } else {
        this.state = this.state.copyWith({
          exploreDishes: [...this.state.exploreDishes, ...newProducts],
          page: nextPage,
          hasMore: newProducts.length >= _pageSize,
          isLoadingMore: false,
        });
      }
    } catch {
      this.state = this.state.copyWith({ isLoadingMore: false });
    }
  }

  async getRestaurantForProduct(restaurantId: string): Promise<RestaurantModel | null> {
    return await this._service.findRestaurant(restaurantId);
  }
}

export const store99ViewModelProvider = NotifierProvider<Store99ViewModel, Store99State>(() => new Store99ViewModel());
