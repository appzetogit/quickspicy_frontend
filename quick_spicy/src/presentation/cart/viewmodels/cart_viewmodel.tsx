import React from 'react';
import { Pressable, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { v4 as uuidv4 } from 'uuid';

import { Notifier, NotifierProvider } from '../../../core/state/riverpod';
import { AppAnalytics } from '../../../platform/analytics/app_analytics';
import { orderRemoteDataSourceProvider } from '../../../di/order_providers';
import { authViewModelProvider } from '../../auth/viewmodels/auth_viewmodel';
import { CartItemModel } from '../../../data/models/cart_item_model';
import type { FoodModel } from '../../../data/models/food_model';
import type { FoodAddon } from '../../../data/models/food_variant';
import { showDialog } from '../../../ui/overlay';
import { Text } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';
import { useAppTheme } from '../../branding/app_theme';
import { Deliverability } from '../../../core/state/deliverability';
import { OpenStatus } from '../../../core/state/open_status';
import { AppSnackbar } from '../../common_widgets/app_snackbar';
import { UserLocation } from '../../home/viewmodels/user_location_provider';

/** A cart kept aside for another restaurant (multiple carts). */
export interface ParkedCart {
  readonly restaurantId: string;
  readonly items: CartItemModel[];
  readonly updatedAt: number;
}

export class CartState {
  /** The active cart: the one the cart screen and checkout work on. */
  readonly items: CartItemModel[];
  /** Carts at other restaurants, most recently used first. */
  readonly parked: ParkedCart[];
  /** Restaurant names by id, for cards that only have the dishes. */
  readonly names: Record<string, string>;

  constructor(p: { items?: CartItemModel[]; parked?: ParkedCart[]; names?: Record<string, string> } = {}) {
    this.items = p.items ?? [];
    this.parked = p.parked ?? [];
    this.names = p.names ?? {};
  }

  /// The restaurant of the active cart — `null` when it is empty. One cart
  /// holds one restaurant; other restaurants' carts wait in [parked].
  get restaurantId(): string | null {
    return this.items.length === 0 ? null : this.items[0].food.restaurantId;
  }

  get totalQuantity(): number {
    return this.items.reduce((sum, item) => sum + item.quantity, 0);
  }

  get subtotal(): number {
    return this.items.reduce((sum, item) => sum + item.totalPrice, 0);
  }

  // Sum of (original menu price - current price) across the cart — the
  // "you saved ₹X already" figure, driven by each FoodModel's real
  // originalPrice rather than a fabricated coupon amount.
  get totalSavings(): number {
    return this.items.reduce((sum, item) => {
      const original = item.food.originalPrice;
      if (original == null || original <= item.food.price) return sum;
      return sum + (original - item.food.price) * item.quantity;
    }, 0);
  }

  /// Fees and the payable total are server-owned — see
  /// POST /food/orders/calculate via CheckoutViewModel. The cart only knows
  /// the line-item subtotal, which is what the floating bar previews.
  get total(): number {
    return this.subtotal;
  }

  /** Every non-empty cart, the active one first. */
  get allCarts(): ParkedCart[] {
    const active = this.restaurantId == null ? [] : [{ restaurantId: this.restaurantId, items: this.items, updatedAt: Date.now() }];
    return [...active, ...this.parked.filter((c) => c.items.length > 0)];
  }

  copyWith(p: { items?: CartItemModel[]; parked?: ParkedCart[]; names?: Record<string, string> } = {}): CartState {
    return new CartState({ items: p.items ?? this.items, parked: p.parked ?? this.parked, names: p.names ?? this.names });
  }
}

/** Material 3 AlertDialog (icon + title + content + one TextButton). */
function LimitReachedDialog({ maxQuantity, close }: { maxQuantity: number; close: () => void }) {
  const theme = useAppTheme();
  return (
    <View style={{ alignItems: 'center' }}>
      <Icon name="info_outline_rounded" size={36} color={theme.colorScheme.secondary} />
      <View style={{ height: 16 }} />
      <Text style={[theme.textTheme.headlineSmall, { textAlign: 'center' }]}>Limit reached</Text>
      <View style={{ height: 16 }} />
      <Text
        style={{
          fontSize: 14,
          textAlign: 'center',
          color: theme.isDark ? '#CAC4D0' : '#49454F',
        }}
      >
        {`You can order at most ${maxQuantity} of one item, so you can't add ` +
          'more of this one. For a bigger order, please contact support.'}
      </Text>
      <View style={{ height: 24 }} />
      <View style={{ alignSelf: 'stretch', flexDirection: 'row', justifyContent: 'flex-end' }}>
        <Pressable onPress={close} style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
          <Text style={{ fontSize: 16, fontWeight: '600', letterSpacing: 0.5, color: theme.colorScheme.primary }}>OK</Text>
        </Pressable>
      </View>
    </View>
  );
}

export class CartViewModel extends Notifier<CartState> {
  private static readonly storageKey = 'local_user_cart_items_v1';
  private static readonly parkedKey = 'local_user_parked_carts_v1';
  /** The active cart's restaurant before it emptied, so the server deletes that cart and no other. */
  private lastRestaurantId: string | null = null;
  private readonly initialItems: CartItemModel[] | undefined;
  private readonly syncEnabled: boolean;

  constructor(opts: { initialItems?: CartItemModel[] | null; syncEnabled?: boolean } = {}) {
    super();
    this.initialItems = opts.initialItems ?? undefined;
    this.syncEnabled = opts.syncEnabled ?? true;
  }

  build(): CartState {
    void Promise.resolve().then(() => this.loadFromLocal());
    // The server keeps carts per user; this phone-local copy must not follow
    // the device into the next account (QA #227). Signing out, or a different
    // account signing in, wipes it locally without touching the server's cart.
    this.ref.listen(authViewModelProvider, (previous, next) => {
      const was = previous?.value?.id ?? null;
      if (was != null && was !== (next.value?.id ?? null)) this.wipeLocal();
    });
    this.ref
      .read(orderRemoteDataSourceProvider)
      .getMaxItemQuantity()
      .then(
        (v: number) => {
          this.maxQuantity = v;
        },
        () => {},
      );
    return new CartState({ items: this.initialItems ?? [] });
  }

  private async loadFromLocal(): Promise<void> {
    try {
      const raw = await AsyncStorage.getItem(CartViewModel.storageKey);
      if (raw != null && raw.length > 0) {
        const list = JSON.parse(raw) as unknown[];
        const items = list
          .filter((e): e is Record<string, any> => e != null && typeof e === 'object' && !Array.isArray(e))
          .map((e) => CartItemModel.fromJson(e));
        if (items.length > 0 && this.state.items.length === 0) {
          this.state = this.state.copyWith({ items });
        }
      }
      const saved = JSON.parse((await AsyncStorage.getItem(CartViewModel.parkedKey)) ?? '{}');
      const parked: ParkedCart[] = (Array.isArray(saved?.parked) ? saved.parked : [])
        .map((c: any) => ({
          restaurantId: `${c?.restaurantId ?? ''}`,
          updatedAt: Number(c?.updatedAt) || 0,
          items: (Array.isArray(c?.items) ? c.items : []).map((e: any) => CartItemModel.fromJson(e)),
        }))
        .filter((c: ParkedCart) => c.restaurantId.length > 0 && c.items.length > 0 && c.restaurantId !== this.state.restaurantId);
      const names = saved?.names != null && typeof saved.names === 'object' ? saved.names : {};
      this.state = this.state.copyWith({ parked, names: { ...names, ...this.state.names } });
    } catch {
      // ignore
    }
  }

  private async persistToLocal(): Promise<void> {
    try {
      if (this.state.items.length === 0) {
        await AsyncStorage.removeItem(CartViewModel.storageKey);
      } else {
        const jsonList = this.state.items.map((i) => i.toJson());
        await AsyncStorage.setItem(CartViewModel.storageKey, JSON.stringify(jsonList));
      }
      await AsyncStorage.setItem(
        CartViewModel.parkedKey,
        JSON.stringify({
          names: this.state.names,
          parked: this.state.parked.map((c) => ({ ...c, items: c.items.map((i) => i.toJson()) })),
        }),
      );
    } catch {
      // ignore
    }
  }

  /// Most of one dish a single cart line may hold: the admin's
  /// `maxItemQuantity` from fee settings, 50 until that arrives.
  private maxQuantity = 50;
  private limitDialogOpen = false;

  /// [wanted] limited to [maxQuantity]; explains why when it had to cut it.
  private capped(wanted: number): number {
    if (wanted <= this.maxQuantity) return wanted;
    this.showLimitReached();
    return this.maxQuantity;
  }

  private showLimitReached() {
    if (this.limitDialogOpen) return;
    this.limitDialogOpen = true;
    const max = this.maxQuantity;
    void showDialog<void>({
      builder: (close) => <LimitReachedDialog maxQuantity={max} close={() => close()} />,
    }).finally(() => {
      this.limitDialogOpen = false;
    });
  }

  /**
   * True, with the server's reason shown, when [restaurantId] is not taking
   * orders now or cannot deliver to the current address. Asked before anything is added or the cart is switched.
   */
  refuseAdd(restaurantId: string): boolean {
    const reason =
      OpenStatus.closedReason(restaurantId) ?? Deliverability.reasonFor(restaurantId, UserLocation.discoveryPoint);
    if (reason == null) return false;
    AppSnackbar.warning(reason, { duration: 3500 });
    return true;
  }

  /** Adds to the active cart. False when it was refused, so callers never say "added". */
  addItem(
    food: FoodModel,
    {
      quantity = 1,
      specialInstructions,
      selectedVariant,
      selectedVariantPrice = 0.0,
      selectedAddons = [],
      selectedAddonsPrice = 0.0,
      selectedAddonDetails = [],
    }: {
      quantity?: number;
      specialInstructions?: string | null;
      selectedVariant?: string | null;
      selectedVariantPrice?: number;
      selectedAddons?: string[];
      selectedAddonsPrice?: number;
      selectedAddonDetails?: FoodAddon[];
    } = {},
  ): boolean {
    // Closed, or too far to deliver to the current address: say so instead of letting the
    // customer fill a cart that checkout would refuse.
    if (this.refuseAdd(food.restaurantId)) return false;
    void AppAnalytics.addToCart({ id: food.id, name: food.name, price: food.price, quantity });
    // If the food item has variants and no variant was explicitly selected,
    // default to the first size variant so backend variant validation passes.
    const noVariant = selectedVariant == null || selectedVariant.length === 0;
    const effectiveVariant = noVariant && food.variants.length > 0 ? food.variants[0].name : (selectedVariant ?? null);
    const effectiveVariantPrice =
      noVariant && food.variants.length > 0 ? food.variants[0].price - food.price : selectedVariantPrice;

    // Lines merge only when the dish AND the chosen variant/add-ons match, so
    // a large pizza with cheese stays separate from a plain regular one.
    const existingIndex = this.state.items.findIndex(
      (item) =>
        item.food.id === food.id &&
        (item.selectedVariant ?? null) === effectiveVariant &&
        this.sameAddons(item.selectedAddons, selectedAddons),
    );

    if (existingIndex >= 0) {
      // Update existing
      const currentItem = this.state.items[existingIndex];
      const updatedItem = currentItem.copyWith({
        quantity: this.capped(currentItem.quantity + quantity),
        specialInstructions: specialInstructions ?? currentItem.specialInstructions,
        selectedAddonDetails: selectedAddonDetails.length > 0 ? selectedAddonDetails : currentItem.selectedAddonDetails,
      });
      const newItems = [...this.state.items];
      newItems[existingIndex] = updatedItem;
      this.state = this.state.copyWith({ items: newItems });
      this.syncToServer();
    } else {
      // Add new
      const newItem = new CartItemModel({
        id: uuidv4(),
        food,
        quantity: this.capped(quantity),
        specialInstructions: specialInstructions ?? null,
        selectedVariant: effectiveVariant,
        selectedVariantPrice: effectiveVariantPrice,
        selectedAddons,
        selectedAddonsPrice,
        selectedAddonDetails,
      });
      this.state = this.state.copyWith({ items: [...this.state.items, newItem] });
      this.syncToServer();
    }
    return true;
  }

  /// Re-customizes an existing cart line in place — used when the user reopens
  /// a line already in the cart and changes its variant/add-ons, instead of
  /// [addItem]'s "same dish, different config = new line" merge rule.
  ///
  /// If the new configuration happens to match another existing line, the two
  /// are merged (quantities summed) so the cart never shows the same dish +
  /// variant + add-on combination twice.
  updateItem(
    cartItemId: string,
    {
      food,
      selectedVariant,
      selectedVariantPrice = 0.0,
      selectedAddons = [],
      selectedAddonsPrice = 0.0,
      selectedAddonDetails = [],
      specialInstructions,
    }: {
      food: FoodModel;
      selectedVariant?: string | null;
      selectedVariantPrice?: number;
      selectedAddons?: string[];
      selectedAddonsPrice?: number;
      selectedAddonDetails?: FoodAddon[];
      specialInstructions?: string | null;
    },
  ) {
    const index = this.state.items.findIndex((item) => item.id === cartItemId);
    if (index < 0) return;
    const current = this.state.items[index];
    const variant = selectedVariant ?? null;

    const mergeIndex = this.state.items.findIndex(
      (item) =>
        item.id !== cartItemId &&
        item.food.id === food.id &&
        (item.selectedVariant ?? null) === variant &&
        this.sameAddons(item.selectedAddons, selectedAddons),
    );

    const newItems = [...this.state.items];
    if (mergeIndex >= 0) {
      const target = newItems[mergeIndex];
      newItems[mergeIndex] = target.copyWith({
        quantity: this.capped(target.quantity + current.quantity),
        selectedAddonDetails: selectedAddonDetails.length > 0 ? selectedAddonDetails : target.selectedAddonDetails,
      });
      newItems.splice(index, 1);
    } else {
      newItems[index] = new CartItemModel({
        id: cartItemId,
        food,
        quantity: current.quantity,
        selectedVariant: variant,
        selectedVariantPrice,
        selectedAddons,
        selectedAddonsPrice,
        selectedAddonDetails,
        specialInstructions: specialInstructions ?? current.specialInstructions,
      });
    }
    this.state = this.state.copyWith({ items: newItems });
    this.syncToServer();
  }

  /// Order-insensitive add-on comparison, so selection order never splits a line.
  private sameAddons(a: string[], b: string[]): boolean {
    if (a.length !== b.length) return false;
    const x = [...a].sort();
    const y = [...b].sort();
    for (let i = 0; i < x.length; i++) {
      if (x[i] !== y[i]) return false;
    }
    return true;
  }

  removeItem(cartItemId: string) {
    this.state = this.state.copyWith({
      items: this.state.items.filter((item) => item.id !== cartItemId),
    });
    this.syncToServer();
  }

  updateQuantity(cartItemId: string, newQuantity: number) {
    if (newQuantity <= 0) {
      this.removeItem(cartItemId);
      return;
    }

    const capped = this.capped(newQuantity);
    const newItems = this.state.items.map((item) => {
      if (item.id === cartItemId) {
        return item.copyWith({ quantity: capped });
      }
      return item;
    });

    this.state = this.state.copyWith({ items: newItems });

    this.syncToServer();
  }

  /** Drops every cart on this phone; no server sync (that cart belongs to the old account). */
  private wipeLocal() {
    this.lastRestaurantId = null;
    this.state = new CartState();
    void this.persistToLocal();
  }

  /** Empties the active cart only; carts at other restaurants are kept. */
  clearCart() {
    this.state = this.state.copyWith({ items: [] });
    this.syncToServer();
  }

  /// Makes [restaurantId]'s cart the active one. The current cart is parked,
  /// never replaced, so each restaurant keeps its own cart.
  activate(restaurantId: string) {
    const current = this.state.restaurantId;
    if (current === restaurantId) return;
    const target = this.state.parked.find((c) => c.restaurantId === restaurantId);
    let parked = this.state.parked.filter((c) => c.restaurantId !== restaurantId);
    if (current != null) parked = [{ restaurantId: current, items: this.state.items, updatedAt: Date.now() }, ...parked];
    this.lastRestaurantId = restaurantId;
    this.state = this.state.copyWith({ items: target?.items ?? [], parked });
    void this.persistToLocal();
  }

  /** Deletes one restaurant's whole cart, active or parked. */
  removeCart(restaurantId: string) {
    if (this.state.restaurantId === restaurantId) {
      this.clearCart();
      return;
    }
    this.state = this.state.copyWith({ parked: this.state.parked.filter((c) => c.restaurantId !== restaurantId) });
    void this.persistToLocal();
    if (this.syncEnabled && this.ref.read(authViewModelProvider).value != null) {
      void Promise.resolve(this.ref.read(orderRemoteDataSourceProvider).syncCart({ items: [], restaurantId })).catch(() => {});
    }
  }

  /** Remembers a restaurant's name for the floating cart cards. */
  noteRestaurant(restaurantId: string, name: string) {
    if (restaurantId.length === 0 || name.length === 0 || this.state.names[restaurantId] === name) return;
    this.state = this.state.copyWith({ names: { ...this.state.names, [restaurantId]: name } });
    void this.persistToLocal();
  }

  /// Pushes the cart to `PUT /food/user/cart` for cross-device continuity.
  ///
  /// Best-effort and fire-and-forget: checkout sends its own cart to
  /// `/calculate`, so a failed sync must never block the user. No-op for guests.
  private syncToServer() {
    if (this.state.restaurantId != null) this.lastRestaurantId = this.state.restaurantId;
    void this.persistToLocal();
    if (!this.syncEnabled) return;
    if (this.ref.read(authViewModelProvider).value == null) return;
    const items = this.state.items;
    // An emptied cart names its restaurant: without it the server deletes the
    // most recently updated cart, which may be another restaurant's.
    const restaurantId = this.state.restaurantId ?? this.lastRestaurantId;
    if (restaurantId == null) return;
    this.lastRestaurantId = restaurantId;
    void Promise.resolve(
      this.ref.read(orderRemoteDataSourceProvider).syncCart({ items, restaurantId }),
    ).catch(() => {});
  }
}

export const cartViewModelProvider = NotifierProvider<CartViewModel, CartState>(() => new CartViewModel());
