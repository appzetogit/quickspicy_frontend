import { FoodModel } from '../../data/models/food_model';
import type { RestaurantModel } from '../../data/models/restaurant_model';

export interface Store99ProductParams {
  id: string;
  restaurantId: string;
  restaurantName: string;
  name: string;
  description: string;
  price: number;
  originalPrice?: number | null;
  imageUrl: string;
  rating?: number;
  ratingCount?: number;
  deliveryTime?: string;
  isVeg?: boolean;
  cuisineId?: string;
  restaurant?: RestaurantModel | null;
}

/**
 * Domain entity representing a 99 Store product item.
 *
 * Contains business properties for discounted 99 Store deals, cuisine linkage,
 * and helper for cart model conversion without violating layer boundaries.
 */
export class Store99Product {
  readonly id: string;
  readonly restaurantId: string;
  readonly restaurantName: string;
  readonly name: string;
  readonly description: string;
  readonly price: number;
  readonly originalPrice: number | null;
  readonly imageUrl: string;
  readonly rating: number;
  readonly ratingCount: number;
  readonly deliveryTime: string;
  readonly isVeg: boolean;
  readonly cuisineId: string;
  readonly restaurant: RestaurantModel | null;

  constructor(p: Store99ProductParams) {
    this.id = p.id;
    this.restaurantId = p.restaurantId;
    this.restaurantName = p.restaurantName;
    this.name = p.name;
    this.description = p.description;
    this.price = p.price;
    this.originalPrice = p.originalPrice ?? null;
    this.imageUrl = p.imageUrl;
    this.rating = p.rating ?? 0.0;
    this.ratingCount = p.ratingCount ?? 0;
    this.deliveryTime = p.deliveryTime ?? '';
    this.isVeg = p.isVeg ?? false;
    this.cuisineId = p.cuisineId ?? 'all';
    this.restaurant = p.restaurant ?? null;
  }

  /** Converts this 99 Store product into a [FoodModel] for cart operations. */
  toFoodModel(): FoodModel {
    return new FoodModel({
      id: this.id,
      restaurantId: this.restaurantId,
      name: this.name,
      description: this.description,
      price: this.price,
      originalPrice: this.originalPrice,
      imageUrl: this.imageUrl,
      rating: this.rating,
      reviewCount: this.ratingCount,
      deliveryTime: this.deliveryTime,
      isVeg: this.isVeg,
      isPopular: true,
    });
  }

  copyWith(p: Partial<Store99ProductParams> = {}): Store99Product {
    return new Store99Product({
      id: p.id ?? this.id,
      restaurantId: p.restaurantId ?? this.restaurantId,
      restaurantName: p.restaurantName ?? this.restaurantName,
      name: p.name ?? this.name,
      description: p.description ?? this.description,
      price: p.price ?? this.price,
      originalPrice: p.originalPrice ?? this.originalPrice,
      imageUrl: p.imageUrl ?? this.imageUrl,
      rating: p.rating ?? this.rating,
      ratingCount: p.ratingCount ?? this.ratingCount,
      deliveryTime: p.deliveryTime ?? this.deliveryTime,
      isVeg: p.isVeg ?? this.isVeg,
      cuisineId: p.cuisineId ?? this.cuisineId,
      restaurant: p.restaurant ?? this.restaurant,
    });
  }
}
