import React from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Haptics } from '../../../core/utils/haptics';
import type { CategoryModel } from '../../../data/models/category_model';
import type { RestaurantModel } from '../../../data/models/restaurant_model';
import { useWatch } from '../../../core/state/riverpod';
import { AppColors, Colors, usePalette } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import { ImageCategory, SmartImage } from '../../common_widgets/smart_image';
import { backOr } from '../../navigation/back_navigation';
import { RouteNames } from '../../navigation/route_names';
import { homeViewModelProvider } from '../viewmodels/home_viewmodel';
import { HomeFilterArgs } from './home_filter_screen';
import { Icon } from '../../../ui/Icon';
import { Text } from '../../../ui/Text';
import { router } from '../../../ui/router';
import { sp } from '../../../ui/screen_util';

/** Opens the restaurants for one category — shared by Home's category row and this screen. */
export function openCategory(cat: CategoryModel) {
  const n = cat.name.toLowerCase();
  void router.push(
    RouteNames.homeFilter,
    new HomeFilterArgs({
      title: cat.name,
      categoryId: cat.id || null,
      emptyMessage: `No restaurants serving ${cat.name} near you right now.`,
      matches: (r: RestaurantModel) =>
        r.name.toLowerCase().includes(n) ||
        r.tags.some((t: string) => t.toLowerCase().includes(n)) ||
        r.restaurantTags.some((t: string) => t.toLowerCase().includes(n)),
    }),
  );
}

const COLUMNS = 3;

/** Home → Categories → "See All": every category in a grid. */
export function AllCategoriesScreen() {
  const theme = useAppTheme();
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const isDark = theme.isDark;
  const textColor = isDark ? Colors.white : AppColors.textPrimaryLight;
  const categories: CategoryModel[] = useWatch(homeViewModelProvider.select((s) => s.categories)).value ?? [];

  return (
    <View style={{ flex: 1, backgroundColor: isDark ? AppColors.backgroundDark : palette.bg(AppColors.backgroundLight) }}>
      <View style={{ paddingTop: insets.top, backgroundColor: isDark ? AppColors.surfaceDark : palette.bg(Colors.white) }}>
        <View style={{ height: 56, flexDirection: 'row', alignItems: 'center' }}>
          <Pressable
            onPress={() => backOr()}
            hitSlop={4}
            style={{ width: 48, height: 48, marginLeft: 4, alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name="arrow_back_rounded" color={textColor} size={24} />
          </Pressable>
          <View style={{ flex: 1, alignItems: 'center', paddingHorizontal: 8 }}>
            <Text numberOfLines={1} style={{ color: textColor, fontWeight: '700', fontSize: sp(17) }}>
              All Categories
            </Text>
          </View>
          <View style={{ width: 52 }} />
        </View>
      </View>

      <FlatList
        data={categories}
        numColumns={COLUMNS}
        keyExtractor={(c, i) => `${c.id}_${i}`}
        contentContainerStyle={{ padding: 12, paddingBottom: insets.bottom + 24 }}
        ListEmptyComponent={
          <Text style={{ textAlign: 'center', marginTop: 48, color: textColor, opacity: 0.6 }}>No categories available</Text>
        }
        renderItem={({ item }) => (
          <Pressable
            onPress={() => {
              Haptics.light();
              openCategory(item);
            }}
            style={{ width: `${100 / COLUMNS}%`, alignItems: 'center', paddingVertical: 10, paddingHorizontal: 4 }}
          >
            <View style={{ width: 84, height: 84, borderRadius: 42, overflow: 'hidden' }}>
              <SmartImage url={item.imageUrl} category={ImageCategory.category} width={84} height={84} />
            </View>
            <Text numberOfLines={2} style={{ marginTop: 8, textAlign: 'center', fontSize: 13, fontWeight: '500', color: textColor }}>
              {item.name}
            </Text>
          </Pressable>
        )}
      />
    </View>
  );
}
