/** Port of top_restaurant_card.dart. */
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, View, type TextStyle, type ViewStyle } from 'react-native';

import { Haptics } from '../../../core/utils/haptics';
import type { RestaurantModel } from '../../../data/models/restaurant_model';
import { AppColors, Colors, usePalette, withAlpha } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import { ImageCategory, SmartImage } from '../../common_widgets/smart_image';
import { favoritesViewModelProvider } from '../../favorites/viewmodels/favorites_viewmodel';
import { useProviderRef, useWatch } from '../../../core/state/riverpod';
import { Text } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';

/** BoxShadow(color: black @ alpha, blurRadius, offset) → RN shadow props. */
function shadow(alpha: number, blurRadius: number, dy: number): ViewStyle {
  return Platform.select<ViewStyle>({
    ios: { shadowColor: '#000000', shadowOpacity: alpha, shadowRadius: blurRadius / 2, shadowOffset: { width: 0, height: dy } },
    default: { elevation: blurRadius / 2, shadowColor: '#000000' },
  })!;
}

/**
 * Stand-in for Dart's `String.hashCode` (used only to pick a stable colour
 * variant per restaurant id).
 * RN: Dart's exact hash isn't reproducible, so a given id may get a different (but stable) variant.
 */
function stringHash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return h;
}

export interface TopRestaurantCardProps {
  restaurant: RestaurantModel;
  index?: number;
  /** Card width; the home grid fits three across. */
  width?: number;
  onTap: () => void;
}

/**
 * Laid out in the reference design's pixels for a 250px-wide card, scaled to
 * [width], so the card keeps the design's proportions on any screen.
 */
export function TopRestaurantCard({ restaurant, index: _index = 0, width = 114, onTap }: TopRestaurantCardProps) {
  const theme = useAppTheme();
  const palette = usePalette();
  const isDark = theme.isDark;
  const ref = useProviderRef();
  const favState = useWatch(favoritesViewModelProvider).value;
  const isFav = favState?.restaurantIds.has(restaurant.id) ?? false;
  const s = width / 250;

  // Merchandising pill, set per restaurant in the admin panel.
  const highlight: string | null | undefined = restaurant.highlightBadgeLabel;
  const isBestseller = restaurant.highlightBadge === 'bestseller';

  const cuisinesText = restaurant.tags.length > 0 ? restaurant.tags.join(' • ') : restaurant.area;

  // Blank when the backend has no value, rather than an invented number.
  const ratingStr = restaurant.hasRating ? `${restaurant.rating.toFixed(1)}` : 'New';
  const timeStr =
    restaurant.deliveryTime.length === 0
      ? ''
      : restaurant.deliveryTime.includes('min')
        ? restaurant.deliveryTime
        : `${restaurant.deliveryTime} mins`;
  // A range ("15-20 mins") beside a rating chip needs the smaller size to fit.
  const timeSize = (ratingStr.length > 0 ? 18 : 21) * s * (timeStr.length > 7 ? 0.94 : 1);

  // Pill colour rotates for variety, keyed off the id so it is stable.
  const colorVariant = Math.abs(stringHash(restaurant.id)) % 3;
  const pill =
    colorVariant === 0
      ? { bg: isDark ? '#143823' : '#DDF7E3', fg: '#15803D' }
      : colorVariant === 1
        ? { bg: isDark ? '#3B1519' : '#FDE2E4', fg: '#E11D2E' }
        : { bg: isDark ? '#382D12' : '#FDF0C2', fg: '#B7791F' };

  const freeAbove: number | null | undefined = restaurant.freeDeliveryAbove;
  const freeDeliveryText =
    freeAbove == null ? '' : freeAbove <= 0 ? 'Free delivery' : `Free delivery above ₹${freeAbove.toFixed(0)}`;

  const ink = isDark ? palette.fg('#F1F5F9') : '#111111';
  const muted = isDark ? palette.fg('#94A3B8') : '#6B7280';

  return (
    <Pressable
      onPress={() => {
        Haptics.light();
        onTap();
      }}
      style={[
        {
          width,
          height: '100%',
          backgroundColor: isDark ? palette.bg('#1E293B') : Colors.white,
          borderRadius: 20 * s,
          borderWidth: isDark ? 1 : 0,
          borderColor: palette.line('#334155'),
        },
        shadow(isDark ? 0.2 : 0.1, 12, 3),
      ]}
    >
      <View style={{ flex: 1, borderRadius: 20 * s, overflow: 'hidden' }}>
        <View style={{ height: 115 * s, width: '100%' }}>
          <SmartImage url={restaurant.imageUrl} category={ImageCategory.restaurant} width={width} height={115 * s} />

          {highlight != null && (
            <View
              style={{
                position: 'absolute',
                top: 8 * s,
                left: 11 * s,
                maxWidth: width - 70 * s,
                height: 26 * s,
                flexDirection: 'row',
                alignItems: 'center',
                paddingHorizontal: 8 * s,
                borderRadius: 13 * s,
                backgroundColor: Colors.white,
              }}
            >
              <Icon name={isBestseller ? 'workspace_premium_outlined' : 'star_rounded'} color="#E5341B" size={17 * s} />
              <View style={{ width: 4 * s }} />
              <Text numberOfLines={1} style={{ color: '#E5341B', fontSize: 17 * s, lineHeight: 22 * s, fontWeight: '500' }}>
                {highlight}
              </Text>
            </View>
          )}

          <Pressable
            hitSlop={8}
            onPress={() => {
              Haptics.light();
              void ref.read(favoritesViewModelProvider.notifier).toggle(restaurant.id, restaurant);
            }}
            style={{
              position: 'absolute',
              top: 6 * s,
              right: 9 * s,
              width: 36 * s,
              height: 36 * s,
              borderRadius: 18 * s,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: withAlpha(Colors.black, 0.18),
            }}
          >
            <Icon name={isFav ? 'favorite_rounded' : 'favorite_border_rounded'} color={isFav ? '#EF2D2D' : Colors.white} size={28 * s} />
          </Pressable>
        </View>

        <View style={{ flex: 1, paddingHorizontal: 20 * s, paddingTop: 8 * s, paddingBottom: 10 * s }}>
          <MarqueeText text={restaurant.name} style={{ fontSize: 21 * s, lineHeight: 27 * s, fontWeight: '600', color: ink }} />
          <MarqueeText text={cuisinesText} style={{ fontSize: 16.5 * s, lineHeight: 22 * s, fontWeight: '400', color: muted }} />

          <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 2 * s }}>
            {ratingStr.length > 0 && (
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  height: 22 * s,
                  paddingHorizontal: 6 * s,
                  backgroundColor: restaurant.hasRating ? '#16A34A' : AppColors.primary,
                  borderRadius: 6 * s,
                }}
              >
                {restaurant.hasRating && <Icon name="star_rounded" color={Colors.white} size={15 * s} />}
                {restaurant.hasRating && <View style={{ width: 2 * s }} />}
                <Text style={{ color: Colors.white, fontSize: 16 * s, lineHeight: 20 * s, fontWeight: '600' }}>{ratingStr}</Text>
              </View>
            )}
            {restaurant.ratingCountLabel.length > 0 && (
              <Text style={{ marginLeft: 4 * s, fontSize: 13 * s, lineHeight: 18 * s, fontWeight: '500', color: muted }}>
                {restaurant.ratingCountLabel}
              </Text>
            )}
            {ratingStr.length > 0 && timeStr.length > 0 && (
              <View style={{ height: 18 * s, width: 1, marginHorizontal: 8 * s, backgroundColor: palette.bg('#D1D5DB') }} />
            )}
            {timeStr.length > 0 && (
              <>
                <Icon name="directions_bike_rounded" size={22 * s} color={ink} />
                <View style={{ width: 5 * s }} />
                <Text numberOfLines={1} style={{ flex: 1, fontSize: timeSize, lineHeight: timeSize * 1.3, fontWeight: '600', color: ink }}>
                  {timeStr}
                </Text>
              </>
            )}
          </View>

          {freeDeliveryText.length > 0 && (
            <>
              <View style={{ flex: 1 }} />
              <View
                style={{
                  marginHorizontal: -8 * s,
                  height: 28 * s,
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingHorizontal: 12 * s,
                  backgroundColor: pill.bg,
                  borderRadius: 16 * s,
                }}
              >
                <Icon name="sell_rounded" size={16 * s} color={pill.fg} />
                <View style={{ width: 6 * s }} />
                <Text numberOfLines={1} style={{ flex: 1, fontSize: 15.5 * s, lineHeight: 20 * s, fontWeight: '500', color: pill.fg }}>
                  {freeDeliveryText}
                </Text>
              </View>
            </>
          )}
        </View>
      </View>
    </Pressable>
  );
}

/**
 * A single line of text that marquees left-right when it doesn't fit its
 * width, instead of ellipsis-truncating and hiding part of it.
 */
function MarqueeText({ text, style }: { text: string; style: TextStyle }) {
  const [boxWidth, setBoxWidth] = useState<number | null>(null);
  const [textWidth, setTextWidth] = useState<number | null>(null);
  const translate = useRef(new Animated.Value(0)).current;
  const started = useRef(false);
  const loopRef = useRef<Animated.CompositeAnimation | null>(null);

  useEffect(() => {
    if (boxWidth == null || textWidth == null) return;
    const overflow = textWidth - boxWidth;
    // Skip the marquee for a near-fit: a couple of stray pixels of overflow
    // would only twitch back and forth, not read as scrolling.
    if (!(overflow > 6) || started.current) return;
    started.current = true;
    const distance = overflow + 6;
    // Slow, even pace (~28ms per pixel). Always scrolls forward; it snaps back
    // to the start so the motion only ever reads as one direction.
    const duration = Math.round(Math.max(1400, Math.min(4500, distance * 28)));
    const loop = Animated.loop(
      Animated.sequence([
        // The pauses are `delay`s on native timings: Animated.delay would hold
        // back the home list's next restaurants.
        Animated.timing(translate, {
          toValue: -distance,
          delay: 1800,
          duration,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(translate, { toValue: 0, delay: 900, duration: 0, useNativeDriver: true }),
      ]),
    );
    loopRef.current = loop;
    loop.start();
  }, [boxWidth, textWidth, translate]);

  useEffect(() => () => loopRef.current?.stop(), []);

  return (
    <View style={{ width: '100%', overflow: 'hidden' }} onLayout={(e) => setBoxWidth(e.nativeEvent.layout.width)}>
      {/* Invisible copy sizes the line height. */}
      <Text numberOfLines={1} style={[style, { opacity: 0 }]}>
        {' '}
      </Text>
      <View style={{ position: 'absolute', left: 0, top: 0, width: 9999, flexDirection: 'row' }} pointerEvents="none">
        <Animated.View style={{ transform: [{ translateX: translate }] }}>
          <Text
            numberOfLines={1}
            style={style}
            onLayout={(e) => setTextWidth(e.nativeEvent.layout.width)}
          >
            {text}
          </Text>
        </Animated.View>
      </View>
    </View>
  );
}
