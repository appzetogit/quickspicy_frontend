import { rupees } from '../../../core/utils/money';
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, Share, StyleSheet, View, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
  type EntryExitAnimationFunction,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useProviderRef, useWatch } from '../../../core/state/riverpod';
import { Haptics } from '../../../core/utils/haptics';
import type { FoodModel } from '../../../data/models/food_model';
import { FoodSelection, forFood, missingRequiredChoice, toggleAddonPick, type FoodAddon, type FoodVariant } from '../../../data/models/food_variant';
import { restaurantAddonsProvider } from '../../../di/catalog_providers';
import { AppSnackbar } from '../../common_widgets/app_snackbar';
import { DeepLinkService } from '../../../domain/service/deep_link_service';
import { Icon } from '../../../ui/Icon';
import { Text } from '../../../ui/Text';
import { router } from '../../../ui/router';
import { AppColors, Colors, usePalette, withAlpha } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import { AddToCartAnimation, type MeasurableKey } from '../../cart/animations/add_to_cart_animation';
import { ensureCartRestaurant } from '../../cart/utils/cart_restaurant_guard';
import { cartViewModelProvider, type CartState } from '../../cart/viewmodels/cart_viewmodel';
import { FloatingViewCartBar, type FloatingViewCartBarState } from '../../cart/widgets/floating_view_cart_bar';
import { ImageCategory, SmartImage } from '../../common_widgets/smart_image';
import { favoritesViewModelProvider } from '../../favorites/viewmodels/favorites_viewmodel';
import { backOr } from '../../navigation/back_navigation';
import { RouteNames } from '../../navigation/route_names';

/** Dart's double.toString(): 4.0 → "4.0", 4.5 → "4.5". */
function dartDouble(v: number): string {
  return Number.isInteger(v) ? v.toFixed(1) : String(v);
}

// AnimatedSwitcher(600ms): fade + scale 0.95→1 (easeOutCubic), outgoing fades.
const imageIn: EntryExitAnimationFunction = () => {
  'worklet';
  return {
    initialValues: { opacity: 0, transform: [{ scale: 0.95 }] },
    animations: {
      opacity: withTiming(1, { duration: 600 }),
      transform: [{ scale: withTiming(1, { duration: 600, easing: Easing.out(Easing.cubic) }) }],
    },
  };
};
const imageOut: EntryExitAnimationFunction = () => {
  'worklet';
  return {
    initialValues: { opacity: 1, transform: [{ scale: 1 }] },
    animations: {
      opacity: withTiming(0, { duration: 600 }),
      transform: [{ scale: withTiming(0.95, { duration: 600, easing: Easing.in(Easing.cubic) }) }],
    },
  };
};

// AnimatedSwitcher(200ms) with ScaleTransition for the quantity number.
const qtyIn: EntryExitAnimationFunction = () => {
  'worklet';
  return {
    initialValues: { transform: [{ scale: 0 }] },
    animations: { transform: [{ scale: withTiming(1, { duration: 200 }) }] },
  };
};
const qtyOut: EntryExitAnimationFunction = () => {
  'worklet';
  return {
    initialValues: { transform: [{ scale: 1 }] },
    animations: { transform: [{ scale: withTiming(0, { duration: 200 }) }] },
  };
};

/** AnimatedContainer(duration: 200ms) for colour / border / size changes. */
function AnimatedBox({
  style,
  backgroundColor,
  borderColor,
  borderWidth,
  width,
  height,
  children,
}: {
  style?: ViewStyle;
  backgroundColor?: string;
  borderColor?: string;
  borderWidth?: number;
  width?: number;
  height?: number;
  children?: React.ReactNode;
}) {
  const animated = useAnimatedStyle(() => {
    const cfg = { duration: 200 };
    const s: Record<string, any> = {};
    if (backgroundColor !== undefined) s.backgroundColor = withTiming(backgroundColor, cfg);
    if (borderColor !== undefined) s.borderColor = withTiming(borderColor, cfg);
    if (borderWidth !== undefined) s.borderWidth = withTiming(borderWidth, cfg);
    if (width !== undefined) s.width = withTiming(width, cfg);
    if (height !== undefined) s.height = withTiming(height, cfg);
    return s;
  });
  return <Animated.View style={[style, animated]}>{children}</Animated.View>;
}

export interface FoodDetailScreenProps {
  food: FoodModel;
}

export function FoodDetailScreen({ food }: FoodDetailScreenProps) {
  const theme = useAppTheme();
  const palette = usePalette();
  const ref = useProviderRef();
  const insets = useSafeAreaInsets();

  const [currentImageIndex, setCurrentImageIndex] = useState(0);
  const isInteracting = useRef(false);
  const mounted = useRef(true);

  // Customization selections — backed by the dish's real `variants` and the
  // restaurant's real `/addons` (via restaurantAddonsProvider), never by
  // fabricated options that don't affect what's actually charged.
  // Pre-select the first real size/portion choice, when the dish has any.
  const [selectedVariant, setSelectedVariant] = useState<FoodVariant | null>(
    food.variants.length > 0 ? food.variants[0] : null,
  );
  const [selectedAddonIds, setSelectedAddonIds] = useState<Set<string>>(() => new Set());
  const [quantity, setQuantity] = useState(1);

  const cart = useWatch(cartViewModelProvider);
  const _countInCart = (c: CartState): number => {
    let qty = 0;
    for (const line of c.items) {
      if (line.food.id === food.id) qty += line.quantity;
    }
    return qty;
  };
  /** How many of this dish the cart already holds. */
  const quantityInCart = _countInCart(cart);
  /** Current quantity in cart if present, otherwise local draft quantity. */
  const effectiveQuantity = quantityInCart > 0 ? quantityInCart : quantity;

  // Add-to-cart flight targets: the hero image is the fallback start point
  // (used when there's no thumbnail gallery); otherwise the flight starts
  // from whichever thumbnail is currently selected.
  const imageKey = useRef<View>(null);
  // One key per thumbnail slot (matches maxThumbs in thumbnails).
  const thumbKeys = useRef([0, 1, 2, 3].map(() => React.createRef<View>())).current;
  const cartBarKey = useRef<FloatingViewCartBarState>(null);

  // Floating animation for the main image: -3 → 3, 3s, easeInOutSine, reverse.
  const floatY = useSharedValue(-3);
  useEffect(() => {
    floatY.value = withRepeat(withTiming(3, { duration: 3000, easing: Easing.inOut(Easing.sin) }), -1, true);
  }, [floatY]);
  const floatStyle = useAnimatedStyle(() => ({ transform: [{ translateY: floatY.value }] }));

  // Cart button bounce: 1.0 → 0.95 over 150ms, easeInOut.
  const bounce = useSharedValue(1);
  const bounceStyle = useAnimatedStyle(() => ({ transform: [{ scale: bounce.value }] }));
  const bounceTo = (v: number) => {
    bounce.value = withTiming(v, { duration: 150, easing: Easing.inOut(Easing.ease) });
  };

  // Auto-scroll carousel (jittered ~4.2s).
  useEffect(() => {
    mounted.current = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const scheduleNext = () => {
      if (!mounted.current) return;
      const jitter = Math.floor(Math.random() * 600) - 300;
      const interval = Math.min(5500, Math.max(3200, 4200 + jitter));
      timer = setTimeout(() => {
        if (!isInteracting.current && mounted.current && food.imageGallery.length > 0) {
          setCurrentImageIndex((i) => (i + 1) % food.imageGallery.length);
        }
        scheduleNext();
      }, interval);
    };
    if (food.imageGallery.length > 0) scheduleNext();
    return () => {
      mounted.current = false;
      if (timer) clearTimeout(timer);
    };
  }, [food]);

  const _toggleAddon = (addonId: string) => {
    const addon = restaurantAddons.find((a) => a.id === addonId);
    if (addon == null) return;
    const { picked, message } = toggleAddonPick(restaurantAddons, selectedAddonIds, addon);
    if (message != null) AppSnackbar.show(message);
    setSelectedAddonIds(picked);
  };

  const isDark = theme.isDark;
  const backgroundColor = isDark ? '#121212' : '#FAFAFA';
  const surfaceColor = isDark ? '#1B1B1B' : Colors.white;
  const textColor = isDark ? Colors.white : '#1E1E1E';
  const secondaryTextColor = isDark ? '#9E9E9E' : '#757575';
  const addonsAsync = useWatch(restaurantAddonsProvider(food.restaurantId));
  const restaurantAddons: FoodAddon[] = forFood(addonsAsync.value ?? [], food.id).map((a) => a.forVariant(selectedVariant));

  const isFavorite = useWatch(
    favoritesViewModelProvider.select((s) => s.value?.foodIds.has(food.id) ?? false),
  );

  // ---------------------------------------------------------------------------
  // Top bar (Back, Share & Favorite)
  // ---------------------------------------------------------------------------
  const circleBtn = (child: React.ReactNode, onPress: () => void) => (
    <Pressable onPress={onPress} style={{ borderRadius: 24 }}>
      <View
        style={{
          width: 48,
          height: 48,
          borderRadius: 24,
          backgroundColor: palette.bg(Colors.white),
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {child}
      </View>
    </Pressable>
  );

  const topBar = (
    <View style={{ paddingTop: insets.top }}>
      <View
        style={{
          paddingHorizontal: 16,
          paddingVertical: 8,
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        {circleBtn(<Icon name="arrow_back" color={palette.fg(Colors.black)} size={24} />, () => backOr())}
        <View style={{ flexDirection: 'row' }}>
          {circleBtn(<Icon name="share_rounded" color={palette.fg(Colors.black87)} size={20} />, () => {
            Haptics.light();
            const text = DeepLinkService.generateProductShareText({
              productName: food.name,
              productId: food.id,
              restaurantId: food.restaurantId,
            });
            void Share.share({ message: text });
          })}
          <View style={{ width: 8 }} />
          {circleBtn(
            <Icon
              name={isFavorite ? 'favorite_rounded' : 'favorite_border_rounded'}
              color={AppColors.primary}
              size={24}
            />,
            () => {
              Haptics.light();
              void ref.read(favoritesViewModelProvider.notifier).toggleFood(food.id, food);
            },
          )}
        </View>
      </View>
    </View>
  );

  // ---------------------------------------------------------------------------
  // Image section (floating, crossfading gallery)
  // ---------------------------------------------------------------------------
  // RN: Flutter wrapped this in Hero(tag: food.id); no shared-element transition here.
  const imageSection = (
    <Animated.View style={[StyleSheet.absoluteFill, floatStyle]}>
      <Animated.View key={currentImageIndex} entering={imageIn} exiting={imageOut} style={StyleSheet.absoluteFill}>
        <SmartImage
          url={food.imageGallery.length > 0 ? food.imageGallery[currentImageIndex] : food.imageUrl}
          category={ImageCategory.food}
          fit="cover"
        />
      </Animated.View>
      {/* Dark gradient overlay at the very top for status bar visibility */}
      <LinearGradient
        style={StyleSheet.absoluteFill}
        colors={[withAlpha(Colors.black, 0.5), 'transparent']}
        locations={[0.0, 0.3]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        pointerEvents="none"
      />
    </Animated.View>
  );

  const thumbnails = (() => {
    if (food.imageGallery.length === 0) return null;
    const maxThumbs = 4;
    const displayThumbs = food.imageGallery.slice(0, maxThumbs);
    return (
      <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center' }}>
        {displayThumbs.map((url, index) => {
          const isSelected = currentImageIndex === index;
          const isLast = index === maxThumbs - 1;
          const remaining = food.imageGallery.length - maxThumbs;
          return (
            <Pressable
              key={index}
              onPressIn={() => {
                isInteracting.current = true;
              }}
              onPressOut={() => {
                isInteracting.current = false;
              }}
              onPress={() => {
                if (isLast && remaining > 0) return;
                setCurrentImageIndex(index);
                isInteracting.current = true; // Pause auto-scroll briefly
                // Reset interacting flag after a short delay
                setTimeout(() => {
                  if (mounted.current) isInteracting.current = false;
                }, 3000);
              }}
            >
              <View ref={thumbKeys[index]} collapsable={false}>
                <AnimatedBox
                  width={isSelected ? 75 : 65}
                  height={isSelected ? 75 : 65}
                  borderColor={isSelected ? AppColors.primary : isDark ? '#303030' : Colors.white}
                  borderWidth={isSelected ? 2.5 : 2}
                  style={{
                    marginHorizontal: 6,
                    borderRadius: 16,
                    backgroundColor: palette.bg(Colors.white),
                    shadowColor: '#000',
                    shadowOpacity: 0.15,
                    shadowRadius: 6,
                    shadowOffset: { width: 0, height: 4 },
                    elevation: 6,
                  }}
                >
                  <View style={{ flex: 1, borderRadius: 14, overflow: 'hidden' }}>
                    <SmartImage url={url} category={ImageCategory.food} fit="cover" />
                    {isLast && remaining > 0 && (
                      <View
                        style={[
                          StyleSheet.absoluteFill,
                          {
                            backgroundColor: withAlpha(palette.bg(Colors.black), 0.6),
                            alignItems: 'center',
                            justifyContent: 'center',
                          },
                        ]}
                      >
                        <Text style={{ color: Colors.white, fontWeight: '700', fontSize: 16 }}>{`+${remaining}`}</Text>
                      </View>
                    )}
                  </View>
                </AnimatedBox>
              </View>
            </Pressable>
          );
        })}
      </View>
    );
  })();

  // ---------------------------------------------------------------------------
  // Product info
  // ---------------------------------------------------------------------------
  const infoBadge = (icon: string, iconColor: string, primary: string, secondary: string) => (
    <View
      style={{
        paddingHorizontal: 10,
        paddingVertical: 6,
        backgroundColor: isDark ? palette.bg('#1B1B1B') : palette.bg(Colors.white),
        borderRadius: 12,
        borderWidth: 1,
        borderColor: isDark ? palette.line('#303030') : palette.line('#F0F0F0'),
        flexDirection: 'row',
        alignItems: 'center',
        ...(isDark
          ? {}
          : {
              shadowColor: '#000',
              shadowOpacity: 0.02,
              shadowRadius: 2,
              shadowOffset: { width: 0, height: 2 },
              elevation: 1,
            }),
      }}
    >
      <Icon name={icon} color={iconColor} size={16} />
      <View style={{ width: 4 }} />
      <Text style={{ fontWeight: '700', fontSize: 12, color: textColor }}>
        {primary}
        {secondary.length > 0 && (
          <Text style={{ fontWeight: '400', fontSize: 12, color: secondaryTextColor }}>{secondary}</Text>
        )}
      </Text>
    </View>
  );

  const hasDelivery = food.deliveryTime.trim().length > 0;
  const productInfo = (
    <View style={{ paddingHorizontal: 24 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <Text style={{ flex: 1, fontSize: 26, fontWeight: '700', color: textColor, lineHeight: 26 * 1.2 }}>
          {food.name}
        </Text>
        <View style={{ width: 16 }} />
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={{ fontSize: 26, fontWeight: '700', color: AppColors.primary }}>{rupees(food.price)}</Text>
          {food.originalPrice != null && (
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text
                style={{
                  fontSize: 13,
                  fontWeight: '600',
                  color: secondaryTextColor,
                  textDecorationLine: 'line-through',
                }}
              >
                {rupees(food.originalPrice)}
              </Text>
              <View style={{ width: 6 }} />
              <View
                style={{
                  paddingHorizontal: 6,
                  paddingVertical: 2,
                  backgroundColor: palette.bg('#FFF0F3'),
                  borderRadius: 4,
                }}
              >
                <Text style={{ fontSize: 11, fontWeight: '700', color: palette.fg('#FF4B72') }}>
                  {`-${food.discountPercent}%`}
                </Text>
              </View>
            </View>
          )}
        </View>
      </View>
      {(food.rating > 0 || food.calories > 0 || hasDelivery) && (
        <>
          <View style={{ height: 20 }} />
          <View style={{ flexDirection: 'row' }}>
            {food.rating > 0 && (
              <>
                {infoBadge(
                  'star_rounded',
                  '#FFC107',
                  `${dartDouble(food.rating)} `,
                  food.reviewCount > 0 ? `(${food.reviewCount})` : '',
                )}
                {(food.calories > 0 || hasDelivery) && <View style={{ width: 10 }} />}
              </>
            )}
            {food.calories > 0 && (
              <>
                {infoBadge('local_fire_department_rounded', '#FF4B72', `${food.calories} Kcal`, '')}
                {hasDelivery && <View style={{ width: 10 }} />}
              </>
            )}
            {hasDelivery && infoBadge('access_time_rounded', '#4B7BFF', food.deliveryTime, 'prep')}
          </View>
        </>
      )}
      <View style={{ height: 24 }} />
      <Text style={{ fontSize: 15, color: secondaryTextColor, lineHeight: 15 * 1.5 }}>{food.description}</Text>
    </View>
  );

  const servingSize = (
    <View style={{ paddingHorizontal: 24 }}>
      <Text style={{ fontSize: 16, fontWeight: '700', color: textColor }}>Serving Size</Text>
      <View style={{ height: 16 }} />
      <View style={{ flexDirection: 'row' }}>
        {food.variants.map((variant: FoodVariant, i: number) => {
          const isSelected = selectedVariant?.name === variant.name;
          return (
            <Pressable key={`${variant.name}_${i}`} style={{ flex: 1 }} onPress={() => setSelectedVariant(variant)}>
              <AnimatedBox
                backgroundColor={isSelected ? 'transparent' : isDark ? surfaceColor : Colors.white}
                borderColor={isSelected ? AppColors.primary : isDark ? '#303030' : '#EEEEEE'}
                style={{
                  marginHorizontal: 4,
                  paddingVertical: 14,
                  borderRadius: 12,
                  borderWidth: 1.5,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text
                  style={{
                    color: isSelected ? AppColors.primary : textColor,
                    fontWeight: isSelected ? '700' : '500',
                  }}
                >
                  {variant.name}
                </Text>
              </AnimatedBox>
            </Pressable>
          );
        })}
      </View>
    </View>
  );

  const addExtras = (addons: FoodAddon[]) => (
    <View
      style={{
        marginHorizontal: 24,
        padding: 16,
        backgroundColor: isDark ? palette.bg('#1B1B1B') : palette.bg(Colors.white),
        borderRadius: 20,
        borderWidth: 1,
        borderColor: isDark ? palette.line('#303030') : palette.line('#F5F5F5'),
        ...(isDark
          ? {}
          : {
              shadowColor: '#000',
              shadowOpacity: 0.02,
              shadowRadius: 5,
              shadowOffset: { width: 0, height: 4 },
              elevation: 1,
            }),
      }}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={{ fontSize: 16, fontWeight: '700', color: textColor }}>Add Extras</Text>
        <Text style={{ fontSize: 12, color: palette.fg('#9E9E9E') }}>Customize your order</Text>
      </View>
      <View style={{ height: 16 }} />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ height: 60, overflow: 'visible' }}
        contentContainerStyle={{ alignItems: 'stretch' }}
      >
        {addons.map((addon) => {
          const isSelected = selectedAddonIds.has(addon.id);
          return (
            <Pressable key={addon.id} onPress={() => _toggleAddon(addon.id)}>
              <AnimatedBox
                borderColor={isSelected ? AppColors.primary : isDark ? '#303030' : '#F0F0F0'}
                borderWidth={isSelected ? 1.5 : 1}
                style={{
                  height: 60,
                  marginRight: 12,
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  backgroundColor: isDark ? palette.bg('#242424') : palette.bg(Colors.white),
                  borderRadius: 16,
                  flexDirection: 'row',
                  alignItems: 'center',
                  ...(isDark
                    ? {}
                    : {
                        shadowColor: '#000',
                        shadowOpacity: 0.02,
                        shadowRadius: 4,
                        shadowOffset: { width: 0, height: 2 },
                        elevation: 1,
                      }),
                }}
              >
                <Icon name="circle" color={addon.isVeg ? palette.fg('#2E7D32') : palette.fg('#C62828')} size={10} />
                <View style={{ width: 8 }} />
                <View style={{ justifyContent: 'center' }}>
                  <Text style={{ fontSize: 12, fontWeight: '600', color: textColor }}>{addon.name}</Text>
                  <Text style={{ fontSize: 11, color: palette.fg('#757575') }}>{`+ ${rupees(addon.price)}`}</Text>
                </View>
                <View style={{ width: 12 }} />
                <Icon
                  name={isSelected ? 'check_circle' : 'add_circle_outline'}
                  color={isSelected ? AppColors.primary : palette.fg('#BDBDBD')}
                  size={20}
                />
              </AnimatedBox>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );

  // ---------------------------------------------------------------------------
  // Sticky bottom bar
  // ---------------------------------------------------------------------------
  const quantityButton = (icon: string, onTap: () => void) => (
    <Pressable onPress={onTap} style={{ borderRadius: 24 }}>
      <View style={{ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icon} size={20} color={isDark ? Colors.white : palette.fg(Colors.black)} />
      </View>
    </Pressable>
  );

  const stickyBottomBar = (addons: FoodAddon[]) => {
    const selectedAddons = addons.filter((a) => selectedAddonIds.has(a.id));
    const selection = new FoodSelection({ variant: selectedVariant, addons: selectedAddons });
    const addonsTotal = selection.addonTotal;
    const unitPrice = selection.unitPrice(food.price);
    const variantDelta = selectedVariant == null ? 0.0 : selectedVariant.price - food.price;
    const addOptions = () => ({
      selectedVariant: selectedVariant?.name,
      selectedVariantPrice: variantDelta,
      selectedAddons: selectedAddons.map((a) => a.id),
      selectedAddonsPrice: addonsTotal,
      selectedAddonDetails: selectedAddons,
    });

    /** True, with the reason shown, when this dish cannot be added as it stands. */
    const cannotAdd = (): boolean => {
      const missing = missingRequiredChoice(addons, (a) => selectedAddonIds.has(a.id));
      if (missing != null) {
        AppSnackbar.show(missing);
        return true;
      }
      return ref.read(cartViewModelProvider.notifier).refuseAdd(food.restaurantId);
    };

    const onAddToCart = async () => {
      if (cannotAdd()) return;
      const allowed = await ensureCartRestaurant(food.restaurantId, ref);
      if (!allowed || !mounted.current) return;

      Haptics.light();
      // Fly-to-cart animation whose flight target is this screen's own
      // floating "View Cart" bar; the item is only added once the flight
      // completes.
      const hasThumbs = food.imageGallery.length > 0;
      const startKey: MeasurableKey = hasThumbs
        ? thumbKeys[Math.min(Math.max(currentImageIndex, 0), thumbKeys.length - 1)]
        : imageKey;
      const anchorKey = cartBarKey.current?.flightAnchorKey;

      const addAll = () => {
        const cartNotifier = ref.read(cartViewModelProvider.notifier);
        const countToAdd = _countInCart(ref.read(cartViewModelProvider)) > 0 ? 1 : quantity;
        for (let i = 0; i < countToAdd; i++) {
          cartNotifier.addItem(food, addOptions());
        }
        Haptics.medium();
        cartBarKey.current?.bump();
      };

      if (anchorKey == null) {
        addAll();
        return;
      }

      AddToCartAnimation.run({
        startKey,
        endKey: anchorKey,
        imageUrl: food.imageUrl,
        onAnimationComplete: addAll,
      });
    };

    return (
      <View
        style={{
          paddingLeft: 24,
          paddingRight: 24,
          paddingTop: 16,
          paddingBottom: 32,
          backgroundColor: isDark ? palette.bg('#1B1B1B') : palette.bg(Colors.white),
          borderTopLeftRadius: 32,
          borderTopRightRadius: 32,
          shadowColor: '#000',
          shadowOpacity: isDark ? 0.3 : 0.05,
          shadowRadius: 10,
          shadowOffset: { width: 0, height: -5 },
          elevation: 10,
          flexDirection: 'row',
          alignItems: 'center',
        }}
      >
        {/* Quantity Selector */}
        <View
          style={{
            height: 56,
            paddingHorizontal: 4,
            backgroundColor: isDark ? palette.bg('#121212') : palette.bg('#F5F6F8'),
            borderRadius: 28,
            flexDirection: 'row',
            alignItems: 'center',
          }}
        >
          {quantityButton('remove', () => {
            Haptics.light();
            if (quantityInCart > 0) {
              const c = ref.read(cartViewModelProvider);
              for (const line of c.items) {
                if (line.food.id === food.id) {
                  ref.read(cartViewModelProvider.notifier).updateQuantity(line.id, line.quantity - 1);
                  if (line.quantity - 1 <= 0) setQuantity(1);
                  return;
                }
              }
            } else {
              if (quantity > 1) setQuantity((q) => q - 1);
            }
          })}
          <View style={{ width: 32, alignItems: 'center', justifyContent: 'center', height: 56 }}>
            <Animated.View key={effectiveQuantity} entering={qtyIn} exiting={qtyOut}>
              <Text style={{ fontSize: 18, fontWeight: '700', color: isDark ? Colors.white : palette.fg(Colors.black) }}>
                {`${effectiveQuantity}`}
              </Text>
            </Animated.View>
          </View>
          {quantityButton('add', () => {
            Haptics.light();
            if (quantityInCart > 0) {
              if (!cannotAdd()) ref.read(cartViewModelProvider.notifier).addItem(food, addOptions());
            } else {
              setQuantity((q) => q + 1);
            }
          })}
        </View>

        <View style={{ width: 16 }} />

        {/* Add to Cart Button */}
        <Animated.View style={[{ flex: 1 }, bounceStyle]}>
          <Pressable
            onPressIn={() => bounceTo(0.95)}
            onPressOut={() => bounceTo(1.0)}
            onPress={() => void onAddToCart()}
            style={{
              height: 56,
              backgroundColor: AppColors.primary,
              borderRadius: 28,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="shopping_cart_outlined" color={Colors.white} size={20} />
            <View style={{ width: 8 }} />
            <Text style={{ color: Colors.white, fontSize: 16, fontWeight: '700' }}>
              {`Add to Cart • ${rupees(unitPrice * effectiveQuantity)}`}
            </Text>
          </Pressable>
        </Animated.View>
      </View>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor }}>
      {/* 1. Scrollable Content (Bottom layer) */}
      <ScrollView
        style={StyleSheet.absoluteFill}
        // Padding pushes the content down below the fixed header:
        // 420 (image height) + 64 (spacing for thumbnails and padding) = 484
        contentContainerStyle={{ paddingTop: 484, paddingBottom: 120 }}
      >
        {productInfo}
        {food.variants.length > 0 && (
          <>
            <View style={{ height: 32 }} />
            {servingSize}
          </>
        )}
        {restaurantAddons.length > 0 && (
          <>
            <View style={{ height: 32 }} />
            {addExtras(restaurantAddons)}
          </>
        )}
      </ScrollView>

      {/* 2. Fixed Top Section (Image + Curve + Thumbnails).
          Height is 420 (image) + (75/2) thumbnail overflow = 457.5 */}
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 457.5 }} pointerEvents="box-none">
        {/* Solid background to hide scrolling content as it slides up */}
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 420, backgroundColor }} />

        {/* Full Bleed Image Background with Curved Bottom */}
        <View
          ref={imageKey}
          collapsable={false}
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            height: 420,
            borderBottomLeftRadius: 60,
            borderBottomRightRadius: 60,
            overflow: 'hidden',
          }}
        >
          {imageSection}
        </View>

        {/* Floating Thumbnails (intersecting the bottom curve of the image) */}
        <View
          style={{ position: 'absolute', top: 382.5, left: 0, right: 0, alignItems: 'center' }}
          pointerEvents="box-none"
        >
          {thumbnails}
        </View>
      </View>

      {/* Floating Top Bar (Back & Favorite) */}
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0 }} pointerEvents="box-none">
        {topBar}
      </View>

      {/* Sticky Bottom Bar */}
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>{stickyBottomBar(restaurantAddons)}</View>

      {cart.items.length > 0 && (
        <FloatingViewCartBar
          ref={cartBarKey}
          bottomOffset={110.0 + insets.bottom}
          onTap={() => {
            Haptics.light();
            void router.push(RouteNames.cart);
          }}
        />
      )}
    </View>
  );
}
