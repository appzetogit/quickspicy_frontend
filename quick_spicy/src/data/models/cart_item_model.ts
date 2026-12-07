import { FoodModel } from './food_model';
import { FoodAddon } from './food_variant';
import { asInt, asList, asMap, asNum, asString, isMap, str, type Json } from './json_utils';

export interface CartItemModelParams {
  id: string;
  food: FoodModel;
  quantity?: number;
  selectedVariant?: string | null;
  selectedVariantPrice?: number;
  selectedAddons?: string[];
  selectedAddonsPrice?: number;
  selectedAddonDetails?: FoodAddon[];
  specialInstructions?: string | null;
}

export class CartItemModel {
  readonly id: string;
  readonly food: FoodModel;
  readonly quantity: number;
  readonly selectedVariant: string | null;
  readonly selectedVariantPrice: number;
  readonly selectedAddons: string[];
  readonly selectedAddonsPrice: number;
  readonly selectedAddonDetails: FoodAddon[];
  readonly specialInstructions: string | null;

  constructor(p: CartItemModelParams) {
    this.id = p.id;
    this.food = p.food;
    this.quantity = p.quantity ?? 1;
    this.selectedVariant = p.selectedVariant ?? null;
    this.selectedVariantPrice = p.selectedVariantPrice ?? 0.0;
    this.selectedAddons = p.selectedAddons ?? [];
    this.selectedAddonsPrice = p.selectedAddonsPrice ?? 0.0;
    this.selectedAddonDetails = p.selectedAddonDetails ?? [];
    this.specialInstructions = p.specialInstructions ?? null;
  }

  get unitPrice(): number {
    return this.food.price + this.selectedVariantPrice + this.selectedAddonsPrice;
  }
  get totalPrice(): number {
    return this.unitPrice * this.quantity;
  }

  copyWith(p: Partial<CartItemModelParams> = {}): CartItemModel {
    return new CartItemModel({
      id: p.id ?? this.id,
      food: p.food ?? this.food,
      quantity: p.quantity ?? this.quantity,
      selectedVariant: p.selectedVariant ?? this.selectedVariant,
      selectedVariantPrice: p.selectedVariantPrice ?? this.selectedVariantPrice,
      selectedAddons: p.selectedAddons ?? this.selectedAddons,
      selectedAddonsPrice: p.selectedAddonsPrice ?? this.selectedAddonsPrice,
      selectedAddonDetails: p.selectedAddonDetails ?? this.selectedAddonDetails,
      specialInstructions: p.specialInstructions ?? this.specialInstructions,
    });
  }

  static fromJson(json: Json): CartItemModel {
    return new CartItemModel({
      id: str(json['id'] ?? ''),
      food: FoodModel.fromJson(asMap(json['food'])),
      quantity: asInt(json['quantity']) ?? 1,
      selectedVariant: asString(json['selectedVariant']),
      selectedVariantPrice: asNum(json['selectedVariantPrice']) ?? 0.0,
      selectedAddons: asList(json['selectedAddons'])?.map((e) => str(e)) ?? [],
      selectedAddonsPrice: asNum(json['selectedAddonsPrice']) ?? 0.0,
      selectedAddonDetails:
        asList(json['selectedAddonDetails'])
          ?.filter(isMap)
          .map((e) => FoodAddon.fromJson(e)) ?? [],
      specialInstructions: asString(json['specialInstructions']),
    });
  }

  toJson(): Json {
    return {
      id: this.id,
      food: this.food.toJson(),
      quantity: this.quantity,
      selectedVariant: this.selectedVariant,
      selectedVariantPrice: this.selectedVariantPrice,
      selectedAddons: this.selectedAddons,
      selectedAddonsPrice: this.selectedAddonsPrice,
      selectedAddonDetails: this.selectedAddonDetails.map((a) => a.toJson()),
      specialInstructions: this.specialInstructions,
    };
  }
}
