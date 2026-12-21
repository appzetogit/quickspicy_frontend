import React from 'react';
import { Pressable, ScrollView, View, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { read, useWatch } from '../../../core/state/riverpod';
import { Haptics } from '../../../core/utils/haptics';
import { showDialog, showModalBottomSheet } from '../../../ui/overlay';
import { router } from '../../../ui/router';
import { Icon } from '../../../ui/Icon';
import { Text } from '../../../ui/Text';
import { AppColors, Colors, usePalette, withAlpha } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import { ImageCategory, SmartImage } from '../../common_widgets/smart_image';
import { RouteNames } from '../../navigation/route_names';
import { cartViewModelProvider, type ParkedCart } from '../viewmodels/cart_viewmodel';

/**
 * Floating carts on Home: the most recent cart as one compact bar (dish photo,
 * restaurant, View Menu, View Cart with the item count, remove). With more
 * than one cart an "All (N)" tab on top opens the "Your Carts" sheet.
 */
export function FloatingCartsDock({ bottom, onHeight }: { bottom: number; onHeight?: (h: number) => void }) {
  const cart = useWatch(cartViewModelProvider);
  const carts = cart.allCarts;
  if (carts.length === 0) return null;
  const first = carts[0];

  return (
    <View
      pointerEvents="box-none"
      onLayout={(e: LayoutChangeEvent) => onHeight?.(e.nativeEvent.layout.height)}
      style={{ position: 'absolute', left: 12, right: 12, bottom }}
    >
      {carts.length > 1 && (
        <Pressable
          onPress={() => {
            Haptics.light();
            void showAllCarts();
          }}
          hitSlop={8}
          accessibilityLabel={`Show all ${carts.length} carts`}
          style={{
            alignSelf: 'center',
            marginBottom: -6,
            zIndex: 1,
            paddingHorizontal: 12,
            paddingTop: 2,
            paddingBottom: 6,
            borderTopLeftRadius: 12,
            borderTopRightRadius: 12,
            backgroundColor: Colors.white,
            flexDirection: 'row',
            alignItems: 'center',
            shadowColor: '#000',
            shadowOpacity: 0.12,
            shadowRadius: 6,
            shadowOffset: { width: 0, height: -2 },
            elevation: 6,
          }}
        >
          <Text style={{ fontSize: 12, lineHeight: 16, fontWeight: '600', color: AppColors.primary }}>{`All (${carts.length})`}</Text>
          <Icon name="keyboard_arrow_up_rounded" size={16} color={AppColors.primary} />
        </Pressable>
      )}
      <CartBar cart={first} name={cart.names[first.restaurantId] ?? 'Restaurant'} floating />
    </View>
  );
}

/** The "Your Carts (N)" sheet: every cart, Clear all. */
function showAllCarts() {
  return showModalBottomSheet<void>({
    isScrollControlled: true,
    backgroundColor: 'transparent',
    borderRadius: 0,
    builder: (close) => <AllCartsSheet close={() => close()} />,
  });
}

function AllCartsSheet({ close }: { close: () => void }) {
  const cart = useWatch(cartViewModelProvider);
  const insets = useSafeAreaInsets();
  const palette = usePalette();
  const isDark = useAppTheme().isDark;
  const carts = cart.allCarts;

  // The last cart removed: nothing left to show.
  React.useEffect(() => {
    if (carts.length === 0) close();
  }, [carts.length, close]);

  const clearAll = async () => {
    Haptics.light();
    const ok = await confirm('Clear all carts?', `All ${carts.length} carts will be removed.`, 'Clear all');
    if (ok) for (const c of carts) read(cartViewModelProvider.notifier).removeCart(c.restaurantId);
  };

  return (
    <View>
      <Pressable
        onPress={close}
        accessibilityLabel="Close"
        style={{
          alignSelf: 'center',
          width: 40,
          height: 40,
          borderRadius: 20,
          marginBottom: 12,
          backgroundColor: 'rgba(30,30,30,0.85)',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name="close_rounded" size={22} color={Colors.white} />
      </Pressable>
      <View
        style={{
          borderTopLeftRadius: 24,
          borderTopRightRadius: 24,
          backgroundColor: isDark ? AppColors.backgroundDark : palette.bg('#F4F5F7'),
          paddingTop: 20,
          paddingBottom: 16 + insets.bottom,
          maxHeight: 560,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, marginBottom: 14 }}>
          <Text style={{ flex: 1, fontSize: 17, lineHeight: 22, fontWeight: '700', color: isDark ? Colors.white : AppColors.textPrimaryLight }}>
            {`Your Carts (${carts.length})`}
          </Text>
          <Pressable onPress={() => void clearAll()} hitSlop={10}>
            <Text style={{ fontSize: 13, fontWeight: '500', color: palette.fg(AppColors.textSecondaryLight) }}>Clear all</Text>
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, rowGap: 10 }}>
          {carts.map((c) => (
            <CartBar key={c.restaurantId} cart={c} name={cart.names[c.restaurantId] ?? 'Restaurant'} onNavigate={close} />
          ))}
        </ScrollView>
      </View>
    </View>
  );
}

function confirm(title: string, body: string, action: string): Promise<boolean | undefined> {
  return showDialog<boolean>({
    builder: (done) => (
      <View>
        <Text style={{ fontSize: 18, fontWeight: '700', color: AppColors.textPrimaryLight }}>{title}</Text>
        <View style={{ height: 10 }} />
        <Text style={{ fontSize: 14, color: AppColors.textSecondaryLight }}>{body}</Text>
        <View style={{ height: 20 }} />
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', columnGap: 8 }}>
          <Pressable onPress={() => done(false)} style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
            <Text style={{ fontSize: 14, fontWeight: '600', color: AppColors.textSecondaryLight }}>Keep</Text>
          </Pressable>
          <Pressable onPress={() => done(true)} style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
            <Text style={{ fontSize: 14, fontWeight: '700', color: AppColors.primary }}>{action}</Text>
          </Pressable>
        </View>
      </View>
    ),
  });
}

/** One cart: dish photo, restaurant, View Menu, View Cart (N items), remove. */
export function CartBar({
  cart,
  name,
  floating = false,
  onNavigate,
  onViewCart,
}: {
  cart: ParkedCart;
  name: string;
  floating?: boolean;
  onNavigate?: () => void;
  /** Opens the cart; by default this pushes the cart screen. */
  onViewCart?: () => void;
}) {
  const isDark = useAppTheme().isDark;
  const count = cart.items.reduce((n, i) => n + i.quantity, 0);
  const photo = cart.items.find((i) => i.food.imageUrl.length > 0)?.food.imageUrl ?? '';
  const ink = isDark ? Colors.white : AppColors.textPrimaryLight;

  const remove = async () => {
    Haptics.light();
    const ok = await confirm('Remove cart?', `${count} item${count === 1 ? '' : 's'} from ${name} will be removed.`, 'Remove');
    if (ok) read(cartViewModelProvider.notifier).removeCart(cart.restaurantId);
  };

  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        paddingLeft: 8,
        paddingRight: 8,
        paddingVertical: 7,
        borderRadius: 18,
        backgroundColor: isDark ? AppColors.surfaceDark : Colors.white,
        ...(floating
          ? { shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 10 }
          : { borderWidth: 1, borderColor: isDark ? AppColors.borderDark : '#ECEEF1' }),
      }}
    >
      <View style={{ width: 40, height: 40, borderRadius: 20, overflow: 'hidden', backgroundColor: '#F3F4F6' }}>
        <SmartImage url={photo} category={ImageCategory.food} width={40} height={40} />
      </View>
      <View style={{ width: 10 }} />
      <Pressable
        style={{ flex: 1, marginRight: 8 }}
        onPress={() => {
          Haptics.light();
          onNavigate?.();
          // Already on this restaurant's page: its menu is what is on screen.
          const menu = `${RouteNames.restaurantDetail}/${cart.restaurantId}`;
          if (router.currentPath !== menu) void router.push(menu);
        }}
      >
        <Text numberOfLines={1} style={{ fontSize: 14, lineHeight: 18, fontWeight: '600', color: ink }}>
          {name}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text style={{ fontSize: 12, lineHeight: 16, fontWeight: '400', color: ink }}>View Menu</Text>
          <Icon name="arrow_right" size={16} color={AppColors.primary} />
        </View>
      </Pressable>
      <Pressable
        onPress={() => {
          Haptics.light();
          read(cartViewModelProvider.notifier).activate(cart.restaurantId);
          onNavigate?.();
          if (onViewCart) onViewCart();
          else void router.push(RouteNames.cart);
        }}
        style={({ pressed }) => ({
          paddingHorizontal: 14,
          paddingVertical: 4,
          borderRadius: 12,
          backgroundColor: pressed ? withAlpha(AppColors.primary, 0.85) : AppColors.primary,
          alignItems: 'center',
        })}
      >
        <Text style={{ fontSize: 13, lineHeight: 17, fontWeight: '600', color: Colors.white }}>View Cart</Text>
        <Text style={{ fontSize: 10.5, lineHeight: 13, fontWeight: '400', color: withAlpha(Colors.white, 0.9) }}>
          {`${count} item${count === 1 ? '' : 's'}`}
        </Text>
      </Pressable>
      <Pressable
        onPress={() => void remove()}
        hitSlop={8}
        accessibilityLabel={`Remove ${name} cart`}
        style={{
          width: 26,
          height: 26,
          borderRadius: 13,
          marginLeft: 8,
          backgroundColor: isDark ? '#2A2A2A' : '#F1F2F4',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name="close_rounded" size={15} color={isDark ? AppColors.textSecondaryDark : '#6B7280'} />
      </Pressable>
    </View>
  );
}
