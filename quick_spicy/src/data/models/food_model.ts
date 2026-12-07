import { ApiConfig } from '../../core/config/api_config';
import { FoodVariant } from './food_variant';
import { asBool, asList, asString, dartRound, str, tryParseDouble, type Json } from './json_utils';

/**
 * Tolerant numeric parse — this API serialises some Decimal columns as JSON
 * strings (`"price": "259"`), and a bare `as num?` cast throws on those,
 * which would blank the whole menu rather than one field.
 */
function _numOrNull(v: unknown): number | null {
  if (v == null) return null;
  if (typeof v === 'number') return v;
  if (typeof v === 'string') return tryParseDouble(v.trim());
  return null;
}

function _intOrNull(v: unknown): number | null {
  const n = _numOrNull(v);
  return n == null ? null : Math.trunc(n);
}

export interface FoodModelParams {
  id: string;
  restaurantId: string;
  categoryName?: string;
  categoryImage?: string;
  name: string;
  description: string;
  price: number;
  originalPrice?: number | null;
  imageUrl: string;
  imageGallery?: string[];
  rating?: number;
  totalRatings?: number;
  reviewCount?: number;
  calories?: number;
  deliveryTime?: string;
  isVeg?: boolean;
  isEgg?: boolean;
  isSpicy?: boolean;
  isPopular?: boolean;
  variants?: FoodVariant[];
  videoUrl?: string;
}

export class FoodModel {
  readonly id: string;
  readonly restaurantId: string;
  /** Section this dish is filed under, used for the menu category rail. */
  readonly categoryName: string;
  /**
   * That section's icon, restaurant-owned categories included — the only
   * place a restaurant's own category images are exposed publicly.
   */
  readonly categoryImage: string;
  readonly name: string;
  readonly description: string;
  readonly price: number;
  readonly originalPrice: number | null;
  readonly imageUrl: string;
  readonly imageGallery: string[];
  readonly rating: number;

  /** How many customers rated this dish; 0 hides the rating. */
  readonly totalRatings: number;
  readonly reviewCount: number;
  readonly calories: number;
  readonly deliveryTime: string;
  readonly isVeg: boolean;
  /** The kitchen marked it Egg (foodType 'Egg'); not veg, not meat. */
  readonly isEgg: boolean;
  readonly isSpicy: boolean;
  readonly isPopular: boolean;

  /** Size/portion choices. Empty when the item has a single price. */
  readonly variants: FoodVariant[];

  /**
   * One short clip of the dish (MP4/WebM), absolute URL, or '' for none.
   * Kept out of [imageGallery] because other screens draw that list as images.
   */
  readonly videoUrl: string;

  constructor(p: FoodModelParams) {
    this.id = p.id;
    this.restaurantId = p.restaurantId;
    this.categoryName = p.categoryName ?? '';
    this.categoryImage = p.categoryImage ?? '';
    this.name = p.name;
    this.description = p.description;
    this.price = p.price;
    this.originalPrice = p.originalPrice ?? null;
    this.imageUrl = p.imageUrl;
    this.imageGallery = p.imageGallery ?? [];
    this.rating = p.rating ?? 0.0;
    this.totalRatings = p.totalRatings ?? 0;
    this.reviewCount = p.reviewCount ?? 0;
    this.calories = p.calories ?? 0;
    this.deliveryTime = p.deliveryTime ?? '';
    this.isVeg = p.isVeg ?? false;
    this.isEgg = p.isEgg ?? false;
    this.isSpicy = p.isSpicy ?? false;
    this.isPopular = p.isPopular ?? false;
    this.variants = p.variants ?? [];
    this.videoUrl = p.videoUrl ?? '';
  }

  /** The dish detail gallery: every image, then the video when there is one. */
  get media(): string[] {
    return [...this.imageGallery, ...(this.videoUrl.length > 0 ? [this.videoUrl] : [])];
  }

  /**
   * "X% OFF" badge value, or null when there's no genuine [originalPrice] to
   * compare against. Single source of truth so every badge agrees.
   */
  get discountPercent(): number | null {
    const original = this.originalPrice;
    if (original == null || original <= 0) return null;
    return dartRound(Math.min(99, Math.max(0, (1 - this.price / original) * 100)));
  }

  /**
   * Every image for the dish, primary first, as absolute URLs.
   *
   * Deduplicated because the backend keeps `image` as `images[0]`, so a naive
   * merge of the two would repeat the primary and render a duplicate slide.
   */
  private static _galleryFrom(json: Json): string[] {
    const raw: Array<string | null> = [
      asString(json['image']),
      ...(asList(json['images']) ?? []).map((e) => (e == null ? null : str(e))),
    ];

    const seen = new Set<string>();
    const gallery: string[] = [];
    for (const entry of raw) {
      if (entry == null || entry.trim().length === 0) continue;
      const url = ApiConfig.resolveMedia(entry);
      if (url.length === 0 || seen.has(url)) continue;
      seen.add(url);
      gallery.push(url);
    }
    return gallery;
  }

  /**
   * A compare-at price, or null when there is no genuine discount to show.
   *
   * The backend stores `otherPrice: 0` for dishes that were never given one,
   * and 0 is not null — so it slipped through every `originalPrice != null`
   * guard in the UI. The percent-off badges divide by it, and 1 - price/0 is
   * Infinity. Anything not strictly above the selling price is discarded here
   * rather than at each call site, so the strikethrough and the badge can
   * never disagree, and no future screen has to remember the rule.
   */
  private static _compareAtPrice(raw: unknown, price: number): number | null {
    const value = _numOrNull(raw);
    if (value == null || !isFinite(value)) return null;
    return value > price ? value : null;
  }

  /**
   * Whether a backend item may be shown at all. Out-of-stock dishes
   * (`isAvailable: false`) are hidden everywhere in the app rather than shown
   * and refused at checkout.
   */
  static isListed(json: Json): boolean {
    return json['isAvailable'] !== false;
  }

  /**
   * Maps a backend food/menu item. Used by the cross-restaurant feed
   * (`/public/foods`) and by each menu section's `items[]` — same shape.
   */
  static fromApi(json: Json, { restaurantId, categoryImage }: { restaurantId?: string | null; categoryImage?: string | null } = {}): FoodModel {
    const price = _numOrNull(json['price']) ?? 0.0;
    return new FoodModel({
      id: str(json['_id'] ?? json['id'] ?? ''),
      restaurantId: str(json['restaurantId'] ?? restaurantId ?? ''),
      categoryName: str(json['categoryName'] ?? json['category'] ?? ''),
      categoryImage: ApiConfig.resolveMedia(categoryImage ?? asString(json['categoryImage'])),
      name: str(json['name'] ?? ''),
      description: str(json['description'] ?? ''),
      price: price,
      originalPrice: FoodModel._compareAtPrice(json['otherPrice'], price),
      imageUrl: ApiConfig.resolveMedia(asString(json['image'])),
      // The API sends `images` (primary first) for dishes with a gallery, and
      // only `image` for everything saved before galleries existed. Falling back
      // to the single image means the detail screen can always just read
      // imageGallery instead of special-casing the old shape.
      imageGallery: FoodModel._galleryFrom(json),
      rating: _numOrNull(json['rating']) ?? 0.0,
      totalRatings: _intOrNull(json['totalRatings']) ?? 0,
      reviewCount: _intOrNull(json['totalRatings']) ?? 0,
      calories: _intOrNull(json['calories']) ?? 0,
      deliveryTime: str(json['preparationTime'] ?? json['prepTime'] ?? json['deliveryTime'] ?? ''),
      isVeg: (json['foodType'] != null ? str(json['foodType']).toLowerCase() : '') === 'veg',
      isEgg: (json['foodType'] != null ? str(json['foodType']).toLowerCase() : '') === 'egg',
      isPopular: asBool(json['isRecommended']) ?? false,
      variants: FoodVariant.listFrom(json),
      videoUrl: ApiConfig.resolveMedia(json['videoUrl'] != null ? str(json['videoUrl']) : null),
    });
  }

  static fromJson(json: Json): FoodModel {
    return new FoodModel({
      id: json['id'] as string,
      restaurantId: json['restaurantId'] as string,
      categoryName: asString(json['categoryName']) ?? '',
      categoryImage: asString(json['categoryImage']) ?? '',
      name: json['name'] as string,
      description: json['description'] as string,
      price: _numOrNull(json['price']) ?? 0.0,
      // Same rule as fromApi: a cached model must not resurrect a zero or
      // below-price compare-at value that the network path would have dropped.
      originalPrice: FoodModel._compareAtPrice(json['originalPrice'], _numOrNull(json['price']) ?? 0.0),
      imageUrl: json['imageUrl'] as string,
      imageGallery: (asList(json['imageGallery']) ?? []).map((e) => e as string),
      rating: _numOrNull(json['rating']) ?? 0.0,
      totalRatings: _intOrNull(json['totalRatings']) ?? 0,
      reviewCount: typeof json['reviewCount'] === 'number' ? json['reviewCount'] : 0,
      calories: typeof json['calories'] === 'number' ? json['calories'] : 0,
      deliveryTime: asString(json['deliveryTime']) ?? '',
      isVeg: asBool(json['isVeg']) ?? false,
      isEgg: asBool(json['isEgg']) ?? false,
      isSpicy: asBool(json['isSpicy']) ?? false,
      isPopular: asBool(json['isPopular']) ?? false,
      variants: FoodVariant.listFrom(json),
      videoUrl: asString(json['videoUrl']) ?? '',
    });
  }

  toJson(): Json {
    return {
      id: this.id,
      restaurantId: this.restaurantId,
      categoryName: this.categoryName,
      categoryImage: this.categoryImage,
      name: this.name,
      description: this.description,
      price: this.price,
      originalPrice: this.originalPrice,
      imageUrl: this.imageUrl,
      imageGallery: this.imageGallery,
      rating: this.rating,
      totalRatings: this.totalRatings,
      reviewCount: this.reviewCount,
      calories: this.calories,
      deliveryTime: this.deliveryTime,
      isVeg: this.isVeg,
      isEgg: this.isEgg,
      isSpicy: this.isSpicy,
      isPopular: this.isPopular,
      variants: this.variants.map((v) => v.toJson()),
      videoUrl: this.videoUrl,
    };
  }
}
