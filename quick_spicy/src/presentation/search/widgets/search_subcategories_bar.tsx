import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Text } from '../../../ui/Text';
import { Haptics } from '../../../core/utils/haptics';
import { AppColors, usePalette } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import { SmartImage, ImageCategory } from '../../common_widgets/smart_image';
import type { CategoryModel } from '../../../data/models/category_model';

export interface SubCategoryItem {
  id: string;
  label: string;
  imageUrl?: string;
  category?: CategoryModel;
}

interface SearchSubcategoriesBarProps {
  items: SubCategoryItem[];
  selectedId: string;
  onSelect: (item: SubCategoryItem) => void;
  isDark: boolean;
}

export function SearchSubcategoriesBar({
  items,
  selectedId,
  onSelect,
  isDark,
}: SearchSubcategoriesBarProps) {
  const theme = useAppTheme();
  const palette = usePalette();
  const primary = theme.colorScheme.primary || AppColors.primary;

  if (items.length === 0) return null;

  return (
    <View style={{ paddingVertical: 10 }}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 16 }}
        keyboardShouldPersistTaps="handled"
      >
        {items.map((item) => {
          const isSelected = item.id === selectedId;

          return (
            <Pressable
              key={item.id}
              onPress={() => {
                Haptics.light();
                onSelect(item);
              }}
              style={{
                alignItems: 'center',
                marginRight: 18,
              }}
            >
              {/* Circular Avatar */}
              <View
                style={{
                  width: 58,
                  height: 58,
                  borderRadius: 29,
                  overflow: 'hidden',
                  backgroundColor: isDark ? AppColors.cardDark : AppColors.lightContainer,
                  borderWidth: isSelected ? 2 : 1,
                  borderColor: isSelected
                    ? primary
                    : isDark
                      ? AppColors.borderDark
                      : palette.line(AppColors.borderLight),
                  shadowColor: isSelected ? primary : '#000',
                  shadowOpacity: isSelected ? 0.2 : 0.04,
                  shadowRadius: 4,
                  shadowOffset: { width: 0, height: 2 },
                  elevation: isSelected ? 3 : 1,
                }}
              >
                <SmartImage
                  url={item.imageUrl ?? ''}
                  category={ImageCategory.category}
                  width={58}
                  height={58}
                  fit="cover"
                />
              </View>

              {/* Title label */}
              <Text
                numberOfLines={1}
                style={{
                  marginTop: 6,
                  fontSize: 12,
                  fontWeight: isSelected ? '700' : '600',
                  color: isSelected
                    ? isDark
                      ? AppColors.textPrimaryDark
                      : primary
                    : isDark
                      ? AppColors.textSecondaryDark
                      : AppColors.textSecondaryLight,
                  textAlign: 'center',
                  maxWidth: 68,
                }}
              >
                {item.label}
              </Text>

              {/* Active Brand-Themed Underline Indicator */}
              <View
                style={{
                  width: 24,
                  height: 3,
                  borderRadius: 2,
                  backgroundColor: isSelected ? primary : 'transparent',
                  marginTop: 4,
                }}
              />
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}
