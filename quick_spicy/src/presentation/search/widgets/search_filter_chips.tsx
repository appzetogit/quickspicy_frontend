import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Text } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';
import { Haptics } from '../../../core/utils/haptics';
import { AppColors, usePalette, withAlpha } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import { SmartImage, ImageCategory } from '../../common_widgets/smart_image';
import type { CategoryModel } from '../../../data/models/category_model';

interface SearchFilterChipsProps {
  activeFilters: Set<string>;
  /** Quick filters that keep at least one result; others are not offered. */
  availableFilters: Set<string>;
  onToggleFilter: (filterId: string) => void;
  onOpenFiltersModal: () => void;
  categories?: CategoryModel[];
  onSelectCategory?: (category: CategoryModel) => void;
  isDark: boolean;
}

export function SearchFilterChips({
  activeFilters,
  availableFilters,
  onToggleFilter,
  onOpenFiltersModal,
  categories = [],
  onSelectCategory,
  isDark,
}: SearchFilterChipsProps) {
  const theme = useAppTheme();
  const palette = usePalette();
  const primary = theme.colorScheme.primary || AppColors.primary;

  const bg = isDark ? AppColors.surfaceDark : AppColors.surfaceLight;
  const border = isDark ? AppColors.borderDark : palette.line(AppColors.borderLight);
  const textDark = isDark ? AppColors.textPrimaryDark : AppColors.textPrimaryLight;

  const renderFilterButton = ({
    id,
    label,
    icon,
    iconColor,
    imageUrl,
    hasDropdown,
    onPress,
  }: {
    id: string;
    label: string;
    icon?: string;
    iconColor?: string;
    imageUrl?: string;
    hasDropdown?: boolean;
    onPress?: () => void;
  }) => {
    const isSelected = activeFilters.has(id);
    // A chip that would empty the list is not offered (an active one stays, so it can be turned off).
    if (onPress == null && !isSelected && !availableFilters.has(id)) return null;

    return (
      <Pressable
        key={id}
        onPress={() => {
          Haptics.light();
          if (onPress) onPress();
          else onToggleFilter(id);
        }}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          paddingHorizontal: 12,
          paddingVertical: 7,
          borderRadius: 10,
          backgroundColor: isSelected
            ? isDark
              ? withAlpha(primary, 0.25)
              : withAlpha(primary, 0.08)
            : bg,
          borderWidth: 1,
          borderColor: isSelected ? primary : border,
          marginRight: 8,
          shadowColor: '#000',
          shadowOpacity: 0.02,
          shadowRadius: 2,
          shadowOffset: { width: 0, height: 1 },
          elevation: 1,
        }}
      >
        {imageUrl ? (
          <View
            style={{
              width: 18,
              height: 18,
              borderRadius: 9,
              overflow: 'hidden',
              marginRight: 6,
            }}
          >
            <SmartImage
              url={imageUrl}
              category={ImageCategory.category}
              width={18}
              height={18}
              fit="cover"
            />
          </View>
        ) : null}

        {icon ? (
          <View style={{ marginRight: 6 }}>
            <Icon
              name={icon}
              size={15}
              color={iconColor ?? (isSelected ? primary : palette.fg(AppColors.textSecondaryLight))}
            />
          </View>
        ) : null}

        <Text
          style={{
            fontSize: 12.5,
            fontWeight: isSelected ? '700' : '600',
            color: isSelected ? primary : textDark,
          }}
        >
          {label}
        </Text>

        {hasDropdown && (
          <View style={{ marginLeft: 4 }}>
            <Icon name="arrow_drop_down" size={18} color={textDark} />
          </View>
        )}
      </Pressable>
    );
  };

  return (
    <View style={{ marginBottom: 12 }}>
      {/* Row 1 */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 8 }}
        keyboardShouldPersistTaps="handled"
      >
        {renderFilterButton({
          id: 'filter_dialog',
          label: 'Filters',
          icon: 'tune',
          hasDropdown: true,
          onPress: onOpenFiltersModal,
        })}
        {renderFilterButton({
          id: 'pure_veg',
          label: 'Pure Veg',
          icon: 'circle_outlined',
          iconColor: '#16A34A',
        })}
        {renderFilterButton({
          id: 'great_offers',
          label: 'Great Offers',
          icon: 'local_offer_outlined',
          iconColor: primary,
        })}
        {renderFilterButton({
          id: 'rating_4',
          label: 'Rating 4.0+',
          icon: 'star_rounded',
          iconColor: AppColors.ratingStar,
        })}
        {/* Dynamic Category Chips from Backend */}
        {categories.slice(0, 5).map((cat) =>
          renderFilterButton({
            id: `cat_${cat.id}`,
            label: cat.name,
            imageUrl: cat.imageUrl,
            onPress: () => {
              if (onSelectCategory) onSelectCategory(cat);
              else onToggleFilter(`cat_${cat.id}`);
            },
          }),
        )}
      </ScrollView>

      {/* Row 2 */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 16 }}
        keyboardShouldPersistTaps="handled"
      >
        {renderFilterButton({
          id: 'near_fast',
          label: 'Near & Fast',
          icon: 'bolt',
          iconColor: '#16A34A',
        })}
        {renderFilterButton({
          id: 'free_delivery',
          label: 'Free Delivery',
          icon: 'delivery_dining',
          iconColor: '#2563EB',
        })}
      </ScrollView>
    </View>
  );
}
