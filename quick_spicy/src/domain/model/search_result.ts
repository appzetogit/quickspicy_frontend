export enum SearchResultType {
  restaurant = 'restaurant',
  food = 'food',
  category = 'category',
  brand = 'brand',
  store99 = 'store99',
}

/** Unified domain entity representing a search result item across Home & 99 Store. */
export class SearchResult {
  readonly id: string;
  readonly title: string;
  readonly subtitle: string;
  readonly imageUrl: string;
  readonly type: SearchResultType;
  readonly price: number | null;
  readonly originalPrice: number | null;
  readonly rating: number | null;
  readonly reviewCount: number | null;
  readonly isVeg: boolean | null;
  readonly restaurantId: string | null;
  readonly deliveryTime: string | null;
  readonly rawItem: any;

  constructor(p: {
    id: string;
    title: string;
    subtitle: string;
    imageUrl: string;
    type: SearchResultType;
    price?: number | null;
    originalPrice?: number | null;
    rating?: number | null;
    reviewCount?: number | null;
    isVeg?: boolean | null;
    restaurantId?: string | null;
    deliveryTime?: string | null;
    rawItem?: any;
  }) {
    this.id = p.id;
    this.title = p.title;
    this.subtitle = p.subtitle;
    this.imageUrl = p.imageUrl;
    this.type = p.type;
    this.price = p.price ?? null;
    this.originalPrice = p.originalPrice ?? null;
    this.rating = p.rating ?? null;
    this.reviewCount = p.reviewCount ?? null;
    this.isVeg = p.isVeg ?? null;
    this.restaurantId = p.restaurantId ?? null;
    this.deliveryTime = p.deliveryTime ?? null;
    this.rawItem = p.rawItem ?? null;
  }

  get typeLabel(): string {
    switch (this.type) {
      case SearchResultType.restaurant:
        return 'Restaurant';
      case SearchResultType.food:
        return 'Dish';
      case SearchResultType.category:
        return 'Category';
      case SearchResultType.brand:
        return 'Brand';
      case SearchResultType.store99:
        return '₹99 Meal';
    }
  }
}
