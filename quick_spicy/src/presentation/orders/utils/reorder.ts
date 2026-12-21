import { read, type ReadFn } from '../../../core/state/riverpod';
import { ensureCartRestaurant } from '../../cart/utils/cart_restaurant_guard';
import { cartViewModelProvider } from '../../cart/viewmodels/cart_viewmodel';
import { CartItemModel } from '../../../data/models/cart_item_model';
import type { FoodModel } from '../../../data/models/food_model';
import type { FoodAddon } from '../../../data/models/food_variant';
import type { OrderModel } from '../../../data/models/order_model';
import { catalogRemoteDataSourceProvider, restaurantAddonsProvider } from '../../../di/catalog_providers';
import { AppSnackbar } from '../../common_widgets/app_snackbar';

/**
 * Rebuilds an order's items as cart lines, resolved against the
 * restaurant's CURRENT menu/add-on catalog rather than the order's own
 * (stale, id-less) display data — the backend rejects a placed order whose
 * `variantId` isn't a real catalog id, so reordering must look the chosen
 * variant/add-ons back up by name on the live menu to recover their ids.
 *
 * An item no longer on the menu, or whose size is gone, is left out (and the
 * customer told) rather than re-added at the receipt's price.
 */
export async function resolveReorderItems(order: OrderModel): Promise<CartItemModel[]> {
  let menu: FoodModel[] = [];
  let addons: FoodAddon[] = [];
  try {
    menu = await read(catalogRemoteDataSourceProvider).getRestaurantMenu(order.restaurantId);
  } catch {
    // ignored
  }
  try {
    addons = await read(restaurantAddonsProvider(order.restaurantId).future);
  } catch {
    // ignored
  }

  // Only dishes still on today's menu, at today's price. A deleted dish, or
  // one whose size is gone, is never swapped for something else or added at
  // the receipt's old price: it is left out and the customer is told.
  const skipped: string[] = [];
  const droppedAddons: string[] = [];
  const items: CartItemModel[] = [];
  for (const item of order.items) {
    const food = menu.find((f) => f.id === item.itemId) ?? null;
    const variant =
      food == null || (item.variants.length === 0 && item.variantId.length === 0)
        ? null
        : (food.variants.find((v) => (item.variantId.length > 0 && v.serverId === item.variantId) || v.name === item.variants[0]) ??
          null);
    if (food == null || (food.variants.length > 0 && variant == null)) {
      skipped.push(item.name);
      continue;
    }
    // By id first (the order keeps addonId), by name for older orders; only
    // add-ons this dish still offers.
    const selectedAddons: FoodAddon[] =
      item.addons.length === 0 && item.addonIds.length === 0
        ? []
        : addons
            .filter((a) => a.appliesTo(food.id) && (item.addonIds.includes(a.id) || item.addons.includes(a.name)))
            // As many as were ordered, at this size's price.
            .flatMap((a) => Array<FoodAddon>(Math.max(1, item.addonIds.filter((id) => id === a.id).length)).fill(a.forVariant(variant)));
    if (selectedAddons.length < Math.max(item.addons.length, item.addonIds.length)) droppedAddons.push(item.name);
    items.push(
      new CartItemModel({
        id: item.itemId,
        food,
        quantity: item.quantity,
        selectedVariant: variant?.name,
        selectedVariantPrice: variant == null ? 0.0 : variant.price - food.price,
        selectedAddons: selectedAddons.map((a) => a.id),
        selectedAddonsPrice: selectedAddons.reduce((sum, a) => sum + a.price, 0.0),
        selectedAddonDetails: selectedAddons,
      }),
    );
  }
  if (skipped.length > 0) {
    AppSnackbar.warning(
      items.length === 0
        ? 'None of these items can be ordered right now. Pick from the menu instead.'
        : `Not available any more: ${skipped.join(', ')}. Pick a choice from the menu for these.`,
    );
  }
  if (droppedAddons.length > 0 && items.length > 0) {
    AppSnackbar.warning(`Some add-ons are no longer offered for ${droppedAddons.join(', ')}.`);
  }
  return items;
}

/**
 * The orders list / order details / success screen "Reorder": the order's
 * dishes (size and add-ons included) into that restaurant's cart. True when
 * anything went in; the caller then opens the cart.
 */
export async function reorderIntoCart(order: OrderModel, ref: { read: ReadFn } = { read: read as ReadFn }): Promise<boolean> {
  // Asked now: from My Orders nothing has said yet whether it is open.
  await ref.read(catalogRemoteDataSourceProvider).getRestaurantById(order.restaurantId).catch(() => null);
  if (ref.read(cartViewModelProvider.notifier).refuseAdd(order.restaurantId)) return false;
  await ensureCartRestaurant(order.restaurantId, ref, order.restaurantName);
  const items = await resolveReorderItems(order);
  const cart = ref.read(cartViewModelProvider.notifier);
  for (const item of items) {
    cart.addItem(item.food, {
      quantity: item.quantity,
      selectedVariant: item.selectedVariant,
      selectedVariantPrice: item.selectedVariantPrice,
      selectedAddons: item.selectedAddons,
      selectedAddonsPrice: item.selectedAddonsPrice,
      selectedAddonDetails: item.selectedAddonDetails,
    });
  }
  if (items.length > 0) AppSnackbar.success(`${items.length === 1 ? 'Item' : `${items.length} items`} added to cart`);
  return items.length > 0;
}
