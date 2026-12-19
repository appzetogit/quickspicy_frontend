import React, { useRef } from 'react';
import { FlatList, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SkeletonOrderList } from '../../common_widgets/skeleton_loading';
import { ApiPaths } from '../../../core/config/api_config';
import { FutureProvider, useProviderRef, useWatch } from '../../../core/state/riverpod';
import { Haptics } from '../../../core/utils/haptics';
import type { FoodModel } from '../../../data/models/food_model';
import { apiClientProvider } from '../../../di/network_providers';
import { Icon } from '../../../ui/Icon';
import { Text } from '../../../ui/Text';
import { router } from '../../../ui/router';
import { AppColors, Colors, usePalette, withAlpha } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import { authViewModelProvider } from '../../auth/viewmodels/auth_viewmodel';
import { addFoodToCart } from '../../cart/utils/cart_restaurant_guard';
import { cartViewModelProvider } from '../../cart/viewmodels/cart_viewmodel';
import { FloatingViewCartBar } from '../../cart/widgets/floating_view_cart_bar';
import { useAppRefreshControl } from '../../common_widgets/app_refresh_indicator';
import { AppSnackbar } from '../../common_widgets/app_snackbar';
import { ImageCategory, SmartImage } from '../../common_widgets/smart_image';
import { UserLocation } from '../../home/viewmodels/user_location_provider';
import { backOr } from '../../navigation/back_navigation';
import { RouteNames } from '../../navigation/route_names';
import { restaurantMenuProvider } from '../../restaurant/viewmodels/restaurant_detail_viewmodel';
import { FoodDetailSheet } from '../../restaurant/widgets/food_detail_sheet';

/** One dish from `GET /food/user/reorder` (server shape; prices are today's). */
interface ReorderItem {
  foodId: string;
  name: string;
  image: string;
  description: string;
  price: number | null;
  priceIsFrom: boolean;
  foodType: string;
  isAvailable: boolean;
  unavailableMessage: string | null;
  canAdd: boolean;
  blockedReason: string | null;
  hasVariants: boolean;
  lastVariant: { id: string; name: string; stillExists: boolean } | null;
  needsVariantChoice: boolean;
  hasAddons: boolean;
  timesOrdered?: number;
}

interface ReorderStore {
  restaurant: {
    id: string;
    name: string;
    image: string;
    rating: number;
    totalRatings?: number;
    ordersCount?: number;
    deliveryTime: string;
    distanceKm: number | null;
    isOpen: boolean;
    closedMessage: string | null;
    isDeliverable: boolean;
  };
  items: ReorderItem[];
}

/** The customer's delivered orders grouped by store, most recent store first. */
export const reorderStoresProvider = FutureProvider<ReorderStore[]>(async (ref) => {
  // Per account: another customer signing in must not see this list.
  ref.watch(authViewModelProvider.select((s) => s.value?.id ?? null));
  const here = UserLocation.discoveryPoint;
  const data = await ref.watch(apiClientProvider).get<Record<string, any>>(ApiPaths.reorder, {
    query: { lat: here?.lat, lng: here?.lng, limit: 30 },
  });
  return Array.isArray(data?.['stores']) ? (data['stores'] as ReorderStore[]) : [];
});

/** Dish card size: two and a bit visible, so the row reads as scrollable. */
const CARD_W = 168;
const IMG_H = 112;

export function ReorderScreen() {
  const theme = useAppTheme();
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const ref = useProviderRef();
  const isDark = theme.isDark;
  const storesAsync = useWatch(reorderStoresProvider);
  const hasCart = useWatch(cartViewModelProvider).items.length > 0;
  const refresh = useAppRefreshControl(async () => {
    ref.invalidate(reorderStoresProvider);
    await ref.read(reorderStoresProvider.future).catch(() => {});
  });

  const ink = isDark ? Colors.white : AppColors.textPrimaryLight;
  const muted = isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight;

  // One tap at a time: a quick double tap must not add the dish twice.
  const busy = useRef(false);

  /** Today's menu entry for the dish; never a substitute when it is gone. */
  const liveFood = async (store: ReorderStore, item: ReorderItem): Promise<FoodModel | null> => {
    const menu = await ref.read(restaurantMenuProvider(store.restaurant.id).future).catch(() => [] as FoodModel[]);
    const food = menu.find((f) => f.id === item.foodId) ?? null;
    if (food == null) AppSnackbar.warning(`${item.name} is not on the menu right now.`);
    return food;
  };

  /**
   * ADD: the previous choice straight in when it still exists and there is
   * nothing else to pick; otherwise the dish's options first.
   */
  const onAdd = async (store: ReorderStore, item: ReorderItem, viewOnly = false) => {
    if (busy.current) return;
    if (!item.canAdd) {
      AppSnackbar.warning(blockedText(store, item));
      return;
    }
    busy.current = true;
    try {
      Haptics.light();
      const food = await liveFood(store, item);
      if (food == null) return;
      ref.read(cartViewModelProvider.notifier).noteRestaurant(store.restaurant.id, store.restaurant.name);

      const last = item.lastVariant;
      const variant = last != null && !item.needsVariantChoice ? food.variants.find((v) => v.id === last.id || v.name === last.name) : undefined;
      const before = ref.read(cartViewModelProvider).totalQuantity;

      if (viewOnly && food.variants.length === 0) {
        // Details (and add-ons) in the dish sheet.
        await FoodDetailSheet.show(food);
      } else if (!viewOnly && variant != null && !item.hasAddons) {
        await addFoodToCart(food, {
          selectedVariant: variant.name,
          selectedVariantPrice: variant.price - food.price,
          fromBottomSheet: true,
        });
      } else if (!viewOnly && !item.hasVariants && !item.hasAddons) {
        await addFoodToCart(food, { fromBottomSheet: true });
      } else {
        // Sizes and/or add-ons to choose (or the old size is gone): pick first.
        await addFoodToCart(food);
      }
      if (ref.read(cartViewModelProvider).totalQuantity > before) AppSnackbar.success(`${item.name} added to cart`);
    } finally {
      busy.current = false;
    }
  };

  const header = (
    <View style={{ paddingTop: insets.top, backgroundColor: isDark ? AppColors.surfaceDark : Colors.white }}>
      <View style={{ height: 56, flexDirection: 'row', alignItems: 'center' }}>
        <Pressable onPress={() => backOr()} hitSlop={6} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="arrow_back_rounded" color={ink} size={24} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 17, fontWeight: '700', color: ink }}>Reorder</Text>
          <Text style={{ fontSize: 12, color: muted, marginTop: 1 }}>Your dishes from past orders, at today's prices</Text>
        </View>
      </View>
    </View>
  );

  const message = (icon: string, title: string, body: string) => (
    <ScrollView refreshControl={refresh as any} contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 32 }}>
      <Icon name={icon} size={48} color={muted} />
      <View style={{ height: 12 }} />
      <Text style={{ fontSize: 16, fontWeight: '700', color: ink, textAlign: 'center' }}>{title}</Text>
      <View style={{ height: 6 }} />
      <Text style={{ fontSize: 13, color: muted, textAlign: 'center' }}>{body}</Text>
    </ScrollView>
  );

  return (
    <View style={{ flex: 1, backgroundColor: isDark ? AppColors.backgroundDark : palette.bg(AppColors.backgroundLight) }}>
      {header}
      <View style={{ flex: 1 }}>
        {storesAsync.when({
          loading: () => (
            <View style={{ flex: 1, padding: 16 }}>
              <SkeletonOrderList count={4} />
            </View>
          ),
          error: () => message('wifi_off_rounded', "Couldn't load your past orders", 'Pull down to try again.'),
          data: (stores) =>
            stores.length === 0
              ? message('receipt_long_outlined', 'Nothing to reorder yet', 'Dishes from your delivered orders will show up here.')
              : (
                <FlatList
                  data={stores}
                  refreshControl={refresh as any}
                  keyExtractor={(s) => s.restaurant.id}
                  contentContainerStyle={{ paddingVertical: 12, paddingBottom: hasCart ? 110 : 24 }}
                  renderItem={({ item: store }) => (
                    <StoreCard store={store} ink={ink} muted={muted} isDark={isDark} onAdd={onAdd} />
                  )}
                />
              ),
        })}
        {hasCart && <FloatingViewCartBar onTap={() => void router.push(RouteNames.cart)} bottomOffset={insets.bottom + 16} />}
      </View>
    </View>
  );
}

function blockedText(store: ReorderStore, item: ReorderItem): string {
  if (!item.isAvailable) return item.unavailableMessage ?? `${item.name} is not available right now.`;
  if (item.blockedReason === 'store_closed') return store.restaurant.closedMessage ?? `${store.restaurant.name} is closed right now.`;
  if (item.blockedReason === 'not_deliverable') return `${store.restaurant.name} doesn't deliver to your address.`;
  return `${item.name} can't be added right now.`;
}

function StoreCard({
  store,
  ink,
  muted,
  isDark,
  onAdd,
}: {
  store: ReorderStore;
  ink: string;
  muted: string;
  isDark: boolean;
  onAdd: (store: ReorderStore, item: ReorderItem, viewOnly?: boolean) => Promise<void>;
}) {
  const r = store.restaurant;
  const status = !r.isOpen ? (r.closedMessage ?? 'Closed now') : !r.isDeliverable ? "Doesn't deliver to your address" : null;
  const time = r.deliveryTime ? (/^\d+$/.test(r.deliveryTime.trim()) ? `${r.deliveryTime.trim()} mins` : r.deliveryTime) : null;
  // Under 0.1 km reads as "0.0 km": better left out.
  const km = r.distanceKm != null && Number(r.distanceKm) >= 0.1 ? `${Number(r.distanceKm).toFixed(1)} km` : null;
  const meta = [time, km].filter(Boolean).join(' · ');
  const orders = Number(r.ordersCount) || 0;
  const rating = Number(r.rating) || 0;

  return (
    <View
      style={{
        marginHorizontal: 16,
        marginBottom: 16,
        paddingTop: 14,
        paddingBottom: 14,
        borderRadius: 20,
        backgroundColor: isDark ? AppColors.surfaceDark : Colors.white,
        borderWidth: 1,
        borderColor: isDark ? AppColors.borderDark : '#EEF0F3',
        shadowColor: '#000',
        shadowOpacity: 0.06,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 4 },
        elevation: 2,
      }}
    >
      <Pressable
        onPress={() => void router.push(`${RouteNames.restaurantDetail}/${r.id}`)}
        style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14 }}
      >
        <View style={{ width: 52, height: 52, borderRadius: 14, overflow: 'hidden', backgroundColor: '#F3F4F6' }}>
          <SmartImage url={r.image} category={ImageCategory.restaurant} width={52} height={52} />
        </View>
        <View style={{ width: 12 }} />
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={{ fontSize: 16, fontWeight: '700', color: ink }}>
            {r.name}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4 }}>
            {rating > 0 && (
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingHorizontal: 6,
                  paddingVertical: 2,
                  borderRadius: 6,
                  backgroundColor: '#15803D',
                  marginRight: 8,
                }}
              >
                <Icon name="star_rounded" size={11} color={Colors.white} />
                <View style={{ width: 2 }} />
                <Text style={{ fontSize: 11, fontWeight: '700', color: Colors.white }}>{rating.toFixed(1)}</Text>
              </View>
            )}
            {meta.length > 0 && (
              <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: 12.5, color: muted, fontWeight: '500' }}>
                {meta}
              </Text>
            )}
          </View>
          {orders > 0 && (
            <Text style={{ fontSize: 11.5, color: muted, marginTop: 3 }}>
              {`Ordered ${orders} time${orders === 1 ? '' : 's'}`}
            </Text>
          )}
        </View>
        <View
          style={{
            width: 32,
            height: 32,
            borderRadius: 16,
            backgroundColor: withAlpha(AppColors.primary, 0.1),
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="chevron_right_rounded" size={20} color={AppColors.primary} />
        </View>
      </Pressable>

      {status != null && (
        <View
          style={{
            marginHorizontal: 14,
            marginTop: 12,
            paddingHorizontal: 10,
            paddingVertical: 7,
            borderRadius: 10,
            backgroundColor: withAlpha('#DC2626', 0.08),
            flexDirection: 'row',
            alignItems: 'center',
          }}
        >
          <Icon name="schedule_rounded" size={14} color="#DC2626" />
          <View style={{ width: 6 }} />
          <Text style={{ flex: 1, fontSize: 12, fontWeight: '600', color: '#DC2626' }}>{status}</Text>
        </View>
      )}

      <View style={{ height: 1, marginHorizontal: 14, marginTop: 14, backgroundColor: isDark ? AppColors.borderDark : '#F1F2F4' }} />
      <Text style={{ marginHorizontal: 14, marginTop: 12, fontSize: 12, fontWeight: '700', letterSpacing: 0.6, color: muted }}>
        YOU ORDERED
      </Text>

      {/* Scrolls sideways on its own, independent of the store list. */}
      <FlatList
        horizontal
        nestedScrollEnabled
        data={store.items}
        keyExtractor={(i, idx) => `${i.foodId}_${idx}`}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 14, paddingTop: 10, columnGap: 12 }}
        renderItem={({ item }) => <ItemCard store={store} item={item} ink={ink} muted={muted} isDark={isDark} onAdd={onAdd} />}
      />
    </View>
  );
}

function ItemCard({
  store,
  item,
  ink,
  muted,
  isDark,
  onAdd,
}: {
  store: ReorderStore;
  item: ReorderItem;
  ink: string;
  muted: string;
  isDark: boolean;
  onAdd: (store: ReorderStore, item: ReorderItem, viewOnly?: boolean) => Promise<void>;
}) {
  const dot = item.foodType === 'Veg' ? '#16A34A' : item.foodType === 'Egg' ? '#D97706' : '#DC2626';
  const variantLine = item.needsVariantChoice
    ? 'Choose an option'
    : item.lastVariant != null && !item.lastVariant.stillExists && !item.hasVariants
      ? 'Previous option no longer offered'
      : (item.lastVariant?.name ?? null);
  const price = item.price == null ? null : `${item.priceIsFrom ? 'from ' : ''}₹${Math.round(item.price)}`;
  const times = Number(item.timesOrdered) || 0;
  const usable = item.isAvailable && item.canAdd;

  return (
    <Pressable
      onPress={() => (usable ? void onAdd(store, item, true) : AppSnackbar.warning(blockedText(store, item)))}
      style={({ pressed }) => ({
        width: CARD_W,
        borderRadius: 16,
        backgroundColor: isDark ? AppColors.cardDark : Colors.white,
        borderWidth: 1,
        borderColor: isDark ? AppColors.borderDark : '#ECEEF1',
        overflow: 'hidden',
        opacity: item.isAvailable ? (pressed ? 0.9 : 1) : 0.6,
      })}
    >
      <View style={{ width: CARD_W, height: IMG_H, backgroundColor: isDark ? AppColors.surfaceDark : '#F3F4F6' }}>
        <SmartImage url={item.image} category={ImageCategory.food} width={CARD_W} height={IMG_H} />
        {/* Diet mark on a white chip so it reads on any photo. */}
        <View
          style={{
            position: 'absolute',
            top: 8,
            left: 8,
            width: 20,
            height: 20,
            borderRadius: 5,
            backgroundColor: Colors.white,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <View style={{ width: 12, height: 12, borderWidth: 1.2, borderColor: dot, borderRadius: 2, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: 5, height: 5, borderRadius: 2.5, backgroundColor: dot }} />
          </View>
        </View>
        {times > 1 && (
          <View
            style={{
              position: 'absolute',
              bottom: 8,
              left: 8,
              paddingHorizontal: 7,
              paddingVertical: 2,
              borderRadius: 8,
              backgroundColor: 'rgba(0,0,0,0.65)',
            }}
          >
            <Text style={{ fontSize: 10.5, fontWeight: '700', color: Colors.white }}>{`Ordered ${times}×`}</Text>
          </View>
        )}
      </View>

      <View style={{ padding: 10, flex: 1 }}>
        <Text numberOfLines={2} style={{ fontSize: 13.5, lineHeight: 18, fontWeight: '700', color: ink, minHeight: 36 }}>
          {item.name}
        </Text>
        {variantLine != null ? (
          <View
            style={{
              alignSelf: 'flex-start',
              marginTop: 4,
              paddingHorizontal: 7,
              paddingVertical: 2,
              borderRadius: 6,
              backgroundColor: withAlpha(AppColors.primary, 0.08),
            }}
          >
            <Text numberOfLines={1} style={{ fontSize: 11, fontWeight: '600', color: AppColors.primary }}>
              {variantLine}
            </Text>
          </View>
        ) : item.description.length > 0 ? (
          <Text numberOfLines={1} style={{ fontSize: 11.5, color: muted, marginTop: 4 }}>
            {item.description}
          </Text>
        ) : null}

        <View style={{ flex: 1, minHeight: 10 }} />
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text style={{ flex: 1, fontSize: 14.5, fontWeight: '800', color: ink }}>{price ?? ''}</Text>
          {item.canAdd ? (
            <Pressable
              onPress={() => void onAdd(store, item)}
              hitSlop={8}
              style={({ pressed }) => ({
                height: 32,
                minWidth: 64,
                paddingHorizontal: 12,
                borderRadius: 9,
                borderWidth: 1.2,
                borderColor: AppColors.primary,
                backgroundColor: pressed ? withAlpha(AppColors.primary, 0.12) : Colors.white,
                alignItems: 'center',
                justifyContent: 'center',
                flexDirection: 'row',
                shadowColor: AppColors.primary,
                shadowOpacity: 0.15,
                shadowRadius: 4,
                shadowOffset: { width: 0, height: 2 },
                elevation: 2,
              })}
            >
              <Text style={{ fontSize: 13, fontWeight: '800', color: AppColors.primary }}>ADD</Text>
              <Text style={{ fontSize: 13, fontWeight: '800', color: AppColors.primary, marginLeft: 3 }}>+</Text>
            </Pressable>
          ) : (
            <Text numberOfLines={2} style={{ maxWidth: 84, textAlign: 'right', fontSize: 10.5, fontWeight: '700', color: '#DC2626' }}>
              {!item.isAvailable ? (item.unavailableMessage ?? 'Unavailable') : 'Unavailable now'}
            </Text>
          )}
        </View>
      </View>
    </Pressable>
  );
}
