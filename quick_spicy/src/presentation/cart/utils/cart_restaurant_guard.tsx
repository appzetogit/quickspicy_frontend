import { rupees } from '../../../core/utils/money';
import React from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { read as globalRead, type ReadFn } from '../../../core/state/riverpod';
import type { FoodModel } from '../../../data/models/food_model';
import type { FoodAddon } from '../../../data/models/food_variant';
import { restaurantAddonsProvider } from '../../../di/catalog_providers';
import { FoodDetailSheet } from '../../restaurant/widgets/food_detail_sheet';
import { VariantPickerSheet } from '../../restaurant/widgets/variant_picker_sheet';
import { cartViewModelProvider } from '../viewmodels/cart_viewmodel';
import type { CartItemModel } from '../../../data/models/cart_item_model';
import { showModalBottomSheet } from '../../../ui/overlay';
import { Text } from '../../../ui/Text';
import { AppColors, Colors } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';

/**
 * The Dart helpers took a `WidgetRef`; that parameter is dropped (guide §1).
 * Callers inside a ProviderScope override (the buy-again cart) can still pass
 * their `useProviderRef()` as the optional last argument / `ref` option so the
 * scoped cart is the one modified.
 */
type ReaderRef = { read: ReadFn };
const defaultRef: ReaderRef = { read: globalRead as ReadFn };

/// Points the cart at [restaurantId] before adding to it. Each restaurant
/// keeps its own cart (multiple carts), so another restaurant's cart is
/// parked, never wiped, and no "replace cart?" question is needed. Always
/// true; kept async so callers stay the same.
export async function ensureCartRestaurant(
  restaurantId: string,
  ref: ReaderRef = defaultRef,
  restaurantName?: string,
): Promise<boolean> {
  const cart = ref.read(cartViewModelProvider.notifier);
  if (restaurantName) cart.noteRestaurant(restaurantId, restaurantName);
  cart.activate(restaurantId);
  return true;
}

/// Single-item convenience over [ensureCartRestaurant] + `addItem` — the
/// path most "Add to Cart" taps in the app should call.
///
/// If a product has variants or add-ons and has not been configured yet,
/// this automatically opens [FoodDetailSheet] with option focus instead of
/// adding a default item directly.
///
/// False when nothing was added here: refused (closed or too far to deliver, the reason
/// is shown), dismissed, or handed to [FoodDetailSheet], which adds by itself.
export async function addFoodToCart(
  food: FoodModel,
  {
    quantity = 1,
    specialInstructions,
    selectedVariant,
    selectedVariantPrice = 0.0,
    selectedAddons = [],
    selectedAddonsPrice = 0.0,
    selectedAddonDetails = [],
    fromBottomSheet = false,
    ref = defaultRef,
  }: {
    quantity?: number;
    specialInstructions?: string | null;
    selectedVariant?: string | null;
    selectedVariantPrice?: number;
    selectedAddons?: string[];
    selectedAddonsPrice?: number;
    selectedAddonDetails?: FoodAddon[];
    fromBottomSheet?: boolean;
    ref?: ReaderRef;
  } = {},
): Promise<boolean> {
  // Before the cart is switched or any choice is asked for.
  if (ref.read(cartViewModelProvider.notifier).refuseAdd(food.restaurantId)) return false;

  // Check if item has backend variants or add-ons and hasn't been configured yet
  const hasVariants = food.variants.length > 0;
  // Waited for, not read: from a menu nothing has fetched the add-ons yet, so
  // a plain read was always empty and the dish went in with no choice offered.
  let addons: FoodAddon[] = [];
  if (!hasVariants && selectedVariant == null && selectedAddons.length === 0 && !fromBottomSheet) {
    try {
      addons = await Promise.race<FoodAddon[]>([
        ref.read(restaurantAddonsProvider(food.restaurantId).future),
        new Promise<FoodAddon[]>((_, reject) => setTimeout(() => reject(new Error('timeout')), 3000)),
      ]);
    } catch {
      // ignore
    }
  }
  // `addons.forFood(food.id)` (FoodAddonsFor extension).
  const hasAddons = addons.filter((a) => a.appliesTo(food.id)).length > 0;

  const needsSelection =
    (hasVariants || hasAddons) && selectedVariant == null && selectedAddons.length === 0 && !fromBottomSheet;

  if (needsSelection && hasVariants) {
    // A dish with sizes (Half/Full, Small/Large...) must let the customer pick
    // one. FoodDetailSheet has no size choice, so the first size was added
    // silently and the other sizes never showed in the app.
    const selection = await VariantPickerSheet.show(food);
    if (selection == null) return false;
    return addFoodToCart(food, {
      quantity,
      specialInstructions,
      selectedVariant: selection.variant?.name ?? null,
      selectedVariantPrice: selection.variantDelta(food.price),
      selectedAddons: selection.addons.map((a: FoodAddon) => a.id),
      selectedAddonsPrice: selection.addonTotal,
      selectedAddonDetails: selection.addons,
      fromBottomSheet: true,
      ref,
    });
  }

  if (needsSelection) {
    // autoScrollToOptions was never wired up inside the sheet — it was
    // accepted and dropped, so passing it did nothing.
    await FoodDetailSheet.show(food);
    return false;
  }

  const allowed = await ensureCartRestaurant(food.restaurantId, ref);
  if (!allowed) return false;

  let variant = selectedVariant ?? null;
  let variantPrice = selectedVariantPrice;
  const addonsList = selectedAddons;
  const addonsPrice = selectedAddonsPrice;

  if (variant == null && food.variants.length > 0) {
    variant = food.variants[0].name;
    variantPrice = food.variants[0].price - food.price;
  }

  return ref.read(cartViewModelProvider.notifier).addItem(food, {
    quantity,
    specialInstructions,
    selectedVariant: variant,
    selectedVariantPrice: variantPrice,
    selectedAddons: addonsList,
    selectedAddonsPrice: addonsPrice,
    selectedAddonDetails,
  });
}

/// "+" on a dish already in the cart, like Zomato: a plain dish just goes up
/// by one; a dish with sizes or add-ons asks "Repeat last" (one more of the
/// latest line) or "I'll choose" (the picker, so a different size/add-ons
/// becomes its own cart line).
export async function addAnotherOfFood(food: FoodModel, { ref = defaultRef }: { ref?: ReaderRef } = {}): Promise<void> {
  const lines = ref.read(cartViewModelProvider).items.filter((l) => l.food.id === food.id);
  const last = lines[lines.length - 1];
  if (last == null) {
    await addFoodToCart(food, { ref });
    return;
  }
  const cart = ref.read(cartViewModelProvider.notifier);
  if (cart.refuseAdd(food.restaurantId)) return;
  // Cached by the first add, which waited for it.
  const addons = (ref.read(restaurantAddonsProvider(food.restaurantId)).value ?? []) as FoodAddon[];
  const customisable = food.variants.length > 0 || last.selectedAddons.length > 0 || addons.some((a) => a.appliesTo(food.id));
  if (!customisable) {
    cart.updateQuantity(last.id, last.quantity + 1);
    return;
  }
  const choice = await showModalBottomSheet<'repeat' | 'choose'>({
    isScrollControlled: true,
    backgroundColor: 'transparent',
    builder: (close) => <RepeatCustomisationSheet food={food} line={last} close={close} />,
  });
  if (choice === 'repeat') {
    // Re-read: the line may have changed while the sheet was open.
    const now = ref.read(cartViewModelProvider).items.find((l) => l.id === last.id);
    if (now != null) cart.updateQuantity(now.id, now.quantity + 1);
  } else if (choice === 'choose') {
    await addFoodToCart(food, { ref });
  }
}

/// "−" on a dish with several customisations takes one off the latest line.
export function removeOneOfFood(food: FoodModel, { ref = defaultRef }: { ref?: ReaderRef } = {}): void {
  const lines = ref.read(cartViewModelProvider).items.filter((l) => l.food.id === food.id);
  const last = lines[lines.length - 1];
  if (last != null) ref.read(cartViewModelProvider.notifier).updateQuantity(last.id, last.quantity - 1);
}

function RepeatCustomisationSheet({ food, line, close }: { food: FoodModel; line: CartItemModel; close: (r?: any) => void }) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const isDark = theme.isDark;
  const ink = isDark ? Colors.white : AppColors.textPrimaryLight;
  const muted = isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight;
  const detail = [
    ...(line.selectedVariant ? [line.selectedVariant] : []),
    ...line.selectedAddonDetails.map((a) => a.name),
  ].join(', ');
  return (
    <View
      style={{
        backgroundColor: isDark ? AppColors.surfaceDark : Colors.white,
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
        paddingHorizontal: 20,
        paddingTop: 20,
        paddingBottom: 20 + insets.bottom,
      }}
    >
      <Text style={{ fontSize: 13, fontWeight: '600', color: muted }}>{food.name}</Text>
      <Text style={{ fontSize: 18, fontWeight: '800', color: ink, marginTop: 2 }}>Repeat last used customisation?</Text>
      {detail.length > 0 && (
        <Text numberOfLines={2} style={{ fontSize: 13, color: muted, marginTop: 6 }}>
          {`${detail} • ${rupees(line.unitPrice)}`}
        </Text>
      )}
      <View style={{ flexDirection: 'row', columnGap: 12, marginTop: 20 }}>
        <Pressable
          onPress={() => close('choose')}
          style={{
            flex: 1,
            height: 48,
            borderRadius: 12,
            borderWidth: 1.5,
            borderColor: AppColors.primary,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ fontSize: 15, fontWeight: '700', color: AppColors.primary }}>I'll choose</Text>
        </Pressable>
        <Pressable
          onPress={() => close('repeat')}
          style={{ flex: 1, height: 48, borderRadius: 12, backgroundColor: AppColors.primary, alignItems: 'center', justifyContent: 'center' }}
        >
          <Text style={{ fontSize: 15, fontWeight: '700', color: Colors.white }}>Repeat last</Text>
        </Pressable>
      </View>
    </View>
  );
}
