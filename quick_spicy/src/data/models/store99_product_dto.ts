import { Store99Product } from '../../domain/model/store99_product';
import { asBool, asString, tryParseDouble, type Json } from './json_utils';

/**
 * Parses a number that the API may send as a string.
 *
 * Prisma serializes `Decimal` columns as strings, so a bare `as num?` cast
 * throws (or silently nulls) on values like "4.5" and takes the whole parse
 * down with it.
 */
function _numOrNull(v: unknown): number | null {
  if (typeof v === 'number') return v;
  if (typeof v === 'string') return tryParseDouble(v.trim());
  return null;
}

/** Data Transfer Object for 99 Store product items. */
export class Store99ProductDto {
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

  constructor(p: {
    id: string;
    restaurantId: string;
    restaurantName: string;
    name: string;
    description: string;
    price: number;
    originalPrice?: number | null;
    imageUrl: string;
    rating: number;
    ratingCount: number;
    deliveryTime: string;
    isVeg: boolean;
    cuisineId: string;
  }) {
    this.id = p.id;
    this.restaurantId = p.restaurantId;
    this.restaurantName = p.restaurantName;
    this.name = p.name;
    this.description = p.description;
    this.price = p.price;
    this.originalPrice = p.originalPrice ?? null;
    this.imageUrl = p.imageUrl;
    this.rating = p.rating;
    this.ratingCount = p.ratingCount;
    this.deliveryTime = p.deliveryTime;
    this.isVeg = p.isVeg;
    this.cuisineId = p.cuisineId;
  }

  static fromJson(json: Json): Store99ProductDto {
    return new Store99ProductDto({
      id: json['id'] as string,
      restaurantId: json['restaurantId'] as string,
      restaurantName: json['restaurantName'] as string,
      name: json['name'] as string,
      description: asString(json['description']) ?? '',
      price: _numOrNull(json['price']) ?? 0.0,
      originalPrice: _numOrNull(json['originalPrice']),
      imageUrl: json['imageUrl'] as string,
      rating: _numOrNull(json['rating']) ?? 0.0,
      ratingCount: typeof json['ratingCount'] === 'number' ? json['ratingCount'] : 0,
      deliveryTime: asString(json['deliveryTime']) ?? '',
      isVeg: asBool(json['isVeg']) ?? false,
      cuisineId: asString(json['cuisineId']) ?? 'all',
    });
  }

  toJson(): Json {
    return {
      id: this.id,
      restaurantId: this.restaurantId,
      restaurantName: this.restaurantName,
      name: this.name,
      description: this.description,
      price: this.price,
      originalPrice: this.originalPrice,
      imageUrl: this.imageUrl,
      rating: this.rating,
      ratingCount: this.ratingCount,
      deliveryTime: this.deliveryTime,
      isVeg: this.isVeg,
      cuisineId: this.cuisineId,
    };
  }

  toDomain(): Store99Product {
    return new Store99Product({
      id: this.id,
      restaurantId: this.restaurantId,
      restaurantName: this.restaurantName,
      name: this.name,
      description: this.description,
      price: this.price,
      originalPrice: this.originalPrice,
      imageUrl: this.imageUrl,
      rating: this.rating,
      ratingCount: this.ratingCount,
      deliveryTime: this.deliveryTime,
      isVeg: this.isVeg,
      cuisineId: this.cuisineId,
    });
  }
}
