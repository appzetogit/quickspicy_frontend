import React from 'react';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import type { RestaurantModel } from '../../../data/models/restaurant_model';
import { Haptics } from '../../../core/utils/haptics';
import { Icon } from '../../../ui/Icon';
import { Text } from '../../../ui/Text';
import { AppColors, Colors, usePalette } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import { ImageCategory, SmartImage } from '../../common_widgets/smart_image';

export interface RecommendedRailProps {
  restaurants: RestaurantModel[];
  onTap: (restaurant: RestaurantModel) => void;
  /** Left/right inset of the rail, so it lines up with the section above it. */
  inset?: number;
}

/**
 * The "Recommended For You" rail: two rows of restaurant cards scrolling
 * sideways, three across with the third peeking. Each card shows the live
 * offer (when there is one), rating, name and delivery time. Laid out in the
 * reference screenshot's pixels (738 wide), scaled to the screen.
 */
export function RecommendedRail({ restaurants, onTap, inset }: RecommendedRailProps) {
  const { width: screenWidth } = useWindowDimensions();
  const palette = usePalette();
  const isDark = useAppTheme().isDark;
  if (restaurants.length === 0) return null;

  const kr = screenWidth / 738;
  const cardW = 237 * kr;
  const imageH = 185 * kr;
  const ink = isDark ? Colors.white : '#1A1A1A';
  const pageBg = isDark ? '#121212' : '#FFFFFF';

  const columns: RestaurantModel[][] = [];
  for (let i = 0; i < restaurants.length; i += 2) columns.push(restaurants.slice(i, i + 2));

  const card = (rest: RestaurantModel) => {
    const offer = rest.offerBadges[0];
    const rating = rest.hasRating ? `${rest.rating.toFixed(1)} ${rest.ratingCountLabel}`.trim() : 'New';
    const time =
      rest.deliveryTime.length === 0 ? '' : rest.deliveryTime.includes('min') ? rest.deliveryTime : `${rest.deliveryTime} mins`;
    return (
      <Pressable
        key={rest.id}
        onPress={() => {
          Haptics.light();
          onTap(rest);
        }}
        style={{ width: cardW }}
      >
        <View
          style={{
            width: cardW,
            height: imageH,
            borderRadius: 22 * kr,
            overflow: 'hidden',
            borderWidth: 1,
            borderColor: palette.line('#ECECEC'),
            backgroundColor: palette.bg('#F3F4F6'),
          }}
        >
          <SmartImage url={rest.imageUrl} category={ImageCategory.restaurant} width={cardW} height={imageH} />
          {offer != null && offer.length > 0 && (
            <View
              style={{
                position: 'absolute',
                top: 7 * kr,
                left: 7 * kr,
                maxWidth: cardW - 14 * kr,
                paddingHorizontal: 8 * kr,
                paddingVertical: 3 * kr,
                borderRadius: 8 * kr,
                backgroundColor: 'rgba(0,0,0,0.72)',
              }}
            >
              <Text numberOfLines={1} style={{ color: Colors.white, fontSize: 20 * kr, lineHeight: 26 * kr, fontWeight: '500' }}>
                {offer}
              </Text>
            </View>
          )}
        </View>

        {rating.length > 0 ? (
          <View
            style={{
              alignSelf: 'flex-start',
              marginTop: -22 * kr,
              height: 44 * kr,
              flexDirection: 'row',
              alignItems: 'center',
              paddingHorizontal: 12 * kr,
              borderRadius: 22 * kr,
              borderWidth: 3 * kr,
              borderColor: pageBg,
              backgroundColor: rest.hasRating ? '#1D6B35' : AppColors.primary,
            }}
          >
            {rest.hasRating && <Icon name="star_rounded" color={Colors.white} size={26 * kr} />}
            {rest.hasRating && <View style={{ width: 5 * kr }} />}
            <Text style={{ color: Colors.white, fontSize: 24 * kr, lineHeight: 30 * kr, fontWeight: '600' }}>{rating}</Text>
          </View>
        ) : (
          <View style={{ height: 22 * kr }} />
        )}

        <Text numberOfLines={1} style={{ marginTop: 2 * kr, fontSize: 26 * kr, lineHeight: 34 * kr, fontWeight: '500', color: ink }}>
          {rest.name}
        </Text>
        {time.length > 0 && (
          <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 2 * kr }}>
            <Icon name="bolt_rounded" color="#1E8E3E" size={28 * kr} />
            <View style={{ width: 6 * kr }} />
            <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: 23 * kr, lineHeight: 30 * kr, fontWeight: '500', color: '#1E8E3E' }}>
              {time}
            </Text>
          </View>
        )}
      </Pressable>
    );
  };

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingHorizontal: inset ?? 24 * kr, paddingTop: 28 * kr, paddingBottom: 6 * kr }}
    >
      {columns.map((col, i) => (
        <View key={col.map((r) => r.id).join('_')} style={{ width: cardW, marginLeft: i === 0 ? 0 : 26 * kr }}>
          {col.map((rest, j) => (
            <View key={rest.id} style={{ marginTop: j === 0 ? 0 : 44 * kr }}>
              {card(rest)}
            </View>
          ))}
        </View>
      ))}
    </ScrollView>
  );
}
