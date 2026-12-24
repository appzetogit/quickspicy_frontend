import { rupees } from '../../../core/utils/money';
import React from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';
import { Haptics } from '../../../core/utils/haptics';
import { AppColors, Colors, usePalette } from '../../branding/app_colors';
import { SmartImage, ImageCategory } from '../../common_widgets/smart_image';
import type { FoodModel } from '../../../data/models/food_model';

interface FeaturedDishCardProps {
  food: FoodModel;
  onPress: (food: FoodModel) => void;
  isDark: boolean;
}

export function FeaturedDishCard({
  food,
  onPress,
  isDark,
}: FeaturedDishCardProps) {
  const palette = usePalette();

  return (
    <View style={{ marginBottom: 16 }}>
      {/* Featured Dish Card Container */}
      <Pressable
        onPress={() => {
          Haptics.light();
          onPress(food);
        }}
        style={{
          height: 180,
          borderRadius: 16,
          overflow: 'hidden',
          backgroundColor: isDark ? AppColors.surfaceDark : AppColors.surfaceLight,
          borderWidth: 1,
          borderColor: isDark ? AppColors.borderDark : palette.line(AppColors.borderLight),
          shadowColor: '#000',
          shadowOpacity: 0.05,
          shadowRadius: 5,
          shadowOffset: { width: 0, height: 2 },
          elevation: 2,
          position: 'relative',
        }}
      >
        {/* Full Image */}
        <SmartImage
          url={food.imageUrl}
          category={ImageCategory.food}
          fit="cover"
        />

        {/* Top Dark Translucent Dish Info Banner (as in screenshot) */}
        <View
          style={{
            position: 'absolute',
            top: 10,
            left: 10,
            right: 10,
            backgroundColor: 'rgba(18, 18, 18, 0.85)',
            borderRadius: 10,
            paddingVertical: 7,
            paddingHorizontal: 10,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          {/* Left Info */}
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>
            {/* Veg Symbol (green square border with green dot) */}
            <View
              style={{
                width: 14,
                height: 14,
                borderWidth: 1.5,
                borderColor: food.isVeg ? '#16A34A' : '#EF4444',
                borderRadius: 3,
                alignItems: 'center',
                justifyContent: 'center',
                marginRight: 6,
              }}
            >
              <View
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: 3,
                  backgroundColor: food.isVeg ? '#16A34A' : '#EF4444',
                }}
              />
            </View>

            {/* Dish Name */}
            <Text
              numberOfLines={1}
              style={{
                fontSize: 12,
                fontWeight: '700',
                color: Colors.white,
                maxWidth: '60%',
              }}
            >
              {food.name}
            </Text>

            <Text style={{ fontSize: 12, color: '#94A3B8', marginHorizontal: 4 }}>•</Text>

            {/* Price */}
            <Text style={{ fontSize: 12.5, fontWeight: '800', color: Colors.white }}>
              {rupees(food.price)}
            </Text>

            {/* Original Price */}
            {food.originalPrice != null && food.originalPrice > food.price && (
              <Text
                style={{
                  fontSize: 11,
                  fontWeight: '600',
                  color: '#94A3B8',
                  textDecorationLine: 'line-through',
                  marginLeft: 5,
                }}
              >
                {rupees(food.originalPrice)}
              </Text>
            )}
          </View>

        </View>
      </Pressable>
    </View>
  );
}
