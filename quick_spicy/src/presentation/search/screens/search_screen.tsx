import { rupees } from '../../../core/utils/money';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Keyboard,
  Pressable,
  ScrollView,
  TextInput,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';

import { SkeletonRestaurants } from '../../common_widgets/skeleton_loading';
import { Text } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';
import { router } from '../../../ui/router';
import { usePopScope } from '../../../ui/pop_scope';
import { useProviderRef, useWatch } from '../../../core/state/riverpod';
import { Haptics } from '../../../core/utils/haptics';
import { AppAnalytics } from '../../../platform/analytics/app_analytics';
import type { CategoryModel } from '../../../data/models/category_model';
import { FoodModel } from '../../../data/models/food_model';
import { RestaurantModel } from '../../../data/models/restaurant_model';
import { SearchResultType } from '../../../domain/model/search_result';
import { AppColors, Colors, usePalette, withAlpha } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import { RouteNames } from '../../navigation/route_names';
import { AppRefreshIndicator } from '../../common_widgets/app_refresh_indicator';
import { AppSnackbar } from '../../common_widgets/app_snackbar';
import { ImageCategory, SmartImage } from '../../common_widgets/smart_image';
import { orderablePromoBannersProvider, promoBannersProvider } from '../../home/viewmodels/banners_viewmodel';
import { homeViewModelProvider } from '../../home/viewmodels/home_viewmodel';
import { PromoBannerCarousel } from '../../home/widgets/promo_banner_carousel';
import { FoodDetailSheet } from '../../restaurant/widgets/food_detail_sheet';
import { searchViewModelProvider } from '../viewmodels/search_viewmodel';
import { VoiceSearchDialog } from '../widgets/voice_search_dialog';
import {
  SearchSubcategoriesBar,
  type SubCategoryItem,
} from '../widgets/search_subcategories_bar';
import { SearchFilterChips } from '../widgets/search_filter_chips';
import { RecommendedRail } from '../../home/widgets/recommended_rail';
import { FeaturedDishCard } from '../widgets/featured_dish_card';
import { FilterBottomSheet, type FilterOptions } from '../widgets/filter_bottom_sheet';
import { HomeFilterArgs } from '../../home/screens/home_filter_screen';
import { UserLocation } from '../../home/viewmodels/user_location_provider';
import { catalogRemoteDataSourceProvider } from '../../../di/catalog_providers';
import type { SearchSuggestions } from '../../../data/datasources/catalog_remote_datasource';

export interface SearchScreenProps {
  initialMode?: any;
  initialQuery?: string | null;
}

export function SearchScreen({ initialQuery }: SearchScreenProps) {
  const ref = useProviderRef();
  const theme = useAppTheme();
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const isDark = theme.isDark;
  const primary = theme.colorScheme.primary || AppColors.primary;

  // Search input state - purely based on initialQuery (or empty)
  const [inputText, setInputText] = useState(initialQuery ?? '');
  const [isInputFocused, setIsInputFocused] = useState(false);
  const inputRef = useRef<TextInput | null>(null);

  // Sub-category and filters state
  const [selectedSubCatId, setSelectedSubCatId] = useState<string>('');
  const [activeFilters, setActiveFilters] = useState<Set<string>>(new Set());
  const [filterOptions, setFilterOptions] = useState<FilterOptions>({
    sortBy: 'relevance',
    pureVeg: false,
    nearAndFast: false,
    rating4Plus: false,
  });

  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const searchState = useWatch(searchViewModelProvider);
  const homeState = useWatch(homeViewModelProvider);
  const recentSearches = searchState.recentSearches;
  const categories: CategoryModel[] = homeState.categories.value ?? [];
  const banners = useWatch(orderablePromoBannersProvider);

  const vm = () => ref.read(searchViewModelProvider.notifier);

  // Type-ahead from the server: "<q> — See all restaurants" and the dish
  // varieties on sale near the customer. Debounced, and an answer for an
  // older query is dropped. Nothing here is saved as a recent search.
  const [suggest, setSuggest] = useState<{ q: string; data: SearchSuggestions } | null>(null);
  useEffect(() => {
    const q = inputText.trim();
    if (q.length < 3) {
      setSuggest(null);
      return;
    }
    let live = true;
    const t = setTimeout(() => {
      const here = UserLocation.discoveryPoint;
      ref
        .read(catalogRemoteDataSourceProvider)
        .suggest(q, { lat: here?.lat, lng: here?.lng })
        .then((data) => live && setSuggest({ q, data }))
        .catch(() => live && setSuggest(null));
    }, 300);
    return () => {
      live = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inputText]);

  // A second tap while the first is still navigating/searching is ignored, so
  // a double tap never opens two screens or saves the search twice.
  const lastTap = useRef(0);
  const once = (fn: () => void) => {
    const now = Date.now();
    if (now - lastTap.current < 800) return;
    lastTap.current = now;
    fn();
  };

  // Run initial query if passed
  useEffect(() => {
    const q = (initialQuery ?? '').trim();
    if (q.length > 0) {
      setInputText(q);
      requestAnimationFrame(() => {
        if (!mounted.current) return;
        void vm().submitQuery(q);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuery]);

  const goBack = () => {
    if (router.canPop()) router.pop();
    else router.go(RouteNames.home);
  };

  usePopScope({
    canPop: false,
    onPopInvoked: (didPop) => {
      if (didPop) return;
      goBack();
    },
  });

  const openFoodDetail = (food: FoodModel) => {
    Haptics.light();
    void FoodDetailSheet.show(food);
  };

  const openRestaurantDetail = (restaurant?: RestaurantModel) => {
    Haptics.light();
    if (!restaurant) return;
    void router.push(RouteNames.restaurantDetail, restaurant);
  };

  // ---- Filter Handlers ----
  const handleToggleFilter = (filterId: string) => {
    setActiveFilters((prev) => {
      const next = new Set(prev);
      if (next.has(filterId)) next.delete(filterId);
      else next.add(filterId);
      return next;
    });
  };

  const handleOpenFiltersModal = () => {
    Haptics.light();
    void FilterBottomSheet.show(filterOptions, (newOpts) => {
      setFilterOptions(newOpts);
      setActiveFilters((prev) => {
        const next = new Set(prev);
        if (newOpts.pureVeg) next.add('pure_veg');
        else next.delete('pure_veg');
        if (newOpts.nearAndFast) next.add('near_fast');
        else next.delete('near_fast');
        if (newOpts.rating4Plus) next.add('rating_4');
        else next.delete('rating_4');
        return next;
      });
    });
  };

  // ---- Dynamic Sub-Categories derived 100% from backend ----
  const subCategoryItems: SubCategoryItem[] = useMemo(() => {
    const list: SubCategoryItem[] = [];
    const seen = new Set<string>();

    // 1. Extract categories from matched dishes in search results
    const dishes = searchState.results
      .filter((r) => r.type === SearchResultType.food)
      .map((r) => r.rawItem)
      .filter((x): x is FoodModel => x instanceof FoodModel);

    for (const d of dishes) {
      const cat = d.categoryName.trim();
      if (cat.length > 0 && !seen.has(cat.toLowerCase())) {
        seen.add(cat.toLowerCase());
        list.push({
          id: `cat_${cat.toLowerCase()}`,
          label: cat,
          imageUrl: d.categoryImage || d.imageUrl,
        });
      }
    }

    // 2. Add backend categories from homeState
    for (const c of categories) {
      if (!seen.has(c.name.toLowerCase())) {
        seen.add(c.name.toLowerCase());
        list.push({
          id: c.id,
          label: c.name,
          imageUrl: c.imageUrl,
          category: c,
        });
      }
    }

    return list;
  }, [searchState.results, categories]);

  // The highlighted subcategory is the one the current search is for — none
  // when the query is something else, rather than whichever came first.
  useEffect(() => {
    const q = inputText.trim().toLowerCase();
    const match = subCategoryItems.find((i) => i.label.trim().toLowerCase() === q);
    setSelectedSubCatId(match?.id ?? '');
  }, [subCategoryItems, inputText]);

  // ---- Restaurants matching the query: the search hits, then nearby ones whose name or cuisine matches ----
  const matchedRestaurants: RestaurantModel[] = useMemo(() => {
    const list: RestaurantModel[] = [];
    const seen = new Set<string>();
    const hits = searchState.results
      .filter((res) => res.type === SearchResultType.restaurant)
      .map((res) => res.rawItem)
      .filter((x): x is RestaurantModel => x instanceof RestaurantModel);
    for (const r of hits) {
      if (!seen.has(r.id)) {
        seen.add(r.id);
        list.push(r);
      }
    }
    const q = inputText.trim().toLowerCase();
    if (q.length > 0) {
      for (const r of homeState.nearbyRestaurants.value ?? []) {
        if (!seen.has(r.id) && (r.name.toLowerCase().includes(q) || r.tags.some((t) => t.toLowerCase().includes(q)))) {
          seen.add(r.id);
          list.push(r);
        }
      }
    }
    return list;
  }, [searchState.results, homeState.nearbyRestaurants.value, inputText]);

  /** What each quick filter keeps. A chip is only offered when it keeps at least one match. */
  const filterTests: Record<string, (r: RestaurantModel) => boolean> = {
    pure_veg: (r) => r.isPureVeg,
    great_offers: (r) => r.offerBadges.length > 0,
    rating_4: (r) => r.rating >= 4.0,
    near_fast: (r) => r.isNearAndFast,
    free_delivery: (r) => r.isFreeDelivery || r.freeDeliveryAbove != null,
  };
  const availableFilters = new Set(
    Object.keys(filterTests).filter((id) => matchedRestaurants.some(filterTests[id])),
  );

  const filterOn = (id: string) =>
    activeFilters.has(id) ||
    (id === 'pure_veg' && filterOptions.pureVeg) ||
    (id === 'near_fast' && filterOptions.nearAndFast) ||
    (id === 'rating_4' && filterOptions.rating4Plus);
  /** A restaurant passes every filter the customer has switched on. */
  const passesFilters = (r: RestaurantModel) => Object.keys(filterTests).every((id) => !filterOn(id) || filterTests[id](r));

  const allRestaurantsList: RestaurantModel[] = useMemo(() => {
    let list = matchedRestaurants.filter(passesFilters);
    if (filterOptions.sortBy === 'rating') list = [...list].sort((a, b) => b.rating - a.rating);
    else if (filterOptions.sortBy === 'costLowHigh') list = [...list].sort((a, b) => a.priceForOne - b.priceForOne);
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchedRestaurants, activeFilters, filterOptions]);

  /** Recommended: the open matches, best rated first. */
  const recommendedRestaurants: RestaurantModel[] = useMemo(
    () => allRestaurantsList.filter((r) => r.isOpen && r.isDeliverable).sort((a, b) => b.rating - a.rating).slice(0, 10),
    [allRestaurantsList],
  );

  // ---- Dynamic Featured Dish from backend ----
  const featuredDish: FoodModel | null = useMemo(() => {
    const dishes = searchState.results
      .filter((r) => r.type === SearchResultType.food)
      .map((r) => r.rawItem)
      .filter((x): x is FoodModel => x instanceof FoodModel);

    if (dishes.length > 0) {
      if (selectedSubCatId) {
        const subCatMatch = dishes.find(
          (d) =>
            d.categoryName.toLowerCase().includes(selectedSubCatId.toLowerCase()) ||
            d.name.toLowerCase().includes(selectedSubCatId.toLowerCase()),
        );
        if (subCatMatch) return subCatMatch;
      }
      return dishes[0];
    }

    const q = inputText.trim().toLowerCase();
    if (q.length > 0) {
      const popular = homeState.popularFoods.value ?? [];
      const popularMatch = popular.find(
        (f) => f.name.toLowerCase().includes(q) || f.categoryName.toLowerCase().includes(q),
      );
      if (popularMatch) return popularMatch;
    }

    return null;
  }, [searchState.results, homeState.popularFoods.value, inputText, selectedSubCatId]);

  // ---- Top Search Header ----
  const searchHeader = (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 16,
        paddingVertical: 8,
      }}
    >
      {/* Oblong Search Bar with Back Icon Inside */}
      <View
        style={{
          flex: 1,
          height: 48,
          borderRadius: 14,
          borderWidth: 1.2,
          borderColor: isDark ? AppColors.borderDark : palette.line('#E5E7EB'),
          backgroundColor: isDark ? AppColors.surfaceDark : AppColors.surfaceLight,
          flexDirection: 'row',
          alignItems: 'center',
          paddingHorizontal: 12,
          shadowColor: isInputFocused ? primary : '#000',
          shadowOpacity: isInputFocused ? 0.15 : 0.04,
          shadowRadius: 4,
          shadowOffset: { width: 0, height: 2 },
          elevation: 2,
        }}
      >
        {/* Back Button `<` */}
        <Pressable
          onPress={() => {
            Haptics.light();
            goBack();
          }}
          hitSlop={10}
          style={{ paddingRight: 10 }}
        >
          <Icon name="arrow_back_ios_new" size={18} color={primary} />
        </Pressable>

        {/* Text Input */}
        <TextInput
          ref={inputRef}
          value={inputText}
          onChangeText={(text) => {
            setInputText(text);
            vm().onQueryChanged(text);
          }}
          onFocus={() => setIsInputFocused(true)}
          onBlur={() => setIsInputFocused(false)}
          placeholder="Search for dishes, restaurants..."
          placeholderTextColor={isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight}
          cursorColor={primary}
          selectionColor={primary}
          returnKeyType="search"
          onSubmitEditing={() => {
            const clean = inputText.trim();
            if (clean.length > 0) {
              void AppAnalytics.search(clean);
              void vm().submitQuery(clean);
            }
          }}
          style={{
            flex: 1,
            fontSize: 15,
            fontWeight: '600',
            color: isDark ? AppColors.textPrimaryDark : AppColors.textPrimaryLight,
            padding: 0,
            margin: 0,
          }}
        />

        {/* Clear Button `✕` */}
        {inputText.length > 0 && (
          <Pressable
            onPress={() => {
              Haptics.light();
              setInputText('');
              vm().clearQuery();
            }}
            hitSlop={10}
            style={{ paddingLeft: 8 }}
          >
            <Icon
              name="close_rounded"
              size={18}
              color={isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight}
            />
          </Pressable>
        )}
      </View>

      <View style={{ width: 10 }} />

      {/* Standalone Circular Mic Button */}
      <Pressable
        onPress={async () => {
          Haptics.light();
          const spoken = await VoiceSearchDialog.show();
          if (spoken == null || spoken.trim().length === 0 || !mounted.current) return;
          setInputText(spoken.trim());
          void vm().submitQuery(spoken.trim());
        }}
        style={{
          width: 48,
          height: 48,
          borderRadius: 24,
          backgroundColor: isDark ? AppColors.surfaceDark : AppColors.surfaceLight,
          borderWidth: 1.2,
          borderColor: isDark ? AppColors.borderDark : palette.line(AppColors.borderLight),
          alignItems: 'center',
          justifyContent: 'center',
          shadowColor: '#000',
          shadowOpacity: 0.05,
          shadowRadius: 4,
          shadowOffset: { width: 0, height: 2 },
          elevation: 2,
        }}
      >
        <Icon name="mic" size={22} color={primary} />
      </Pressable>
    </View>
  );

  // ---- Suggestions dropdown (when typing) ----
  const openSeeAll = (query: string, label: string) =>
    once(() => {
      Haptics.light();
      Keyboard.dismiss();
      void AppAnalytics.search(query);
      void vm().submitQuery(query);
      const title = label.split(' — ')[0] || query;
      void router.push(
        RouteNames.homeFilter,
        new HomeFilterArgs({
          title,
          searchQuery: query,
          emptyMessage: `No restaurant near you is serving ${title} right now. Try another dish or change your address.`,
          emptyIcon: 'search_off_rounded',
          matches: passesFilters,
        }),
      );
    });

  const pickVariety = (query: string) =>
    once(() => {
      Haptics.light();
      Keyboard.dismiss();
      setInputText(query);
      void AppAnalytics.search(query);
      void vm().submitQuery(query);
    });

  const buildSuggestions = () => {
    const query = inputText.trim();
    if (query.length < 3 || !isInputFocused || suggest == null || suggest.q !== query) return null;
    const { seeAll, varieties, noResults } = suggest.data;
    if (!noResults && seeAll == null && varieties.length === 0) return null;

    const ink = isDark ? Colors.white : AppColors.textPrimaryLight;
    const muted = isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight;
    const divider = isDark ? AppColors.borderDark : palette.line(AppColors.dividerLight);
    const plural = (n: number) => `${n} restaurant${n === 1 ? '' : 's'}`;
    const dietColor = (t: string) => (t === 'Veg' ? '#16A34A' : t === 'Egg' ? '#D97706' : t === 'Non-Veg' ? '#DC2626' : null);

    return (
      <View
        style={{
          marginHorizontal: 16,
          marginBottom: 10,
          maxHeight: 380,
          backgroundColor: isDark ? AppColors.surfaceDark : AppColors.surfaceLight,
          borderRadius: 14,
          borderWidth: 1,
          borderColor: isDark ? AppColors.borderDark : palette.line(AppColors.borderLight),
          shadowColor: '#000',
          shadowOpacity: 0.06,
          shadowRadius: 6,
          shadowOffset: { width: 0, height: 2 },
          elevation: 4,
          overflow: 'hidden',
        }}
      >
        <ScrollView keyboardShouldPersistTaps="handled" bounces={false}>
          {noResults && (
            <View style={{ paddingHorizontal: 14, paddingVertical: 14, flexDirection: 'row', alignItems: 'center' }}>
              <Icon name="search_off_rounded" size={18} color={muted} />
              <View style={{ width: 10 }} />
              <Text style={{ flex: 1, fontSize: 13, color: muted }}>
                {`Nothing matching "${query}" is available near you right now.`}
              </Text>
            </View>
          )}

          {seeAll != null && (
            <Pressable
              onPress={() => openSeeAll(seeAll.query, seeAll.label)}
              style={({ pressed }) => ({
                paddingHorizontal: 14,
                paddingVertical: 12,
                flexDirection: 'row',
                alignItems: 'center',
                backgroundColor: pressed ? withAlpha(primary, 0.12) : withAlpha(primary, 0.06),
              })}
            >
              <View
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 17,
                  backgroundColor: withAlpha(primary, 0.14),
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Icon name="storefront_rounded" size={18} color={primary} />
              </View>
              <View style={{ width: 12 }} />
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={{ fontSize: 14, fontWeight: '700', color: ink }}>
                  {seeAll.label}
                </Text>
                <Text style={{ fontSize: 11.5, color: muted, marginTop: 1 }}>{`Serving now · ${plural(seeAll.restaurantCount)}`}</Text>
              </View>
              <Icon name="chevron_right_rounded" size={22} color={primary} />
            </Pressable>
          )}

          {varieties.map((v, i) => {
            const dot = dietColor(v.foodType);
            return (
              <Pressable
                key={v.query}
                onPress={() => pickVariety(v.query)}
                style={({ pressed }) => ({
                  paddingHorizontal: 14,
                  paddingVertical: 11,
                  flexDirection: 'row',
                  alignItems: 'center',
                  borderTopWidth: i === 0 && seeAll == null && !noResults ? 0 : 1,
                  borderTopColor: divider,
                  backgroundColor: pressed ? withAlpha(primary, 0.06) : 'transparent',
                })}
              >
                {dot != null ? (
                  <View
                    style={{
                      width: 14,
                      height: 14,
                      borderWidth: 1.2,
                      borderColor: dot,
                      borderRadius: 3,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: dot }} />
                  </View>
                ) : (
                  <Icon name="search_rounded" size={14} color={primary} />
                )}
                <View style={{ width: 12 }} />
                <Text numberOfLines={1} style={{ flex: 1, fontSize: 13.5, fontWeight: '600', color: ink }}>
                  {v.name}
                </Text>
                <Text style={{ fontSize: 11.5, color: muted, marginLeft: 8 }}>{plural(v.restaurantCount)}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    );
  };

  // ---- Recent Searches (shown when query is empty) ----
  const recentSearchesSection =
    recentSearches.length === 0 ? null : (
      <View style={{ marginBottom: 16 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={{ fontSize: 14, fontWeight: '800', color: isDark ? Colors.white : AppColors.textPrimaryLight }}>
            Recent Searches
          </Text>
          <Pressable
            onPress={() => {
              Haptics.light();
              void vm().clearRecentSearches();
            }}
          >
            <Text style={{ fontSize: 12, fontWeight: '700', color: primary }}>Clear All</Text>
          </Pressable>
        </View>
        <View style={{ height: 10 }} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          {recentSearches.map((s) => (
            <Pressable
              key={s}
              onPress={() => {
                Haptics.light();
                setInputText(s);
                void vm().submitQuery(s);
              }}
            >
              <View
                style={{
                  marginRight: 8,
                  paddingHorizontal: 12,
                  paddingVertical: 6,
                  backgroundColor: isDark ? AppColors.surfaceDark : AppColors.surfaceLight,
                  borderRadius: 20,
                  borderWidth: 1,
                  borderColor: isDark ? AppColors.borderDark : palette.line(AppColors.borderLight),
                  flexDirection: 'row',
                  alignItems: 'center',
                }}
              >
                <Icon name="access_time_rounded" size={13} color={palette.fg(AppColors.textSecondaryLight)} />
                <View style={{ width: 6 }} />
                <Text style={{ fontSize: 12, fontWeight: '600', color: isDark ? Colors.white : AppColors.textPrimaryLight }}>{s}</Text>
              </View>
            </Pressable>
          ))}
        </ScrollView>
      </View>
    );

  // ---- Popular Searches (from backend categories) ----
  const popularSearchesSection =
    categories.length === 0 ? null : (
      <View style={{ marginBottom: 16 }}>
        <Text style={{ fontSize: 14, fontWeight: '800', color: isDark ? Colors.white : AppColors.textPrimaryLight }}>
          Popular Searches
        </Text>
        <View style={{ height: 10 }} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          {categories.map((c) => (
            <Pressable
              key={c.id}
              onPress={() => {
                Haptics.light();
                setInputText(c.name);
                void vm().submitQuery(c.name);
              }}
            >
              <View
                style={{
                  width: 72,
                  height: 84,
                  marginRight: 10,
                  overflow: 'hidden',
                  backgroundColor: isDark ? AppColors.cardDark : AppColors.lightContainer,
                  borderRadius: 14,
                }}
              >
                <SmartImage url={c.imageUrl} category={ImageCategory.category} width={72} height={84} fit="cover" />
                <LinearGradient
                  colors={['transparent', 'rgba(0,0,0,0.8)']}
                  locations={[0.45, 1]}
                  start={{ x: 0.5, y: 0 }}
                  end={{ x: 0.5, y: 1 }}
                  style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }}
                />
                <Text
                  numberOfLines={1}
                  style={{
                    position: 'absolute',
                    left: 6,
                    right: 6,
                    bottom: 6,
                    textAlign: 'center',
                    fontSize: 10.5,
                    fontWeight: '800',
                    color: Colors.white,
                  }}
                >
                  {c.name}
                </Text>
              </View>
            </Pressable>
          ))}
        </ScrollView>
      </View>
    );

  const promoBanner = banners.length === 0 ? null : <PromoBannerCarousel banners={banners} />;

  // ---- ALL RESTAURANTS SECTION ----
  const renderAllRestaurantsSection = () => {
    if (allRestaurantsList.length === 0 && !featuredDish) return null;

    return (
      <View style={{ marginTop: 8, marginBottom: 24 }}>
        <Text
          style={{
            fontSize: 13,
            lineHeight: 18,
            fontWeight: '500',
            letterSpacing: 2.4,
            color: isDark ? AppColors.textSecondaryDark : '#6B6B6B',
          }}
        >
          ALL RESTAURANTS
        </Text>

        <Text
          style={{
            fontSize: 13.5,
            fontWeight: '600',
            color: isDark ? AppColors.textSecondaryDark : palette.fg(AppColors.textSecondaryLight),
            marginTop: 4,
            marginBottom: 12,
          }}
        >
          Featured
        </Text>

        {/* Featured Dish Card from backend */}
        {featuredDish && (
          <FeaturedDishCard
            food={featuredDish}
            onPress={openFoodDetail}
            isDark={isDark}
          />
        )}

        {/* Full Restaurant Cards */}
        {allRestaurantsList.map((r) => {
          const hasOffer = r.offerBadges.length > 0;
          const offerText = hasOffer ? r.offerBadges[0] : (r.isFreeDelivery ? 'Free Delivery' : '');
          const cuisineStr = r.tags.join(' • ');

          // Find dishes belonging to this restaurant in backend search hits
          const matchedDishes = searchState.results
            .filter((res) => res.type === SearchResultType.food && res.restaurantId === r.id)
            .map((res) => res.rawItem)
            .filter((x): x is FoodModel => x instanceof FoodModel);

          return (
            <Pressable
              key={r.id}
              onPress={() =>
                r.isOpen
                  ? openRestaurantDetail(r)
                  : AppSnackbar.warning(
                      r.opensLabel.length > 0
                        ? `${r.name} is closed. ${r.opensLabel}.`
                        : `${r.name} is offline right now.`,
                    )
              }
            >
              <View
                style={{
                  marginBottom: 14,
                  padding: 12,
                  backgroundColor: isDark ? AppColors.surfaceDark : AppColors.surfaceLight,
                  borderRadius: 16,
                  borderWidth: 1,
                  borderColor: isDark ? AppColors.borderDark : palette.line(AppColors.borderLight),
                  shadowColor: '#000',
                  shadowOpacity: 0.03,
                  shadowRadius: 3,
                  shadowOffset: { width: 0, height: 2 },
                  elevation: 1,
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
                  {/* Left Cover Image */}
                  <View style={{ width: 104, height: 104, position: 'relative' }}>
                    <View style={{ borderRadius: 14, overflow: 'hidden' }}>
                      <SmartImage
                        url={r.imageUrl}
                        category={ImageCategory.restaurant}
                        width={104}
                        height={104}
                        fit="cover"
                      />
                    </View>
                    {offerText.length > 0 && (
                      <View
                        style={{
                          position: 'absolute',
                          top: 6,
                          left: 6,
                          paddingHorizontal: 5,
                          paddingVertical: 2,
                          backgroundColor: primary,
                          borderRadius: 4,
                        }}
                      >
                        <Text style={{ color: Colors.white, fontSize: 8.5, fontWeight: '900' }}>
                          {offerText}
                        </Text>
                      </View>
                    )}
                  </View>

                  <View style={{ width: 12 }} />

                  {/* Right Details */}
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                      <Text
                        numberOfLines={1}
                        style={{
                          flex: 1,
                          fontSize: 15,
                          fontWeight: '800',
                          color: isDark ? Colors.white : AppColors.textPrimaryLight,
                        }}
                      >
                        {r.name}
                      </Text>

                      {/* Veg / Non-Veg badge */}
                      <View
                        style={{
                          paddingHorizontal: 6,
                          paddingVertical: 2,
                          backgroundColor: r.isPureVeg ? '#DCFCE7' : '#FEE2E2',
                          borderRadius: 8,
                          flexDirection: 'row',
                          alignItems: 'center',
                          marginLeft: 6,
                        }}
                      >
                        <View
                          style={{
                            width: 5,
                            height: 5,
                            borderRadius: 2.5,
                            backgroundColor: r.isPureVeg ? '#16A34A' : '#EF4444',
                          }}
                        />
                        <View style={{ width: 4 }} />
                        <Text
                          style={{
                            fontSize: 9,
                            fontWeight: '800',
                            color: r.isPureVeg ? '#16A34A' : '#EF4444',
                          }}
                        >
                          {r.isPureVeg ? 'Pure Veg' : 'Non-Veg'}
                        </Text>
                      </View>
                    </View>

                    {r.area.length > 0 && (
                      <Text
                        numberOfLines={1}
                        style={{
                          fontSize: 11,
                          color: isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight,
                          marginTop: 2,
                        }}
                      >
                        {r.area}
                      </Text>
                    )}

                    {cuisineStr.length > 0 && (
                      <Text
                        numberOfLines={1}
                        style={{
                          fontSize: 11,
                          color: isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight,
                          marginTop: 1,
                        }}
                      >
                        {cuisineStr}
                      </Text>
                    )}

                    {!r.isDeliverable && (
                      <Text style={{ fontSize: 11, fontWeight: '700', color: palette.fg('#E11D48'), marginTop: 3 }}>
                        {r.notDeliverableReason ?? 'Outside your delivery area'}
                      </Text>
                    )}

                    <View style={{ height: 6 }} />

                    {/* Rating + Delivery Time Row */}
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                      {r.rating > 0 && (
                        <View
                          style={{
                            paddingHorizontal: 5,
                            paddingVertical: 2,
                            backgroundColor: '#15803D',
                            borderRadius: 4,
                            flexDirection: 'row',
                            alignItems: 'center',
                            marginRight: 8,
                          }}
                        >
                          <Icon name="star_rounded" color={Colors.white} size={10} />
                          <View style={{ width: 2 }} />
                          <Text style={{ color: Colors.white, fontSize: 9.5, fontWeight: '800' }}>
                            {`${r.rating.toFixed(1)} ${r.ratingCountLabel}`.trim()}
                          </Text>
                        </View>
                      )}

                      {r.deliveryTime.length > 0 && (
                        <View style={{ flexDirection: 'row', alignItems: 'center', marginRight: 8 }}>
                          <Icon name="bolt" size={11} color="#16A34A" />
                          <View style={{ width: 2 }} />
                          <Text style={{ fontSize: 11, color: '#16A34A', fontWeight: '700' }}>
                            {r.deliveryTime}
                          </Text>
                        </View>
                      )}

                      {r.priceForOne > 0 && (
                        <Text
                          style={{
                            fontSize: 10,
                            color: isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight,
                            fontWeight: '600',
                          }}
                        >
                          {`₹${r.priceForOne.toFixed(0)} for one`}
                        </Text>
                      )}
                    </View>
                  </View>
                </View>

                {/* Matched Dish Item under restaurant if any */}
                {matchedDishes.length > 0 && (
                  <View
                    style={{
                      marginTop: 10,
                      paddingTop: 8,
                      borderTopWidth: 1,
                      borderTopColor: isDark ? AppColors.borderDark : palette.line(AppColors.dividerLight),
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, marginRight: 8 }}>
                      <View
                        style={{
                          width: 12,
                          height: 12,
                          borderWidth: 1.2,
                          borderColor: matchedDishes[0].isVeg ? '#16A34A' : '#EF4444',
                          borderRadius: 2,
                          alignItems: 'center',
                          justifyContent: 'center',
                          marginRight: 6,
                        }}
                      >
                        <View
                          style={{
                            width: 5,
                            height: 5,
                            borderRadius: 2.5,
                            backgroundColor: matchedDishes[0].isVeg ? '#16A34A' : '#EF4444',
                          }}
                        />
                      </View>
                      <Text
                        numberOfLines={1}
                        style={{
                          fontSize: 12,
                          fontWeight: '600',
                          color: isDark ? Colors.white : AppColors.textPrimaryLight,
                        }}
                      >
                        {`${matchedDishes[0].name} • ${rupees(matchedDishes[0].price)}`}
                      </Text>
                    </View>
                    <Pressable
                      onPress={(e) => {
                        e.stopPropagation();
                        openFoodDetail(matchedDishes[0]);
                      }}
                      style={{
                        paddingHorizontal: 12,
                        paddingVertical: 4,
                        borderRadius: 8,
                        backgroundColor: withAlpha(primary, 0.08),
                        borderWidth: 1,
                        borderColor: withAlpha(primary, 0.25),
                      }}
                    >
                      <Text style={{ fontSize: 11, fontWeight: '800', color: primary }}>ADD</Text>
                    </Pressable>
                  </View>
                )}
              </View>
            </Pressable>
          );
        })}
      </View>
    );
  };

  const hasQuery = inputText.trim().length > 0;
  const hasResults = recommendedRestaurants.length > 0 || allRestaurantsList.length > 0 || featuredDish != null;

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: isDark ? AppColors.backgroundDark : Colors.white,
        paddingTop: insets.top,
      }}
    >
      <StatusBar style={isDark ? 'light' : 'dark'} />

      {/* Top Search Bar */}
      {searchHeader}

      {/* Suggestions dropdown (if typing 3+ letters) */}
      {buildSuggestions()}

      {/* Main Content Area */}
      <View style={{ flex: 1 }}>
        <AppRefreshIndicator
          onRefresh={async () => {
            const q = inputText.trim();
            if (q.length > 0) await vm().submitQuery(q);
            ref.invalidate(promoBannersProvider);
            await ref.read(homeViewModelProvider.notifier).loadHomeData({ isRefresh: true });
          }}
        >
          <ScrollView
            alwaysBounceVertical
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingBottom: 24 }}
          >
            {hasQuery ? (
              <>
                {/* 1. Dynamic Sub-categories Bar (Derived 100% from backend) */}
                {subCategoryItems.length > 0 && (
                  <SearchSubcategoriesBar
                    items={subCategoryItems}
                    selectedId={selectedSubCatId}
                    onSelect={(item) => {
                      setSelectedSubCatId(item.id);
                      setInputText(item.label);
                      void vm().submitQuery(item.label);
                    }}
                    isDark={isDark}
                  />
                )}

                {/* 2. Filter Chips */}
                <SearchFilterChips
                  activeFilters={activeFilters}
                  availableFilters={availableFilters}
                  onToggleFilter={handleToggleFilter}
                  onOpenFiltersModal={handleOpenFiltersModal}
                  categories={categories}
                  onSelectCategory={(cat) => {
                    setInputText(cat.name);
                    void vm().submitQuery(cat.name);
                  }}
                  isDark={isDark}
                />

                {searchState.isSearching ? (
                  <View style={{ paddingTop: 16 }}>
                    <SkeletonRestaurants count={3} />
                  </View>
                ) : hasResults ? (
                  <View>
                    {/* 3. RECOMMENDED FOR YOU: the same two-row rail as Home */}
                    {recommendedRestaurants.length > 0 && (
                      <View style={{ marginBottom: 24 }}>
                        <Text
                          style={{
                            paddingHorizontal: 16,
                            fontSize: 13,
                            lineHeight: 18,
                            letterSpacing: 2.4,
                            fontWeight: '500',
                            color: isDark ? AppColors.textSecondaryDark : '#6B6B6B',
                          }}
                        >
                          RECOMMENDED FOR YOU
                        </Text>
                        <RecommendedRail restaurants={recommendedRestaurants} onTap={openRestaurantDetail} inset={16} />
                      </View>
                    )}

                    {/* 4. Section: ALL RESTAURANTS with Featured Dish Card & List from backend */}
                    <View style={{ paddingHorizontal: 16 }}>{renderAllRestaurantsSection()}</View>
                  </View>
                ) : (
                  <View style={{ paddingVertical: 48, alignItems: 'center', paddingHorizontal: 20 }}>
                    <Icon name="search_off_rounded" size={48} color={palette.fg(AppColors.textSecondaryLight)} />
                    <View style={{ height: 12 }} />
                    <Text style={{ fontSize: 15, fontWeight: '700', color: isDark ? Colors.white : AppColors.textPrimaryLight }}>
                      {`No results found for "${inputText}"`}
                    </Text>
                    <View style={{ height: 4 }} />
                    <Text
                      style={{
                        fontSize: 12.5,
                        color: isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight,
                        textAlign: 'center',
                      }}
                    >
                      Try searching for a different dish or restaurant
                    </Text>
                  </View>
                )}
              </>
            ) : (
              <View style={{ paddingHorizontal: 16, paddingTop: 10 }}>
                {recentSearchesSection}
                {popularSearchesSection}
                {promoBanner}
              </View>
            )}
          </ScrollView>
        </AppRefreshIndicator>
      </View>
    </View>
  );
}
