import type { Store99Brand } from '../../../domain/model/store99_brand';
import type { Store99Cuisine } from '../../../domain/model/store99_cuisine';
import type { Store99Product } from '../../../domain/model/store99_product';

type Store99StateParams = {
  cuisines?: Store99Cuisine[];
  brands?: Store99Brand[];
  trendingDishes?: Store99Product[];
  exploreDishes?: Store99Product[];
  selectedCuisineId?: string;
  isLoading?: boolean;
  isLoadingMore?: boolean;
  hasMore?: boolean;
  page?: number;
  errorMessage?: string | null;
};

/** Immutable presentation state for the 99 Store screen. */
export class Store99State {
  readonly cuisines: Store99Cuisine[];
  readonly brands: Store99Brand[];
  readonly trendingDishes: Store99Product[];
  readonly exploreDishes: Store99Product[];
  readonly selectedCuisineId: string;
  readonly isLoading: boolean;
  readonly isLoadingMore: boolean;
  readonly hasMore: boolean;
  readonly page: number;
  readonly errorMessage: string | null;

  constructor(p: Store99StateParams = {}) {
    this.cuisines = p.cuisines ?? [];
    this.brands = p.brands ?? [];
    this.trendingDishes = p.trendingDishes ?? [];
    this.exploreDishes = p.exploreDishes ?? [];
    this.selectedCuisineId = p.selectedCuisineId ?? 'all';
    this.isLoading = p.isLoading ?? false;
    this.isLoadingMore = p.isLoadingMore ?? false;
    this.hasMore = p.hasMore ?? true;
    this.page = p.page ?? 1;
    this.errorMessage = p.errorMessage ?? null;
  }

  /** Same as the Dart copyWith: `errorMessage` resets to null unless passed. */
  copyWith(p: Store99StateParams): Store99State {
    return new Store99State({
      cuisines: p.cuisines ?? this.cuisines,
      brands: p.brands ?? this.brands,
      trendingDishes: p.trendingDishes ?? this.trendingDishes,
      exploreDishes: p.exploreDishes ?? this.exploreDishes,
      selectedCuisineId: p.selectedCuisineId ?? this.selectedCuisineId,
      isLoading: p.isLoading ?? this.isLoading,
      isLoadingMore: p.isLoadingMore ?? this.isLoadingMore,
      hasMore: p.hasMore ?? this.hasMore,
      page: p.page ?? this.page,
      errorMessage: p.errorMessage ?? null,
    });
  }
}
