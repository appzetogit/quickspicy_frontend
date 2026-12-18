import React, { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useProviderRef, useWatch, type AsyncValue } from '../../../core/state/riverpod';
import { Haptics } from '../../../core/utils/haptics';
import type { FoodModel } from '../../../data/models/food_model';
import type { FoodAddon, FoodVariant } from '../../../data/models/food_variant';
import { restaurantAddonsProvider } from '../../../di/catalog_providers';
import { Icon } from '../../../ui/Icon';
import { Text } from '../../../ui/Text';
import { showModalBottomSheet, useOverlayClose } from '../../../ui/overlay';
import { AppColors, Colors, usePalette, withAlpha } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import { addAnotherOfFood, addFoodToCart, removeOneOfFood } from '../../cart/utils/cart_restaurant_guard';
import { cartViewModelProvider, type CartState } from '../../cart/viewmodels/cart_viewmodel';
import { AppSnackbar } from '../../common_widgets/app_snackbar';
import { DishMediaCarousel } from './dish_media_carousel';

/** `asyncValue.asData?.value` */
function asDataValue<T>(v: AsyncValue<T>): T | undefined {
  return v.kind === 'data' ? v.value : undefined;
}

/** FoodAddonsFor.forFood: only the add-ons offered on this dish. */
function forFood(addons: FoodAddon[], foodId: string): FoodAddon[] {
  return addons.filter((a) => a.appliesTo(foodId));
}

/**
 * FoodAddonsFor.missingRequiredChoice: the first named group that has fewer
 * picks than it requires, as a message for the customer, or null.
 */
function missingRequiredChoice(addons: FoodAddon[], isPicked: (a: FoodAddon) => boolean): string | null {
  const groups = new Map<string, FoodAddon[]>();
  for (const a of addons) {
    if (a.groupName.length > 0) {
      if (!groups.has(a.groupName)) groups.set(a.groupName, []);
      groups.get(a.groupName)!.push(a);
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

export class FoodDetailSheet {
  private constructor() {}

  /**
   * `restaurantName`, `existingCartItem` and `autoScrollToOptions` used to
   * sit here and were never forwarded to the body — no caller passed them
   * either. The sheet reads the cart itself instead.
   */
  static show(food: FoodModel | null | undefined, { onAdded }: { onAdded?: () => void } = {}): Promise<void> {
    return showModalBottomSheet<void>({
      // Above the whole app, not inside the tab: opened in the tab's own
      // navigator, the shell's bottom bar and floating View Cart button were
      // drawn on top of the sheet — over its Add to Cart / Done button.
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: 'transparent',
      borderRadius: 24,
      builder: () => <FoodDetailSheetBody food={food ?? null} onAdded={onAdded} />,
    }).then(() => undefined);
  }
}

function FoodDetailSheetBody({ food, onAdded }: { food: FoodModel | null; onAdded?: () => void }) {
  const theme = useAppTheme();
  const palette = usePalette();
  const ref = useProviderRef();
  const close = useOverlayClose();
  const insets = useSafeAreaInsets();
  const cart = useWatch(cartViewModelProvider);

  /** The size picked; defaults to the first (cheapest) one. */
  const [variant, setVariant] = useState<FoodVariant | null>(null);
  /** Selected quantity per add-on id. */
  const [addonCounts, setAddonCounts] = useState<Record<string, number>>({});

  const rid = food?.restaurantId ?? '';
  const addonsAsync = useWatch(restaurantAddonsProvider(rid));
  /** The size shown: the picked one, else the first. Add-ons are priced for it. */
  const shownVariant: FoodVariant | null = variant ?? food?.variants[0] ?? null;
  const dishAddons: FoodAddon[] =
    rid.length === 0 ? [] : forFood(asDataValue(addonsAsync) ?? [], food?.id ?? '').map((a) => a.forVariant(shownVariant));

  const _countInCart = (c: CartState): number => {
    if (food == null) return 0;
    let qty = 0;
    for (const line of c.items) {
      if (line.food.id === food.id) qty += line.quantity;
    }
    return qty;
  };

  /**
   * How many of this dish the cart already holds.
   *
   * The sheet used to ignore the cart entirely and always open at 1, so a
   * dish sitting in the cart three times still showed "1".
   */
  const _quantityInCart = _countInCart(cart);

  const _incrementCart = () => {
    if (food == null) return;
    Haptics.light();
    // Same "Repeat last / I'll choose" as the menu's "+".
    void addAnotherOfFood(food, { ref });
  };

  /**
   * Steps the cart down, removing the line at 1 rather than stopping there.
   * Once it hits zero the section hides itself, so a disabled minus would
   * only ever be a dead end.
   */
  const _decrementCart = () => {
    if (food == null) return;
    Haptics.light();
    removeOneOfFood(food, { ref });
  };

  const _variants: FoodVariant[] = food?.variants ?? [];
  const _chosenVariant: FoodVariant | null = variant ?? (_variants.length > 0 ? _variants[0] : null);

  /** Base price: the chosen size's price, else the dish's own. */
  const _itemPrice = _chosenVariant?.price ?? food?.price ?? 0;

  /** Sum of the chosen add-ons, priced from the backend's addon list. */
  const _addonsTotal = (() => {
    if (rid.length === 0) return 0;
    let total = 0.0;
    for (const a of dishAddons) total += (addonCounts[a.id] ?? 0) * a.price;
    return total;
  })();

  /**
   * A size or add-on picked here: the button adds that as its own cart line,
   * even with the dish already in the cart, so a second size / an add-on can
   * be added (QA #34, #113). Otherwise, once in the cart, it is just "Done"
   * and the total shows the cart's quantity.
   */
  const _customising = variant != null || Object.values(addonCounts).some((c) => c > 0);
  const _addsLine = _quantityInCart === 0 || _customising;
  const _effectiveQuantity = _addsLine ? 1 : _quantityInCart;
  const _finalTotal = (_itemPrice + _addonsTotal) * _effectiveQuantity;

  const _hasAddons = rid.length > 0 && dishAddons.length > 0;

  const ink = palette.fg('#0F172A');
  // The dish's own diet: it was always drawn green, even on chicken.
  const dietColor = food?.isEgg ? '#D97706' : food?.isVeg ? '#16A34A' : '#DC2626';
  const divider = <View style={{ height: 1, backgroundColor: palette.line('#F1F5F9') }} />;

  // ---------------------------------------------------------------------------
  // Header: large dish image with a floating close button, then title/price/
  // badges below it — a product-detail card layout.
  // ---------------------------------------------------------------------------
  const headerRow = (
    <View>
      <View>
        {/* The whole gallery, not just the primary image. */}
        <View style={{ borderRadius: 16, overflow: 'hidden' }}>
          {/* Images, then the dish video (the carousel plays .mp4/.webm). */}
          <DishMediaCarousel media={food?.media ?? []} height={200} />
        </View>
        <Pressable onPress={() => close()} style={{ position: 'absolute', top: 10, right: 10 }}>
          <View
            style={{
              width: 32,
              height: 32,
              borderRadius: 16,
              backgroundColor: palette.bg(Colors.white),
              borderWidth: 1,
              borderColor: palette.line('#E2E8F0'),
              shadowColor: '#000',
              shadowOpacity: 0.08,
              shadowRadius: 3,
              shadowOffset: { width: 0, height: 2 },
              elevation: 3,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="close_rounded" color={AppColors.primary} size={18} />
          </View>
        </Pressable>
      </View>
      <View style={{ height: 14 }} />
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View
          style={{
            width: 14,
            height: 14,
            borderWidth: 1.2,
            borderColor: palette.line(dietColor),
            borderRadius: 3,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: palette.bg(dietColor) }} />
        </View>
        <View style={{ width: 6 }} />
        <Text numberOfLines={2} style={{ flex: 1, fontSize: 17, fontWeight: '900', color: ink, lineHeight: 17 * 1.2 }}>
          {food?.name ?? ''}
        </Text>
      </View>
      <View style={{ height: 6 }} />
      {food?.isPopular === true && (
        <>
          <View
            style={{
              alignSelf: 'flex-start',
              paddingHorizontal: 6,
              paddingVertical: 2,
              backgroundColor: palette.bg('#E0F2FE'),
              borderRadius: 4,
            }}
          >
            <Text style={{ fontSize: 9.5, fontWeight: '800', color: palette.fg('#0284C7') }}>Bestseller</Text>
          </View>
          <View style={{ height: 6 }} />
        </>
      )}
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text style={{ fontSize: 18, fontWeight: '900', color: ink }}>{`₹${_itemPrice.toFixed(0)}`}</Text>
        {food?.originalPrice != null && (
          <>
            <View style={{ width: 6 }} />
            <Text style={{ fontSize: 13, color: palette.fg('#94A3B8'), textDecorationLine: 'line-through' }}>
              {`₹${food.originalPrice.toFixed(0)}`}
            </Text>
          </>
        )}
        {food?.discountPercent != null && (
          <>
            <View style={{ width: 8 }} />
            <View
              style={{
                paddingHorizontal: 6,
                paddingVertical: 2,
                backgroundColor: withAlpha(AppColors.primary, 0.12),
                borderRadius: 4,
              }}
            >
              <Text style={{ fontSize: 10, fontWeight: '800', color: AppColors.primary }}>
                {`${food.discountPercent}% OFF`}
              </Text>
            </View>
          </>
        )}
      </View>
    </View>
  );

  /** 1. Quantity Section */
  const quantitySection = (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
      <Text style={{ fontSize: 15, fontWeight: '900', color: ink }}>1. Quantity</Text>

      {/* Counter Control */}
      <View
        style={{
          height: 34,
          paddingHorizontal: 10,
          backgroundColor: palette.bg(Colors.white),
          borderRadius: 8,
          borderWidth: 1.2,
          borderColor: withAlpha(AppColors.primary, 0.4),
          flexDirection: 'row',
          alignItems: 'center',
        }}
      >
        {/* This stepper drives the cart, not a local counter — it only
            appears once the dish is in the cart. Minus at 1 removes the dish,
            after which the whole section disappears. */}
        <Pressable onPress={_decrementCart} style={{ paddingHorizontal: 8, paddingVertical: 8 }}>
          <Icon name="remove" size={16} color={AppColors.primary} />
        </Pressable>
        <View style={{ paddingHorizontal: 6 }}>
          <Text style={{ fontSize: 14, fontWeight: '900', color: AppColors.primary }}>{`${_quantityInCart}`}</Text>
        </View>
        <Pressable onPress={_incrementCart} style={{ paddingHorizontal: 8, paddingVertical: 8 }}>
          <Icon name="add" size={16} color={AppColors.primary} />
        </Pressable>
      </View>
    </View>
  );

  /** 1. Choose a size (required when the dish has sizes) */
  const variantsSection = (
    <View>
      <Text style={{ fontSize: 15, fontWeight: '900', color: ink }}>1. Choose size</Text>
      <View style={{ height: 10 }} />
      {_variants.map((v, i) => {
        const chosen = _chosenVariant;
        const isChosen = v === chosen || v.id === chosen?.id;
        return (
          <Pressable key={`${v.id}_${i}`} onPress={() => setVariant(v)}>
            <View style={{ paddingVertical: 8, flexDirection: 'row', alignItems: 'center' }}>
              <Icon
                name={isChosen ? 'radio_button_checked' : 'radio_button_off'}
                size={20}
                color={AppColors.primary}
              />
              <View style={{ width: 10 }} />
              <Text style={{ flex: 1, fontSize: 14, fontWeight: '700', color: ink }}>{v.name}</Text>
              {v.hasDiscount && (
                <>
                  <Text style={{ fontSize: 12, color: palette.fg('#94A3B8'), textDecorationLine: 'line-through' }}>
                    {`₹${v.otherPrice!.toFixed(0)}`}
                  </Text>
                  <View style={{ width: 6 }} />
                </>
              )}
              <Text style={{ fontSize: 14, fontWeight: '800', color: ink }}>{`₹${v.price.toFixed(0)}`}</Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );

  const addonItemRow = ({
    key,
    title,
    subtitle,
    price,
    count,
    onIncrement,
    onDecrement,
  }: {
    key: string;
    title: string;
    subtitle: string | null;
    price: string;
    count: number;
    onIncrement: () => void;
    onDecrement: () => void;
  }) => {
    const isSelected = count > 0;
    return (
      <View key={key} style={{ paddingBottom: 14, flexDirection: 'row', alignItems: 'center' }}>
        {/* Checkbox Icon */}
        <Pressable onPress={isSelected ? onDecrement : onIncrement}>
          <View
            style={{
              width: 20,
              height: 20,
              backgroundColor: isSelected ? AppColors.primary : palette.bg(Colors.white),
              borderRadius: 5,
              borderWidth: 1.5,
              borderColor: isSelected ? AppColors.primary : palette.line('#CBD5E1'),
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {isSelected && <Icon name="check_rounded" color={Colors.white} size={14} />}
          </View>
        </Pressable>
        <View style={{ width: 12 }} />

        {/* Title & Subtitle Column */}
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 13.5, fontWeight: '800', color: ink }}>{title}</Text>
          {subtitle != null && (
            <>
              <View style={{ height: 1 }} />
              <Text style={{ fontSize: 11, color: palette.fg('#64748B'), fontWeight: '500' }}>{subtitle}</Text>
            </>
          )}
        </View>

        {/* Price Label */}
        <Text style={{ fontSize: 13.5, fontWeight: '800', color: ink }}>{price}</Text>
        <View style={{ width: 12 }} />

        {/* Counter Box */}
        <View
          style={{
            height: 30,
            paddingHorizontal: 6,
            backgroundColor: palette.bg(Colors.white),
            borderRadius: 6,
            borderWidth: 1,
            borderColor: withAlpha(AppColors.primary, 0.4),
            flexDirection: 'row',
            alignItems: 'center',
          }}
        >
          <Pressable onPress={onDecrement} style={{ paddingHorizontal: 6, paddingVertical: 7 }}>
            <Icon
              name="remove"
              size={14}
              color={count > 0 ? AppColors.primary : withAlpha(AppColors.primary, 0.35)}
            />
          </Pressable>
          <Text style={{ fontSize: 12, fontWeight: '800', color: AppColors.primary }}>{`${count}`}</Text>
          <Pressable onPress={onIncrement} style={{ paddingHorizontal: 6, paddingVertical: 7 }}>
            <Icon name="add" size={14} color={AppColors.primary} />
          </Pressable>
        </View>
      </View>
    );
  };

  /** 2. Choose Add-ons (Optional) */
  const addonsSection = (
    <View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: 15, fontWeight: '900', color: ink }}>
          2. Choose Add-ons
        </Text>
        <View style={{ width: 8 }} />
        <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: '700', color: AppColors.primary }}>
          (Optional)
        </Text>
      </View>

      <View style={{ height: 12 }} />

      {/* Real add-ons for this restaurant (GET /food/restaurant/:id/addons).
          Counts are keyed by addon id instead of one field per hardcoded item. */}
      {rid.length === 0
        ? null
        : dishAddons.map((a) => {
            const count = addonCounts[a.id] ?? 0;
            return addonItemRow({
              key: a.id,
              title: a.name,
              subtitle: a.description.length > 0 ? a.description : null,
              price: `₹${a.price.toFixed(0)}`,
              count,
              onIncrement: () => {
                if (a.groupName.length === 0) {
                  setAddonCounts((m) => ({ ...m, [a.id]: count + 1 }));
                  return;
                }
                // A choice group: each option once, and no more than its max.
                if (count > 0) return;
                const others = dishAddons.filter(
                  (o) => o.id !== a.id && o.groupName === a.groupName && (addonCounts[o.id] ?? 0) > 0,
                );
                const next = { ...addonCounts };
                if (a.maxSelect <= 1) {
                  for (const o of others) next[o.id] = 0; // pick-one: switch the choice
                } else if (others.length >= a.maxSelect) {
                  AppSnackbar.show(`You can choose up to ${a.maxSelect} from "${a.groupName}".`);
                  return;
                }
                next[a.id] = 1;
                setAddonCounts(next);
              },
              onDecrement: () => {
                if (count > 0) setAddonCounts((m) => ({ ...m, [a.id]: count - 1 }));
              },
            });
          })}
    </View>
  );

  const onAddPressed = async () => {
    Haptics.medium();
    if (food == null) {
      close();
      return;
    }
    // Already in the cart: the stepper above sets the quantity, so this
    // button just closes the sheet. It used to add one more on every
    // tap — a second, hidden way to change the quantity.
    if (!_customising && _countInCart(ref.read(cartViewModelProvider)) > 0) {
      close();
      return;
    }
    const foodRid = food.restaurantId;
    const addons: FoodAddon[] =
      foodRid.length === 0
        ? []
        : forFood(asDataValue(ref.read(restaurantAddonsProvider(foodRid))) ?? [], food.id).map((a) => a.forVariant(shownVariant));
    // Once per unit picked: "Cheese x 2" was shown at twice the price but sent
    // as one, so the bill disagreed and the order could not be placed.
    const selected = addons.flatMap((a) => Array<FoodAddon>(Math.max(0, addonCounts[a.id] ?? 0)).fill(a));
    const missing = missingRequiredChoice(addons, (a) => (addonCounts[a.id] ?? 0) > 0);
    if (missing != null) {
      AppSnackbar.show(missing);
      return;
    }
    const added = await addFoodToCart(food, {
      // One per tap; the stepper above adjusts the cart directly.
      quantity: 1,
      // The cart stores a size as its difference from the dish price.
      selectedVariant: _chosenVariant?.name,
      selectedVariantPrice: _chosenVariant == null ? 0 : _chosenVariant.price - food.price,
      selectedAddons: selected.map((a) => a.id),
      selectedAddonsPrice: _addonsTotal,
      selectedAddonDetails: selected,
      fromBottomSheet: true,
      ref,
    });
    if (!added) return; // refused, and the reason is already on screen
    // Back to a clean pick, so the next tap reads "Done" rather than adding again.
    setVariant(null);
    setAddonCounts({});
    AppSnackbar.success(`${food.name} added to cart`);
    onAdded?.();
  };

  /** Bottom Floating Action Bar: the full-width Add to Cart button. */
  const bottomActionBar = (
    <View
      style={{
        // The sheet runs under the gesture bar by design, so keeping the
        // button off it is this bar's own job.
        paddingLeft: 16,
        paddingRight: 16,
        paddingTop: 12,
        paddingBottom: 16 + insets.bottom,
        backgroundColor: palette.bg('#F8FAFC'),
        borderTopLeftRadius: 20,
        borderTopRightRadius: 20,
        shadowColor: '#000',
        shadowOpacity: 0.05,
        shadowRadius: 5,
        shadowOffset: { width: 0, height: -2 },
        elevation: 5,
      }}
    >
      {/* The Item Total / Add-ons / To Pay breakdown that used to sit beside
          this button is the cart screen's job — the button carries the total. */}
      <Pressable onPress={() => void onAddPressed()}>
        <View
          style={{
            width: '100%',
            paddingHorizontal: 18,
            paddingVertical: 14,
            backgroundColor: AppColors.primary,
            borderRadius: 14,
            flexDirection: 'row',
            justifyContent: 'center',
            alignItems: 'center',
          }}
        >
          <Text style={{ fontSize: 14, fontWeight: '900', color: Colors.white }}>
            {_addsLine ? 'Add to Cart' : 'Done'}
          </Text>
          <View style={{ width: 8 }} />
          <View style={{ width: 1, height: 14, backgroundColor: withAlpha(palette.bg(Colors.white), 0.4) }} />
          <View style={{ width: 8 }} />
          <Text style={{ fontSize: 14, fontWeight: '900', color: Colors.white }}>{`₹${_finalTotal.toFixed(0)}`}</Text>
        </View>
      </Pressable>
    </View>
  );

  return (
    <View
      style={{
        backgroundColor: theme.isDark ? AppColors.surfaceDark : palette.bg(Colors.white),
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
        flexShrink: 1,
      }}
    >
      {/* Drag handle bar */}
      <View
        style={{
          alignSelf: 'center',
          marginTop: 10,
          marginBottom: 12,
          width: 36,
          height: 4,
          backgroundColor: palette.bg('#CBD5E1'),
          borderRadius: 2,
        }}
      />

      <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ paddingHorizontal: 18 }}>
        {/* Top Row: Dish Image + Title + Price + Close Button */}
        {headerRow}

        {(food?.description ?? '').length > 0 && (
          <>
            <View style={{ height: 12 }} />
            <Text style={{ fontSize: 13, color: palette.fg('#64748B'), fontWeight: '500', lineHeight: 13 * 1.4 }}>
              {food!.description}
            </Text>
          </>
        )}

        <View style={{ height: 16 }} />
        {divider}
        <View style={{ height: 16 }} />

        {/* Section 1: Quantity — only once the dish is actually in the cart. */}
        {_quantityInCart > 0 && quantitySection}

        {/* Section 1b: sizes (Small/Medium/Large). */}
        {_variants.length > 0 && (
          <>
            <View style={{ height: 4 }} />
            {variantsSection}
          </>
        )}

        {/* Section 2: Choose Add-ons — only when the backend has add-ons. */}
        {_hasAddons && (
          <>
            <View style={{ height: 20 }} />
            {divider}
            <View style={{ height: 16 }} />
            {addonsSection}
          </>
        )}

        <View style={{ height: 24 }} />
      </ScrollView>

      {/* Bottom Floating Action Bar */}
      {bottomActionBar}
    </View>
  );
}
