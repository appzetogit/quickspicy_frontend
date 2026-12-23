import React, { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Switch,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text, TextInput } from "../../../../ui/Text";
import { Icon } from "../../../../ui/Icon";
import { showDialog, showSnackBar } from "../../../../ui/overlay";
import {
  AsyncValue,
  useProviderRef,
  useWatch,
} from "../../../../core/state/riverpod";
import {
  Colors,
  withAlpha,
} from "../../../../presentation/branding/app_colors";
import {
  useAppTheme,
  type AppThemeData,
} from "../../../../presentation/branding/app_theme";
import { AppColors } from "../../../../config/theme/app_colors";
import { ApiException } from "../../../../core/network/api_exception";
import type { AddonModel } from "../../../addons/domain/addon_model";
import { addonControllerProvider } from "../../../addons/presentation/controllers/addon_controller";
import { showAddonFormSheet } from "../../../addons/presentation/widgets/addon_form_sheet";
import type { FoodItemModel } from "../../../menu_items/domain/food_item_model";
import type { MenuSectionModel } from "../../../menu_items/domain/menu_section_model";
import { menuControllerProvider } from "../../../menu_items/presentation/controllers/menu_controller";
import { showFoodItemFormSheet } from "../../../menu_items/presentation/widgets/food_item_form_sheet";
import { restaurantProfileControllerProvider } from "../../../restaurant_profile/presentation/controllers/restaurant_profile_controller";
import { useGrowingList } from '../../../../core/widgets/use_growing_list';
import { AppRefreshIndicator } from "../../../../core/widgets/app_refresh_indicator";
import { useFloatingNavClearance, useKeyboardOpen } from '../../../../core/widgets/floating_nav_clearance';

enum _StockFilter {
  all = "all",
  inStock = "inStock",
  outOfStock = "outOfStock",
}

type SectionEntry = { section: MenuSectionModel; items: FoodItemModel[] };

const cardShadow = {
  shadowColor: Colors.black,
  shadowOpacity: 0.03,
  shadowRadius: 5,
  shadowOffset: { width: 0, height: 4 },
  elevation: 2,
} as const;

const secondaryText = (theme: AppThemeData) =>
  theme.isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight;
const capitalize = (s: string) =>
  s.length > 0 ? s[0].toUpperCase() + s.substring(1) : s;

function errorMessage(error: unknown): string {
  return error instanceof ApiException
    ? error.message
    : "Something went wrong. Please try again.";
}

function showError(error: unknown): void {
  showSnackBar({
    message: errorMessage(error),
    backgroundColor: AppColors.error,
  });
}

export function InventoryScreen() {
  // The floating nav overlays this screen; keeps the last row reachable.
  const navClearance = useFloatingNavClearance();
  // The "Add item" FAB sits above the nav bar; with the keyboard up it rode
  // on top of the keyboard like a second bar while searching.
  const keyboardOpen = useKeyboardOpen();
  const theme = useAppTheme();
  const ref = useProviderRef();
  const insets = useSafeAreaInsets();

  const [isItemsTab, setIsItemsTab] = useState(true);
  const [search, setSearch] = useState("");
  const [searchText, setSearchText] = useState("");
  const [stockFilter, setStockFilter] = useState<_StockFilter>(
    _StockFilter.all,
  );

  const menuAsync = useWatch(menuControllerProvider);
  const list = useGrowingList(
    menuAsync.value?.reduce((sum, section) => sum + section.items.length, 0) ?? 0,
  );
  const addonsAsync = useWatch(addonControllerProvider);
  const restaurant = useWatch(restaurantProfileControllerProvider).value;

  const filterSections = (sections: MenuSectionModel[]): SectionEntry[] =>
    sections
      .map((section) => {
        const matchesSectionName = section.name.toLowerCase().includes(search);
        const items = section.items.filter((item) => {
          const matchesSearch =
            search.length === 0 ||
            matchesSectionName ||
            item.name.toLowerCase().includes(search);
          const matchesStock =
            stockFilter === _StockFilter.all
              ? true
              : stockFilter === _StockFilter.inStock
                ? item.isAvailable
                : !item.isAvailable;
          return matchesSearch && matchesStock;
        });
        return { section, items };
      })
      .filter((entry) => entry.items.length > 0);

  const filterAddons = (addons: AddonModel[]): AddonModel[] =>
    addons.filter(
      (a) => search.length === 0 || a.name.toLowerCase().includes(search),
    );

  const totalItems =
    menuAsync.value?.reduce((sum, section) => sum + section.items.length, 0) ??
    0;
  const totalAddons = addonsAsync.value?.length ?? 0;
  const focusedItemsCount =
    menuAsync.value == null
      ? totalItems
      : filterSections(menuAsync.value).reduce(
          (sum, entry) => sum + entry.items.length,
          0,
        );
  const focusedAddonsCount =
    addonsAsync.value == null
      ? totalAddons
      : filterAddons(addonsAsync.value).length;

  // ---- App bar -----------------------------------------------------------

  const buildAppBar = () => (
    <View
      style={{
        paddingTop: insets.top,
        backgroundColor: theme.scaffoldBackgroundColor,
      }}
    >
      <View
        style={{
          height: 70,
          paddingHorizontal: 16,
          flexDirection: "row",
          alignItems: "center",
        }}
      >
        <View
          style={{
            width: 45,
            height: 45,
            backgroundColor: AppColors.primary,
            borderRadius: 12,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Icon name="restaurant" color={theme.cardColor} size={24} />
        </View>
        <View style={{ width: 12 }} />
        <View style={{ flex: 1, justifyContent: "center" }}>
          <Text style={{ ...theme.textTheme.titleMedium, fontWeight: "bold" }}>
            {restaurant?.restaurantName ?? "—"}
          </Text>
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <Icon
              name="location_on_outlined"
              size={14}
              color={secondaryText(theme)}
            />
            <View style={{ width: 4 }} />
            <Text
              style={{
                ...theme.textTheme.bodySmall,
                flex: 1,
                color: secondaryText(theme),
                fontSize: 12,
              }}
              numberOfLines={1}
            >
              {restaurant != null && restaurant.fullAddress.length > 0
                ? restaurant.fullAddress
                : "Address not set"}
            </Text>
          </View>
        </View>
      </View>
    </View>
  );

  // ---- Tabs --------------------------------------------------------------

  const buildTabButton = (
    label: string,
    count: number,
    isSelected: boolean,
    onTap: () => void,
  ) => {
    const unselectedText = theme.isDark
      ? AppColors.textPrimaryDark
      : AppColors.textPrimaryLight;
    const variant = theme.isDark
      ? AppColors.surfaceVariantDark
      : AppColors.surfaceVariantLight;
    return (
      <Pressable onPress={onTap} style={{ flex: 1 }}>
        <View
          style={{
            paddingVertical: 14,
            backgroundColor: isSelected
              ? withAlpha(AppColors.primary, 0.15)
              : theme.cardColor,
            borderRadius: 30,
            borderWidth: isSelected ? 0 : 1,
            borderColor: variant,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text
            style={{
              color: isSelected ? AppColors.primary : unselectedText,
              fontWeight: "bold",
              fontSize: 15,
            }}
          >
            {label}
          </Text>
          <View style={{ width: 8 }} />
          <View
            style={{
              paddingHorizontal: 8,
              paddingVertical: 2,
              backgroundColor: isSelected
                ? withAlpha(AppColors.primary, 0.3)
                : variant,
              borderRadius: 12,
            }}
          >
            <Text
              style={{
                color: isSelected ? AppColors.primaryDark : unselectedText,
                fontWeight: "bold",
                fontSize: 12,
              }}
            >
              {`${count}`}
            </Text>
          </View>
        </View>
      </Pressable>
    );
  };

  const buildTopTabs = () => (
    <View
      style={{
        paddingHorizontal: 16,
        paddingVertical: 8,
        flexDirection: "row",
      }}
    >
      {buildTabButton("All items", totalItems, isItemsTab, () =>
        setIsItemsTab(true),
      )}
      <View style={{ width: 12 }} />
      {buildTabButton("Add-ons", totalAddons, !isItemsTab, () =>
        setIsItemsTab(false),
      )}
    </View>
  );

  // ---- Search + filters --------------------------------------------------

  const buildFilterChip = (label: string, filter: _StockFilter) => {
    const isSelected = stockFilter === filter;
    return (
      <Pressable onPress={() => setStockFilter(filter)}>
        <View
          style={{
            paddingHorizontal: 16,
            paddingVertical: 10,
            backgroundColor: isSelected
              ? withAlpha(AppColors.primary, 0.15)
              : theme.isDark
                ? AppColors.surfaceVariantDark
                : AppColors.backgroundLight,
            borderRadius: 20,
            borderWidth: 1,
            borderColor: isSelected
              ? withAlpha(AppColors.primary, 0.3)
              : AppColors.surfaceVariantLight,
          }}
        >
          <Text
            style={{
              color: isSelected
                ? AppColors.primary
                : AppColors.textSecondaryLight,
              fontWeight: "bold",
              fontSize: 13,
            }}
          >
            {label}
          </Text>
        </View>
      </Pressable>
    );
  };

  const buildSearchAndFilters = () => (
    <View
      style={{
        marginHorizontal: 16,
        padding: 16,
        backgroundColor: theme.cardColor,
        borderRadius: 20,
        ...cardShadow,
      }}
    >
      <Text style={{ ...theme.textTheme.titleMedium, fontWeight: "bold" }}>
        Search and manage menu inventory
      </Text>
      <View style={{ height: 4 }} />
      <Text
        style={{ ...theme.textTheme.bodySmall, color: secondaryText(theme) }}
      >
        {isItemsTab
          ? `${focusedItemsCount} item(s) in focus`
          : `${focusedAddonsCount} add-on(s) in focus`}
      </Text>
      <View style={{ height: 16 }} />
      <View
        style={{
          height: 48,
          borderRadius: 30,
          backgroundColor: theme.isDark
            ? AppColors.surfaceVariantDark
            : AppColors.backgroundLight,
          flexDirection: "row",
          alignItems: "center",
        }}
      >
        <View style={{ width: 48, alignItems: "center" }}>
          <Icon name="search" color={secondaryText(theme)} />
        </View>
        <TextInput
          value={searchText}
          onChangeText={(value) => {
            setSearchText(value);
            setSearch(value.trim().toLowerCase());
          }}
          returnKeyType="search"
          placeholder={
            isItemsTab ? "Search categories or menu items" : "Search add-ons"
          }
          placeholderTextColor={theme.hintColor}
          style={{ flex: 1, height: "100%", paddingVertical: 0, fontSize: 16 }}
        />
        {searchText.length === 0 ? null : (
          <Pressable
            onPress={() => {
              setSearchText("");
              setSearch("");
            }}
            style={{
              width: 48,
              height: 48,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon name="close" size={18} color={secondaryText(theme)} />
          </Pressable>
        )}
      </View>
      {isItemsTab ? (
        <>
          <View style={{ height: 16 }} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={{ flexDirection: "row" }}>
              {buildFilterChip("All", _StockFilter.all)}
              <View style={{ width: 8 }} />
              {buildFilterChip("In stock", _StockFilter.inStock)}
              <View style={{ width: 8 }} />
              {buildFilterChip("Out of stock", _StockFilter.outOfStock)}
            </View>
          </ScrollView>
        </>
      ) : null}
    </View>
  );

  // ---- Shared bits -------------------------------------------------------

  const loadingView = () => (
    <View style={{ padding: 48, alignItems: "center" }}>
      <ActivityIndicator color={AppColors.primary} />
    </View>
  );

  const errorView = (text: string) => (
    <View style={{ padding: 24 }}>
      <Text style={{ textAlign: "center" }}>{text}</Text>
    </View>
  );

  const buildEmptyCard = (message: string) => (
    <View
      style={{
        marginHorizontal: 16,
        padding: 32,
        backgroundColor: theme.cardColor,
        borderRadius: 20,
        alignItems: "center",
      }}
    >
      <Text style={{ textAlign: "center", color: secondaryText(theme) }}>
        {message}
      </Text>
    </View>
  );

  const divider = () => (
    <View style={{ height: 32, justifyContent: "center" }}>
      <View
        style={{
          height: 1,
          backgroundColor: theme.isDark
            ? AppColors.surfaceVariantDark
            : AppColors.surfaceVariantLight,
        }}
      />
    </View>
  );

  const vegBadge = (isVeg: boolean) => (
    <>
      <View style={{ width: 8 }} />
      <Icon
        name="stop_circle_outlined"
        color={isVeg ? Colors.green : Colors.red}
        size={16}
      />
      <View style={{ width: 4 }} />
      <Text
        style={{
          color: isVeg ? Colors.green : Colors.red,
          fontSize: 12,
          fontWeight: "bold",
        }}
      >
        {isVeg ? "Veg" : "Non-Veg"}
      </Text>
    </>
  );

  const statusPill = (approvalStatus: string) => {
    const statusColor =
      approvalStatus === "approved"
        ? AppColors.primary
        : approvalStatus === "rejected"
          ? AppColors.error
          : AppColors.warning;
    return (
      <View
        style={{
          alignSelf: "flex-start",
          paddingHorizontal: 8,
          paddingVertical: 2,
          backgroundColor: withAlpha(statusColor, 0.1),
          borderRadius: 12,
        }}
      >
        <Text style={{ color: statusColor, fontWeight: "bold", fontSize: 11 }}>
          {capitalize(approvalStatus)}
        </Text>
      </View>
    );
  };

  const availabilitySwitch = (
    value: boolean,
    onChanged: (v: boolean) => Promise<void>,
  ) => (
    <View style={{ height: 48, justifyContent: "center" }}>
      <Switch
        value={value}
        thumbColor={Colors.white}
        trackColor={{ true: Colors.green, false: undefined }}
        onValueChange={(v) => void onChanged(v)}
      />
    </View>
  );

  const iconButton = (
    name: string,
    color: string,
    onPressed: () => void,
    tooltip?: string,
  ) => (
    <Pressable
      onPress={onPressed}
      accessibilityLabel={tooltip}
      style={{
        width: 48,
        height: 48,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Icon name={name} color={color} size={20} />
    </Pressable>
  );

  // ---- Must Try ----------------------------------------------------------

  const toggleMustTry = async (item: FoodItemModel) => {
    try {
      await ref.read(menuControllerProvider.notifier).toggleMustTry(item.id, !item.isMustTry);
    } catch (e) {
      showError(e);
    }
  };

  /**
   * The dishes customers see in the "Must Try" strip on this restaurant's
   * card in the app. Chosen with the star on each dish below.
   */
  const buildMustTrySection = (sections: MenuSectionModel[]) => {
    const chosen = sections.flatMap((s) => s.items).filter((i) => i.isMustTry);
    return (
      <View
        style={{
          marginHorizontal: 16,
          marginBottom: 16,
          padding: 16,
          backgroundColor: theme.cardColor,
          borderRadius: 20,
          ...cardShadow,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <Icon name="star_rounded" color="#F59E0B" size={22} />
          <View style={{ width: 8 }} />
          <Text style={{ ...theme.textTheme.titleMedium, flex: 1, fontWeight: "bold" }}>Must Try</Text>
          <Text style={{ color: secondaryText(theme), fontWeight: "bold", fontSize: 12 }}>
            {`${chosen.length} / 5`}
          </Text>
        </View>
        <View style={{ height: 6 }} />
        <Text style={{ color: secondaryText(theme), fontSize: 12.5 }}>
          {chosen.length === 0
            ? "Customers see these dishes on your card in the app. Tap ☆ on a dish below to add it (up to 5)."
            : "Customers see these on your card in the app. Tap a dish here, or ☆ below, to remove it."}
        </Text>
        {chosen.length > 0 && (
          <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 10, gap: 8 }}>
            {chosen.map((item) => (
              <Pressable
                key={item.id}
                onPress={() => void toggleMustTry(item)}
                accessibilityLabel={`Remove ${item.name} from Must Try`}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  borderRadius: 16,
                  backgroundColor: withAlpha("#F59E0B", 0.12),
                }}
              >
                <Text style={{ fontWeight: "600", fontSize: 13 }}>{item.name}</Text>
                {!item.isAvailable || item.approvalStatus !== "approved" ? (
                  <Text style={{ color: AppColors.warning, fontSize: 11 }}>
                    {item.isAvailable ? "  · in review" : "  · out of stock"}
                  </Text>
                ) : null}
                <View style={{ width: 4 }} />
                <Icon name="close_rounded" size={14} color={secondaryText(theme)} />
              </Pressable>
            ))}
          </View>
        )}
      </View>
    );
  };

  // ---- Items -------------------------------------------------------------

  const buildItemCard = (item: FoodItemModel) => (
    <Pressable onPress={() => void showFoodItemFormSheet({ existing: item })}>
      <View style={{ flexDirection: "row", alignItems: "flex-start" }}>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <Text style={{ flexShrink: 1, fontWeight: "bold", fontSize: 16 }}>
              {item.name}
            </Text>
            {vegBadge(item.isVeg)}
          </View>
          <View style={{ height: 8 }} />
          {statusPill(item.approvalStatus)}
          <View style={{ height: 8 }} />
          <Text
            style={{
              color: item.isAvailable ? AppColors.primary : AppColors.error,
              fontWeight: "bold",
              fontSize: 13,
            }}
          >
            {item.isAvailable ? "In stock" : "Out of stock"}
          </Text>
          <View style={{ height: 4 }} />
          <Text
            style={{ fontWeight: "bold", fontSize: 15 }}
          >{`Amount: ₹${item.price.toFixed(2)}`}</Text>
          {/* What customers rated this dish after their orders. */}
          <View style={{ height: 4 }} />
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <Icon name="star_rounded" size={16} color="#F59E0B" />
            <View style={{ width: 3 }} />
            <Text
              style={{
                fontSize: 12.5,
                fontWeight: "600",
                color: Colors.grey700,
              }}
            >
              {item.totalRatings > 0
                ? `${item.rating.toFixed(1)} · ${item.totalRatings} ${item.totalRatings === 1 ? "rating" : "ratings"}`
                : "No ratings yet"}
            </Text>
          </View>
          {item.isPending ? (
            <>
              <View style={{ height: 4 }} />
              <Text style={{ color: AppColors.warning, fontSize: 11 }}>
                Pending admin approval
              </Text>
            </>
          ) : null}
        </View>
        <View style={{ alignItems: "center" }}>
          {availabilitySwitch(item.isAvailable, async (value) => {
            try {
              await ref
                .read(menuControllerProvider.notifier)
                .toggleAvailability(item.id, value);
            } catch (e) {
              showError(e);
            }
          })}
          {iconButton(
            item.isMustTry ? "star_rounded" : "star_border_rounded",
            item.isMustTry ? "#F59E0B" : secondaryText(theme),
            () => void toggleMustTry(item),
            item.isMustTry ? "Remove from Must Try" : "Add to Must Try",
          )}
          {iconButton(
            "edit_outlined",
            AppColors.primary,
            () => void showFoodItemFormSheet({ existing: item }),
            "Edit item",
          )}
        </View>
      </View>
    </Pressable>
  );

  const buildCategorySection = (
    section: MenuSectionModel,
    items: FoodItemModel[],
    room: number,
  ) => {
    const availableCount = items.filter((i) => i.isAvailable).length;
    return (
      <View
        style={{
          marginHorizontal: 16,
          padding: 16,
          backgroundColor: theme.cardColor,
          borderRadius: 20,
          ...cardShadow,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <Text
            style={{
              ...theme.textTheme.titleLarge,
              flex: 1,
              fontWeight: "bold",
            }}
          >
            {section.name}
          </Text>
          <View
            style={{
              paddingHorizontal: 8,
              paddingVertical: 4,
              backgroundColor: theme.scaffoldBackgroundColor,
              borderRadius: 12,
            }}
          >
            <Text
              style={{
                color: secondaryText(theme),
                fontWeight: "bold",
                fontSize: 11,
              }}
            >
              {`${items.length} item${items.length === 1 ? "" : "s"}`}
            </Text>
          </View>
        </View>
        <View style={{ height: 12 }} />
        <View
          style={{
            width: "100%",
            padding: 8,
            backgroundColor: withAlpha(AppColors.primary, 0.1),
            borderRadius: 8,
          }}
        >
          <Text
            style={{
              color: AppColors.primary,
              fontWeight: "bold",
              fontSize: 12,
            }}
          >
            {availableCount === items.length
              ? "All visible items are in stock"
              : `${availableCount} of ${items.length} item(s) in stock`}
          </Text>
        </View>
        <View style={{ height: 16 }} />
        {items.slice(0, room).map((item, i) => (
          <React.Fragment key={item.id}>
            {buildItemCard(item)}
            {i < items.length - 1 ? divider() : null}
          </React.Fragment>
        ))}
      </View>
    );
  };

  const buildItemsBody = (async: AsyncValue<MenuSectionModel[]>) =>
    async.when({
      loading: loadingView,
      error: (error) =>
        errorView(
          error instanceof ApiException
            ? error.message
            : "Failed to load menu.",
        ),
      data: (sections) => {
        const filteredSections = filterSections(sections);
        if (sections.length === 0) {
          return buildEmptyCard(
            'No menu items yet. Tap "Add item" to create your first one.',
          );
        }
        if (filteredSections.length === 0) {
          return buildEmptyCard("No items match your search/filter.");
        }
        let room = list.shown;
        return (
          <View>
            {buildMustTrySection(sections)}
            {filteredSections.map((entry) => {
              if (room <= 0) return null;
              const here = room;
              room -= entry.items.length;
              return (
                <React.Fragment key={entry.section.id}>
                  {buildCategorySection(entry.section, entry.items, here)}
                  <View style={{ height: 16 }} />
                </React.Fragment>
              );
            })}
          </View>
        );
      },
    });

  // ---- Add-ons -----------------------------------------------------------

  const confirmDeleteAddon = async (addon: AddonModel) => {
    const confirmed = await showDialog<boolean>({
      builder: (close) => (
        <View style={{ padding: 24, paddingBottom: 12 }}>
          <Text style={{ fontSize: 24, color: theme.colorScheme.onSurface }}>
            Delete add-on?
          </Text>
          <View style={{ height: 16 }} />
          <Text style={{ fontSize: 14, color: theme.colorScheme.onSurface }}>
            {`This will permanently remove "${addon.name}".`}
          </Text>
          <View style={{ height: 24 }} />
          <View style={{ flexDirection: "row", justifyContent: "flex-end" }}>
            <Pressable
              onPress={() => close(false)}
              style={{ paddingHorizontal: 12, paddingVertical: 10 }}
            >
              <Text style={{ color: AppColors.primary, fontWeight: "500" }}>
                Cancel
              </Text>
            </Pressable>
            <Pressable
              onPress={() => close(true)}
              style={{ paddingHorizontal: 12, paddingVertical: 10 }}
            >
              <Text style={{ color: Colors.red, fontWeight: "500" }}>
                Delete
              </Text>
            </Pressable>
          </View>
        </View>
      ),
    });
    if (confirmed !== true) return;
    try {
      await ref.read(addonControllerProvider.notifier).delete(addon.id);
    } catch (e) {
      showError(e);
    }
  };

  const buildAddonCard = (addon: AddonModel) => (
    <Pressable onPress={() => void showAddonFormSheet({ existing: addon })}>
      <View style={{ flexDirection: "row", alignItems: "flex-start" }}>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <Text style={{ flexShrink: 1, fontWeight: "bold", fontSize: 16 }}>
              {addon.name}
            </Text>
            {vegBadge(addon.isVeg)}
          </View>
          <View style={{ height: 8 }} />
          {statusPill(addon.approvalStatus)}
          <View style={{ height: 8 }} />
          <Text
            style={{ fontWeight: "bold", fontSize: 15 }}
          >{`Amount: ₹${addon.price.toFixed(2)}`}</Text>
        </View>
        <View style={{ alignItems: "center" }}>
          {availabilitySwitch(addon.isAvailable, async (value) => {
            try {
              await ref
                .read(addonControllerProvider.notifier)
                .toggleAvailability(addon.id, value);
            } catch (e) {
              showError(e);
            }
          })}
          {iconButton(
            "edit_outlined",
            AppColors.primary,
            () => void showAddonFormSheet({ existing: addon }),
            "Edit add-on",
          )}
          {iconButton(
            "delete_outline",
            AppColors.error,
            () => void confirmDeleteAddon(addon),
          )}
        </View>
      </View>
    </Pressable>
  );

  const buildAddonsBody = (async: AsyncValue<AddonModel[]>) =>
    async.when({
      loading: loadingView,
      error: (error) =>
        errorView(
          error instanceof ApiException
            ? error.message
            : "Failed to load add-ons.",
        ),
      data: (addons) => {
        const filtered = filterAddons(addons);
        if (addons.length === 0) {
          return buildEmptyCard(
            'No add-ons yet. Tap "Add add-on" to create your first one.',
          );
        }
        if (filtered.length === 0) {
          return buildEmptyCard("No add-ons match your search.");
        }
        return (
          <View
            style={{
              marginHorizontal: 16,
              padding: 16,
              backgroundColor: theme.cardColor,
              borderRadius: 20,
              ...cardShadow,
            }}
          >
            {filtered.map((addon, i) => (
              <React.Fragment key={addon.id}>
                {buildAddonCard(addon)}
                {i < filtered.length - 1 ? divider() : null}
              </React.Fragment>
            ))}
          </View>
        );
      },
    });

  // ---- Scaffold ----------------------------------------------------------

  return (
    <View style={{ flex: 1, backgroundColor: theme.scaffoldBackgroundColor }}>
      {buildAppBar()}
      <AppRefreshIndicator
        onRefresh={async () => {
          await ref.read(menuControllerProvider.notifier).refresh();
          await ref.read(addonControllerProvider.notifier).refresh();
        }}
        child={
          <ScrollView
            style={{ flex: 1 }}
            keyboardShouldPersistTaps="handled"
            onScroll={list.onScroll}
            scrollEventThrottle={32}
          >
            {buildTopTabs()}
            <View style={{ height: 16 }} />
            {buildSearchAndFilters()}
            <View style={{ height: 16 }} />
            {isItemsTab
              ? buildItemsBody(menuAsync)
              : buildAddonsBody(addonsAsync)}
            {/* clearance for the FAB above the floating nav bar */}
            <View style={{ height: navClearance + 56 }} />
          </ScrollView>
        }
      />
      {/* Lifts the FAB clear of the app's floating bottom nav bar, which
          lives outside this screen and would otherwise overlap/hide it. */}
      {keyboardOpen ? null : <Pressable
        onPress={() => {
          if (isItemsTab) {
            void showFoodItemFormSheet({});
          } else {
            void showAddonFormSheet({});
          }
        }}
        style={{
          position: "absolute",
          right: 16,
          bottom: 16 + 90,
          height: 56,
          paddingHorizontal: 16,
          paddingRight: 20,
          borderRadius: 16,
          backgroundColor: AppColors.primary,
          flexDirection: "row",
          alignItems: "center",
          shadowColor: Colors.black,
          shadowOpacity: 0.2,
          shadowRadius: 3,
          shadowOffset: { width: 0, height: 3 },
          elevation: 6,
        }}
      >
        <Icon name="add" color={Colors.white} />
        <View style={{ width: 8 }} />
        <Text style={{ color: Colors.white, fontWeight: "bold", fontSize: 16 }}>
          {isItemsTab ? "Add item" : "Add add-on"}
        </Text>
      </Pressable>}
    </View>
  );
}
