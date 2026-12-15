import { ApiConfig } from '../../core/config/api_config';
import { asList, asString, isMap, str, tryParseDouble, type Json } from './json_utils';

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

/**
 * A size/portion choice on a menu item.
 *
 * The API returns these under `variants`, and duplicates them under the legacy
 * `variations` key — parse whichever is populated, never both.
 */
export class FoodVariant {
  readonly name: string;
  readonly price: number;

  /** Struck-through "was" price, when the restaurant set one. */
  readonly otherPrice: number | null;

  /**
   * The server's id for this variant, sent as `id`/`_id`.
   *
   * This used to be assumed absent, and the name was used in its place — but
   * checkout resolves a variant by matching `_id` against the dish's variant
   * subdocuments, so a name never matched and every order with a size chosen
   * was rejected as "no longer available in the selected size". Kept nullable
   * because a cached model written before this existed has no id to restore.
   */
  readonly serverId: string | null;

  constructor(p: { name: string; price: number; otherPrice?: number | null; serverId?: string | null }) {
    this.name = p.name;
    this.price = p.price;
    this.otherPrice = p.otherPrice ?? null;
    this.serverId = p.serverId ?? null;
  }

  /**
   * What checkout must be given. Falls back to the name only when the server
   * genuinely sent no id, which is the old behaviour and no worse than it.
   */
  get id(): string {
    return this.serverId != null && this.serverId.length > 0 ? this.serverId : this.name;
  }

  get hasDiscount(): boolean {
    return this.otherPrice != null && this.otherPrice > this.price;
  }

  static fromApi(json: Json): FoodVariant {
    const rawIdV = json['_id'] ?? json['id'];
    const rawId = rawIdV == null ? null : str(rawIdV).trim();
    return new FoodVariant({
      name: str(json['name'] ?? ''),
      price: _numOrNull(json['price']) ?? 0.0,
      otherPrice: _numOrNull(json['otherPrice']),
      serverId: rawId == null || rawId.length === 0 ? null : rawId,
    });
  }

  static fromJson(json: Json): FoodVariant {
    return FoodVariant.fromApi(json);
  }

  toJson(): Json {
    return {
      name: this.name,
      price: this.price,
      otherPrice: this.otherPrice,
      id: this.serverId,
      _id: this.serverId,
    };
  }

  /** Reads `variants`, falling back to the legacy `variations` key. */
  static listFrom(json: Json): FoodVariant[] {
    const variants = asList(json['variants']);
    const raw = variants != null && variants.length > 0 ? variants : (asList(json['variations']) ?? []);
    return raw
      .filter(isMap)
      .map((e) => FoodVariant.fromApi(e))
      .filter((v) => v.name.length > 0);
  }
}

/**
 * An extra from `GET /food/restaurant/restaurants/:id/addons`.
 *
 * Fetched per restaurant, but a restaurant can tie one to particular dishes
 * ([foodIds]); with none it applies to the whole menu. Use [forFood].
 */
export class FoodAddon {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly price: number;
  readonly imageUrl: string;
  readonly isVeg: boolean;

  /** The dishes this add-on is for. Empty means every dish. */
  readonly foodIds: string[];

  /**
   * A named choice group ("Choose your crust") and how many the customer
   * must / may pick from it. Unnamed add-ons are free extras with no limit.
   */
  readonly groupName: string;
  readonly minSelect: number;
  readonly maxSelect: number;

  /** What this add-on costs on a given size, by variant id. A size not listed costs [price]. */
  readonly variantPrices: Record<string, number>;

  /**
   * This add-on at the price it has on [variant]. The server bills that price,
   * so showing the plain one made the bill differ from the cart.
   */
  forVariant(variant: FoodVariant | null | undefined): FoodAddon {
    const price = variant?.serverId != null ? this.variantPrices[variant.serverId] : undefined;
    return price == null || price === this.price ? this : new FoodAddon({ ...this, price });
  }

  appliesTo(foodId: string): boolean {
    return this.foodIds.length === 0 || this.foodIds.includes(foodId);
  }

  constructor(p: {
    id: string;
    name: string;
    description?: string;
    price: number;
    imageUrl?: string;
    isVeg?: boolean;
    foodIds?: string[];
    groupName?: string;
    minSelect?: number;
    maxSelect?: number;
    variantPrices?: Record<string, number>;
  }) {
    this.id = p.id;
    this.name = p.name;
    this.description = p.description ?? '';
    this.price = p.price;
    this.imageUrl = p.imageUrl ?? '';
    this.isVeg = p.isVeg ?? true;
    this.foodIds = p.foodIds ?? [];
    this.groupName = p.groupName ?? '';
    this.minSelect = p.minSelect ?? 0;
    this.maxSelect = p.maxSelect ?? 1;
    this.variantPrices = p.variantPrices ?? {};
  }

  static fromApi(json: Json): FoodAddon {
    const group = isMap(json['group']) ? json['group'] : null;
    const min = _numOrNull(group?.['minSelect']);
    const max = _numOrNull(group?.['maxSelect']);
    return new FoodAddon({
      id: str(json['_id'] ?? json['id'] ?? ''),
      name: str(json['name'] ?? ''),
      description: str(json['description'] ?? ''),
      price: _numOrNull(json['price']) ?? 0.0,
      imageUrl: ApiConfig.resolveMedia(asString(json['image'])),
      // Backend enum is lowercase 'veg' | 'non-veg'.
      isVeg: (json['foodType'] != null ? str(json['foodType']).toLowerCase() : 'veg') !== 'non-veg',
      // "Add cheese" tied to the pizza was offered on every dish.
      foodIds:
        json['appliesToWholeMenu'] === true
          ? []
          : (asList(json['foodIds']) ?? []).map((e) => str(e)).filter((e) => e.length > 0),
      groupName: str(group?.['name'] ?? '').trim(),
      minSelect: min != null ? Math.trunc(min) : 0,
      maxSelect: max != null ? Math.trunc(max) : 1,
      variantPrices: Object.fromEntries(
        (asList(json['variantPrices']) ?? [])
          .filter(isMap)
          .map((v) => [str(v['variantId'] ?? ''), _numOrNull(v['price'])] as const)
          .filter((e): e is readonly [string, number] => e[0].length > 0 && e[1] != null),
      ),
    });
  }

  static fromJson(json: Json): FoodAddon {
    return FoodAddon.fromApi(json);
  }

  toJson(): Json {
    return {
      id: this.id,
      _id: this.id,
      name: this.name,
      description: this.description,
      price: this.price,
      imageUrl: this.imageUrl,
      foodType: this.isVeg ? 'veg' : 'non-veg',
      foodIds: this.foodIds,
      group: { name: this.groupName, minSelect: this.minSelect, maxSelect: this.maxSelect },
      variantPrices: Object.entries(this.variantPrices).map(([variantId, price]) => ({ variantId, price })),
    };
  }
}

// ---- extension FoodAddonsFor on List<FoodAddon> ----

/** Only the add-ons offered on this dish. (Dart: `addons.forFood(foodId)`) */
export function forFood(addons: FoodAddon[], foodId: string): FoodAddon[] {
  return addons.filter((a) => a.appliesTo(foodId));
}

/**
 * The first named group that has fewer picks than it requires, as a
 * message for the customer, or null when every group is satisfied.
 * (Dart: `addons.missingRequiredChoice(isPicked)`)
 */
export function missingRequiredChoice(addons: FoodAddon[], isPicked: (a: FoodAddon) => boolean): string | null {
  const groups = new Map<string, FoodAddon[]>();
  for (const a of addons) {
    if (a.groupName.length > 0) {
      let list = groups.get(a.groupName);
      if (list == null) {
        list = [];
        groups.set(a.groupName, list);
      }
      list.push(a);
    }
  }
  for (const [key, value] of groups) {
    const need = value[0].minSelect;
    if (need > 0 && value.filter(isPicked).length < need) {
      return need === 1
        ? `Please choose one option for "${key}".`
        : `Please choose at least ${need} options for "${key}".`;
    }
  }
  return null;
}

/**
 * [picked] after tapping [addon], keeping to its group's limit: a pick-one
 * group switches the choice, a fuller one is refused with a message.
 */
export function toggleAddonPick(
  addons: FoodAddon[],
  picked: ReadonlySet<string>,
  addon: FoodAddon,
): { picked: Set<string>; message: string | null } {
  const next = new Set(picked);
  if (next.delete(addon.id)) return { picked: next, message: null };
  if (addon.groupName.length > 0) {
    const others = addons.filter((o) => o.id !== addon.id && o.groupName === addon.groupName && next.has(o.id));
    if (addon.maxSelect <= 1) {
      for (const o of others) next.delete(o.id);
    } else if (others.length >= addon.maxSelect) {
      return { picked: next, message: `You can choose up to ${addon.maxSelect} from "${addon.groupName}".` };
    }
  }
  next.add(addon.id);
  return { picked: next, message: null };
}

/** Extension-style aliases (`<extensionName><Method>`). */
export const foodAddonsForForFood = forFood;
export const foodAddonsForMissingRequiredChoice = missingRequiredChoice;

/**
 * What the user picked in the variant sheet.
 *
 * Held on the cart line so the same dish with different choices stays a
 * separate line, and so the order payload can carry `variantId` /
 * `variantName` / `variantPrice`.
 */
export class FoodSelection {
  readonly variant: FoodVariant | null;
  readonly addons: FoodAddon[];

  constructor(p: { variant?: FoodVariant | null; addons?: FoodAddon[] } = {}) {
    this.variant = p.variant ?? null;
    this.addons = p.addons ?? [];
  }

  static readonly none: FoodSelection = new FoodSelection();

  get isEmpty(): boolean {
    return this.variant == null && this.addons.length === 0;
  }

  get addonTotal(): number {
    return this.addons.reduce((sum, a) => sum + a.price, 0.0);
  }

  /**
   * Unit price for the line: the variant price when one is chosen, otherwise
   * the item's base price, plus every selected add-on.
   */
  unitPrice(basePrice: number): number {
    return (this.variant?.price ?? basePrice) + this.addonTotal;
  }

  /**
   * Stable key so two lines with identical choices merge, and different
   * choices stay separate.
   */
  signature(): string {
    const ids = this.addons.map((a) => a.id).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    return `${this.variant?.id ?? ''}|${ids.join(',')}`;
  }

  get summary(): string {
    const parts: string[] = [...(this.variant != null ? [this.variant.name] : []), ...this.addons.map((a) => a.name)];
    return parts.join(' • ');
  }
}
