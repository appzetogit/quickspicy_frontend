import { nextOpeningLabel } from './next_opening';
import { ApiConfig } from '../../core/config/api_config';
import { asBool, asList, asString, isMap, str, tryParseDouble, type Json } from './json_utils';

/**
 * Tolerant numeric parse.
 *
 * The API serialises some Decimal-backed columns as JSON strings — the
 * restaurant listing sends `"featuredPrice": "260"` — and a bare `as num?`
 * cast throws a TypeError on those. Because one bad field aborts the whole
 * `fromApi`, that single string was enough to blank the entire restaurant
 * list on Home. Accept both shapes instead.
 */
function _numOrNull(v: unknown): number | null {
  if (v == null) return null;
  if (typeof v === 'number') return v;
  if (typeof v === 'string') return tryParseDouble(v.trim());
  return null;
}

/**
 * Labels for the two tags that predate the admin tag list, for a server that
 * does not yet send highlightBadgeInfo.
 */
const _kHighlightBadgeLabels: Record<string, string> = { bestseller: 'Bestseller', popular: 'Popular' };

function _highlightBadge(v: unknown): string | null {
  const badge = v != null ? str(v).trim().toLowerCase() : '';
  return badge.length === 0 ? null : badge;
}

/**
 * The tag's display name. Tags are managed in the admin panel, so the server
 * sends the label with the key; without one, an unknown key shows no pill
 * rather than an empty one.
 */
function _highlightBadgeLabel(json: Json): string | null {
  const info = json['highlightBadgeInfo'];
  if (isMap(info) && str(info['label'] ?? '').trim().length > 0) {
    return str(info['label']).trim();
  }
  const saved = str(json['highlightBadgeLabel'] ?? '').trim();
  if (saved.length > 0) return saved;
  const key = _highlightBadge(json['highlightBadge']);
  return key == null ? null : (_kHighlightBadgeLabels[key] ?? null);
}

export interface RestaurantModelParams {
  id: string;
  name: string;
  imageUrl: string;
  coverImages?: string[];
  menuImages?: string[];
  rating: number;
  reviewCount?: number;
  deliveryTime: string;
  deliveryFee: number;
  tags: string[];
  isFeatured?: boolean;
  distanceKm?: number | null;
  priceForOne?: number;
  featuredDishName?: string | null;
  isNearAndFast?: boolean;
  offerBadges?: string[];
  restaurantTags?: string[];
  isOpen?: boolean;
  opensLabel?: string;
  closingTime?: string;
  isPureVeg?: boolean;
  isFreeDelivery?: boolean;
  area?: string;
  highlightBadge?: string | null;
  highlightBadgeLabel?: string | null;
  freeDeliveryAbove?: number | null;
  logoUrl?: string;
  isDeliverable?: boolean;
  notDeliverableReason?: string | null;
  previewDishes?: PreviewDish[];
  mustTryDishes?: string[];
}

/** A dish photo for the home card's slides; the server sends a few per restaurant. */
export interface PreviewDish {
  name: string;
  imageUrl: string;
}

export class RestaurantModel {
  readonly id: string;
  readonly name: string;
  readonly imageUrl: string;
  readonly coverImages: string[];
  readonly menuImages: string[];
  readonly previewDishes: PreviewDish[];
  /**
   * The dishes the restaurant (or admin) picked for the card's Must Try strip.
   * Empty when none were picked: the card then names its slides' dishes.
   */
  readonly mustTryDishes: string[];
  readonly rating: number;
  readonly reviewCount: number;
  readonly deliveryTime: string;
  readonly deliveryFee: number;
  readonly tags: string[];
  readonly isFeatured: boolean;

  /**
   * Distance to the customer, or null when the backend did not compute one.
   *
   * Nullable on purpose: a customer standing at the restaurant gets a real
   * 0.0 km, and a non-null default of 0.0 made that indistinguishable from
   * "no distance" — so the UI's `> 0` checks hid a correct value.
   */
  readonly distanceKm: number | null;
  readonly priceForOne: number;
  readonly featuredDishName: string | null;
  readonly isNearAndFast: boolean;
  readonly offerBadges: string[];
  readonly restaurantTags: string[];
  readonly isOpen: boolean;

  /**
   * For a closed restaurant, when it next opens ("Opening today at 4 PM");
   * empty when open or unknown. See [nextOpeningLabel].
   */
  readonly opensLabel: string;
  readonly closingTime: string;
  readonly isPureVeg: boolean;
  readonly isFreeDelivery: boolean;
  readonly area: string;

  /**
   * Admin-set merchandising pill: 'bestseller', 'popular', or null for none.
   * Was derived from the card's index in the list, so the same restaurant
   * changed badge whenever the feed re-sorted.
   */
  readonly highlightBadge: string | null;

  /** What the tag pill says, e.g. "Bestseller" or a tag the admin added. */
  readonly highlightBadgeLabel: string | null;

  /**
   * Subtotal at or above which this restaurant delivers free, or null when it
   * has no such offer. The backend's pricing honours the same number.
   */
  readonly freeDeliveryAbove: number | null;

  /**
   * The restaurant's own logo (`profileImage`). Separate from [imageUrl],
   * which falls back to a cover photo — the round brand badge wants the logo
   * or nothing, not a photo of the storefront squeezed into 38px.
   */
  readonly logoUrl: string;

  /**
   * False when the restaurant is in the customer's zone but cannot deliver to
   * their address (too far). Listed greyed out, after the ones that can.
   * True when the server did not say (older servers): never hide by guess.
   */
  readonly isDeliverable: boolean;

  /** The server's reason, e.g. "You're 7.2 km away; X delivers within 5 km." */
  readonly notDeliverableReason: string | null;

  constructor(p: RestaurantModelParams) {
    this.id = p.id;
    this.name = p.name;
    this.imageUrl = p.imageUrl;
    this.coverImages = p.coverImages ?? [];
    this.menuImages = p.menuImages ?? [];
    this.rating = p.rating;
    this.reviewCount = p.reviewCount ?? 0;
    this.deliveryTime = p.deliveryTime;
    this.deliveryFee = p.deliveryFee;
    this.tags = p.tags;
    this.isFeatured = p.isFeatured ?? false;
    this.distanceKm = p.distanceKm ?? null;
    this.priceForOne = p.priceForOne ?? 0.0;
    this.featuredDishName = p.featuredDishName ?? null;
    this.previewDishes = p.previewDishes ?? [];
    this.mustTryDishes = p.mustTryDishes ?? [];
    this.isNearAndFast = p.isNearAndFast ?? false;
    this.offerBadges = p.offerBadges ?? [];
    this.restaurantTags = p.restaurantTags ?? [];
    this.isOpen = p.isOpen ?? true;
    this.opensLabel = p.opensLabel ?? '';
    this.closingTime = p.closingTime ?? '';
    this.isPureVeg = p.isPureVeg ?? false;
    this.isFreeDelivery = p.isFreeDelivery ?? false;
    this.area = p.area ?? '';
    this.highlightBadge = p.highlightBadge ?? null;
    this.highlightBadgeLabel = p.highlightBadgeLabel ?? null;
    this.freeDeliveryAbove = p.freeDeliveryAbove ?? null;
    this.logoUrl = p.logoUrl ?? '';
    this.isDeliverable = p.isDeliverable ?? true;
    this.notDeliverableReason = p.notDeliverableReason ?? null;
  }

  /** Extracts locality / area name from backend restaurant JSON. */
  private static _extractLocationFromApi(json: Json): string {
    // 1. Direct String fields for area / locality / locationName
    const directKeys = [
      'area',
      'locality',
      'subLocality',
      'locationName',
      'areaName',
      'outletArea',
      'branchName',
      'neighborhood',
      'vicinity',
    ];

    for (const key of directKeys) {
      const val = json[key];
      if (typeof val === 'string' && val.trim().length > 0) {
        return val.trim();
      }
    }

    // 2. Check if 'location' or 'address' is a Map object
    const mapsToCheck: Json[] = [];
    if (isMap(json['location'])) mapsToCheck.push(json['location']);
    if (isMap(json['address'])) mapsToCheck.push(json['address']);

    for (const locMap of mapsToCheck) {
      const mapKeys = ['area', 'locality', 'subLocality', 'locationName', 'areaName', 'name', 'addressLine1', 'street', 'city'];
      for (const key of mapKeys) {
        const val = locMap[key];
        if (typeof val === 'string' && val.trim().length > 0) {
          return val.trim();
        }
      }
    }

    // 3. Fallback to raw address or location string (e.g. "Shop 12, Main Road, Vijay Nagar, Indore")
    let rawAddress: string | null = null;
    const nonBlank = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
    if (nonBlank(json['address'])) {
      rawAddress = json['address'].trim();
    } else if (nonBlank(json['location'])) {
      rawAddress = json['location'].trim();
    } else if (nonBlank(json['addressLine1'])) {
      rawAddress = json['addressLine1'].trim();
    } else if (nonBlank(json['city'])) {
      rawAddress = json['city'].trim();
    }

    if (rawAddress != null && rawAddress.length > 0) {
      const parts = rawAddress
        .split(',')
        .map((e) => e.trim())
        .filter((e) => e.length > 0);

      if (parts.length > 0) {
        if (parts.length === 1) {
          return parts[0];
        } else if (parts.length === 2) {
          return parts[0];
        } else {
          // If e.g. "Shop 101, Main Road, Vijay Nagar, Indore", pick second to last part ("Vijay Nagar")
          return parts[parts.length - 2];
        }
      }
    }

    return '';
  }

  /** Maps a backend restaurant document. */
  /** Customers rated it: `rating` is AVG and `reviewCount` COUNT of order ratings (backend `totalRatings`). */
  get hasRating(): boolean {
    return this.rating > 0;
  }

  /** "(12)", "(1.2K+)"; empty when the API sent no count. */
  get ratingCountLabel(): string {
    const n = this.reviewCount;
    if (n <= 0) return '';
    if (n < 1000) return `(${n})`;
    return `(${(Math.floor(n / 100) / 10).toString().replace(/\.0$/, '')}K+)`;
  }

  static fromApi(json: Json): RestaurantModel {
    const image = json['profileImage'];
    const imageUrlRaw = isMap(image) ? asString(image['url']) : asString(image);

    const urlsOf = (v: unknown): string[] =>
      asList(v)
        ?.map((e) => (isMap(e) ? asString(e['url']) : asString(e)))
        .filter((s): s is string => s != null)
        .filter((s) => s.length > 0) ?? [];

    const coversRaw = urlsOf(json['coverImages']);
    const resolvedCovers = coversRaw.map((c) => ApiConfig.resolveMedia(c));

    const menusRaw = urlsOf(json['menuImages']);
    const resolvedMenuImages = menusRaw.map((c) => ApiConfig.resolveMedia(c));

    const primaryImageUrl = ApiConfig.resolveMedia(
      imageUrlRaw != null && imageUrlRaw.length > 0 ? imageUrlRaw : resolvedCovers.length > 0 ? resolvedCovers[0] : null,
    );

    const offers: string[] = [];
    const offer = json['offer'];
    if (typeof offer === 'string' && offer.length > 0) offers.push(offer);
    for (const o of asList(json['offers']) ?? []) {
      if (isMap(o) && typeof o['title'] === 'string') {
        offers.push(o['title']);
      } else if (typeof o === 'string' && o.length > 0) {
        offers.push(o);
      }
    }
    if (typeof json['discountText'] === 'string' && json['discountText'].length > 0) {
      offers.push(json['discountText']);
    }

    const isPureVeg =
      json['pureVegRestaurant'] === true ||
      json['isVeg'] === true ||
      json['isPureVeg'] === true ||
      json['pureVeg'] === true ||
      json['veg'] === true ||
      json['isVegOnly'] === true ||
      // Exact match: a "Non-Veg" category also contains "veg".
      ['veg', 'pure veg'].includes(str(json['category'] ?? '').trim().toLowerCase()) ||
      (json['foodType'] != null && str(json['foodType']).toLowerCase() === 'veg');
    const isFreeDeliv =
      json['isFreeDelivery'] === true || json['freeDelivery'] === true || _numOrNull(json['deliveryFee']) === 0.0;
    const areaName = RestaurantModel._extractLocationFromApi(json);

    const restId = str(json['_id'] ?? json['id'] ?? json['restaurantId'] ?? '');
    const restName = str(json['restaurantName'] ?? json['name'] ?? '');

    if (__DEV__) {
      console.log(`[RESTAURANT_LOCATION] ID: ${restId} | Name: ${restName} | Extracted Location: "${areaName}"`);
    }

    // `isOpenNow` is the server's own verdict: the restaurant's Online toggle
    // AND its opening hours. Preferred over the toggle alone, which reads
    // "open" for a restaurant that forgot to switch off after closing time.
    const isOpen = asBool(json['isOpenNow']) ?? asBool(json['isAcceptingOrders']) ?? asBool(json['isOpen']) ?? true;
    const closes = str(json['closingTime'] ?? json['closesIn'] ?? json['operatingHours'] ?? json['openingTime'] ?? '');
    const featuredDish = asString(json['featuredDish']);
    const featuredDishName = featuredDish != null && featuredDish.length > 0 ? featuredDish : null;

    const priceForOne =
      _numOrNull(json['featuredPrice']) ??
      _numOrNull(json['priceForOne']) ??
      _numOrNull(json['startingPrice']) ??
      _numOrNull(json['minOrder']) ??
      0.0;

    // The API sends `estimatedDeliveryTime` as a bare number ("30"), so the
    // branch that appends "mins" was never reached and every screen rendered a
    // unitless "30". Normalise here rather than at each call site.
    const rawDeliveryTime = str(
      json['estimatedDeliveryTime'] ?? json['deliveryTime'] ?? json['estimatedDeliveryTimeMinutes'] ?? '',
    ).trim();
    // Ranges too: "25-30" read as a bare pair of numbers.
    const deliveryTimeStr = /^\d+(\s*[-–]\s*\d+)?$/.test(rawDeliveryTime) ? `${rawDeliveryTime} mins` : rawDeliveryTime;

    const totalRatings = _numOrNull(json['totalRatings']);
    const reviewCountN = _numOrNull(json['reviewCount']);

    const deliverable = asBool(json['isDeliverable']);
    const notDeliverableReason = asString(json['notDeliverableReason']);
    const cuisines = asList(json['cuisines']);
    const tagsList = asList(json['tags']);

    return new RestaurantModel({
      id: restId,
      name: restName,
      imageUrl: primaryImageUrl,
      coverImages: resolvedCovers.length > 0 ? resolvedCovers : primaryImageUrl.length > 0 ? [primaryImageUrl] : [],
      menuImages: resolvedMenuImages,
      previewDishes: (asList(json['previewDishes']) ?? [])
        .map((d: any) => ({ name: str(d?.['name'] ?? ''), imageUrl: ApiConfig.resolveMedia(str(d?.['image'] ?? '')) }))
        .filter((d) => d.imageUrl.length > 0),
      mustTryDishes: (asList(json['mustTryDishes']) ?? []).map((d: any) => str(d ?? '').trim()).filter((d) => d.length > 0),
      rating: _numOrNull(json['rating']) ?? 0.0,
      reviewCount:
        (totalRatings != null ? Math.trunc(totalRatings) : null) ??
        (reviewCountN != null ? Math.trunc(reviewCountN) : null) ??
        0,
      deliveryTime: deliveryTimeStr,
      deliveryFee: _numOrNull(json['deliveryFee']) ?? 0.0,
      tags:
        cuisines?.filter((e): e is string => typeof e === 'string') ??
        tagsList?.filter((e): e is string => typeof e === 'string') ??
        [],
      isFeatured: asBool(json['isFeatured']) ?? false,
      // `?? 0` here would defeat the nullability: with neither field present
      // it produced a non-null 0.0, so every card claimed "0.0 km" whenever
      // the listing was fetched without lat/lng. Absent must stay null.
      distanceKm:
        _numOrNull(json['distanceInKm']) ??
        (() => {
          const meters = _numOrNull(json['distanceMeters']);
          return meters == null ? null : meters / 1000;
        })(),
      priceForOne: priceForOne,
      featuredDishName: featuredDishName,
      isNearAndFast: asBool(json['isNearAndFast']) ?? false,
      offerBadges: offers,
      restaurantTags: [
        ...(isPureVeg ? ['Pure Veg'] : []),
        ...(isFreeDeliv ? ['Free Delivery'] : []),
        ...(areaName.length > 0 ? [areaName] : []),
      ],
      isOpen: isOpen,
      opensLabel: isOpen ? '' : nextOpeningLabel(json, { reason: `${json['openStatusReason'] ?? ''}` }),
      closingTime: closes,
      isPureVeg: isPureVeg,
      isFreeDelivery: isFreeDeliv,
      area: areaName,
      highlightBadge: _highlightBadge(json['highlightBadge']),
      highlightBadgeLabel: _highlightBadgeLabel(json),
      freeDeliveryAbove: _numOrNull(json['freeDeliveryAbove']),
      logoUrl: ApiConfig.resolveMedia(imageUrlRaw),
      isDeliverable: deliverable ?? true,
      notDeliverableReason: deliverable === false ? notDeliverableReason : null,
    });
  }

  static fromJson(json: Json): RestaurantModel {
    const areaVal = asString(json['area']) ?? RestaurantModel._extractLocationFromApi(json);
    const strList = (v: unknown): string[] => asList(v)?.map((e) => e as string) ?? [];
    return new RestaurantModel({
      id: json['id'] as string,
      name: json['name'] as string,
      imageUrl: json['imageUrl'] as string,
      coverImages: strList(json['coverImages']),
      menuImages: strList(json['menuImages']),
      previewDishes: (asList(json['previewDishes']) ?? []) as PreviewDish[],
      mustTryDishes: strList(json['mustTryDishes']),
      rating: _numOrNull(json['rating']) ?? 0.0,
      reviewCount: typeof json['reviewCount'] === 'number' ? json['reviewCount'] : 0,
      deliveryTime: asString(json['deliveryTime']) ?? '',
      deliveryFee: _numOrNull(json['deliveryFee']) ?? 0.0,
      tags: strList(json['tags']),
      isFeatured: asBool(json['isFeatured']) ?? false,
      distanceKm: _numOrNull(json['distanceKm']),
      priceForOne: _numOrNull(json['priceForOne']) ?? 0.0,
      featuredDishName: asString(json['featuredDishName']),
      isNearAndFast: asBool(json['isNearAndFast']) ?? false,
      offerBadges: strList(json['offerBadges']),
      restaurantTags: strList(json['restaurantTags']),
      isOpen: asBool(json['isOpen']) ?? true,
      opensLabel: asString(json['opensLabel']) ?? '',
      closingTime: asString(json['closingTime']) ?? '',
      isPureVeg: asBool(json['isPureVeg']) ?? false,
      isFreeDelivery: asBool(json['isFreeDelivery']) ?? false,
      area: areaVal,
      highlightBadge: _highlightBadge(json['highlightBadge']),
      highlightBadgeLabel: _highlightBadgeLabel(json),
      freeDeliveryAbove: _numOrNull(json['freeDeliveryAbove']),
      logoUrl: asString(json['logoUrl']) ?? '',
      isDeliverable: asBool(json['isDeliverable']) ?? true,
      notDeliverableReason: asString(json['notDeliverableReason']),
    });
  }

  toJson(): Json {
    return {
      id: this.id,
      name: this.name,
      imageUrl: this.imageUrl,
      coverImages: this.coverImages,
      menuImages: this.menuImages,
      previewDishes: this.previewDishes,
      mustTryDishes: this.mustTryDishes,
      rating: this.rating,
      reviewCount: this.reviewCount,
      deliveryTime: this.deliveryTime,
      deliveryFee: this.deliveryFee,
      tags: this.tags,
      isFeatured: this.isFeatured,
      distanceKm: this.distanceKm,
      priceForOne: this.priceForOne,
      featuredDishName: this.featuredDishName,
      isNearAndFast: this.isNearAndFast,
      offerBadges: this.offerBadges,
      restaurantTags: this.restaurantTags,
      isOpen: this.isOpen,
      opensLabel: this.opensLabel,
      closingTime: this.closingTime,
      isPureVeg: this.isPureVeg,
      isFreeDelivery: this.isFreeDelivery,
      area: this.area,
      highlightBadge: this.highlightBadge,
      highlightBadgeLabel: this.highlightBadgeLabel,
      freeDeliveryAbove: this.freeDeliveryAbove,
      logoUrl: this.logoUrl,
      isDeliverable: this.isDeliverable,
      notDeliverableReason: this.notDeliverableReason,
    };
  }
}
