import { rupees } from '../../../core/utils/money';
import React, { useState } from 'react';
import { Keyboard, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useWatch } from '../../../core/state/riverpod';
import { Haptics } from '../../../core/utils/haptics';
import type { FoodModel } from '../../../data/models/food_model';
import { missingRequiredChoice, toggleAddonPick, type FoodAddon, type FoodVariant } from '../../../data/models/food_variant';
import { restaurantAddonsProvider } from '../../../di/catalog_providers';
import { Icon } from '../../../ui/Icon';
import { Text } from '../../../ui/Text';
import { showModalBottomSheet, useOverlayClose } from '../../../ui/overlay';
import { AppColors, Colors, usePalette } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import { AppSnackbar } from '../../common_widgets/app_snackbar';

/** What the user chose in the sheet. */
export class VariantSelection {
  readonly variant: FoodVariant | null;
  readonly addons: FoodAddon[];

  constructor(p: { variant?: FoodVariant | null; addons?: FoodAddon[] } = {}) {
    this.variant = p.variant ?? null;
    this.addons = p.addons ?? [];
  }

  get addonTotal(): number {
    return this.addons.reduce((sum, a) => sum + a.price, 0);
  }

  /**
   * Delta over the item's base price — what CartItemModel stores as
   * `selectedVariantPrice` / `selectedAddonsPrice`.
   */
  variantDelta(basePrice: number): number {
    return this.variant == null ? 0.0 : this.variant.price - basePrice;
  }

  get label(): string {
    return [...(this.variant != null ? [this.variant.name] : []), ...this.addons.map((a) => a.name)].join(' • ');
  }
}

export interface VariantPickerSheetProps {
  food: FoodModel;
}

/**
 * Variant + add-on picker.
 *
 * Shown only when the dish actually has choices — a single-price item with no
 * restaurant add-ons goes straight into the cart, so this never adds a tap
 * where the backend offers nothing to pick.
 */
export function VariantPickerSheet({ food }: VariantPickerSheetProps) {
  const theme = useAppTheme();
  const palette = usePalette();
  const close = useOverlayClose();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();

  // Preselect the cheapest size so there is always a valid choice.
  const [variant, setVariant] = useState<FoodVariant | null>(() => {
    const variants = food.variants;
    if (variants.length > 0) return variants.reduce((a, b) => (a.price <= b.price ? a : b));
    return null;
  });
  const [addonIds, setAddonIds] = useState<Set<string>>(() => new Set());

  const isDark = theme.isDark;
  const textColor = isDark ? Colors.white : AppColors.textPrimaryLight;
  const secondaryColor = isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight;

  const addonsAsync = useWatch(restaurantAddonsProvider(food.restaurantId));
  // FoodAddonsFor.forFood: only the add-ons offered on this dish, at this size's prices.
  const addons = (addonsAsync.value ?? [])
    .filter((a: FoodAddon) => a.appliesTo(food.id))
    .map((a: FoodAddon) => a.forVariant(variant));
  // Free extras first, then one section per choice group ("Choose your crust").
  const addonGroups = [...new Set(addons.map((a) => a.groupName))].sort((a, b) => (a ? 1 : 0) - (b ? 1 : 0));
  const selected = addons.filter((a) => addonIds.has(a.id));
  const basePrice = variant?.price ?? food.price;
  const total = basePrice + selected.reduce((sum, a) => sum + a.price, 0);

  const sectionTitle = (text: string, color: string, { required = false }: { required?: boolean } = {}) => (
    <View style={{ paddingTop: 8, paddingBottom: 4, flexDirection: 'row', alignItems: 'center' }}>
      <Text style={{ fontSize: 15, fontWeight: '700', color }}>{text}</Text>
      {required && (
        <>
          <View style={{ width: 6 }} />
          <Text style={{ fontSize: 11, fontWeight: '600', color: AppColors.primary }}>Required</Text>
        </>
      )}
    </View>
  );

  const variantTile = (v: FoodVariant) => {
    const isSelected = variant?.id === v.id;
    return (
      <Pressable
        key={`v_${v.id}`}
        onPress={() => {
          Haptics.light();
          setVariant(v);
        }}
        style={{ borderRadius: 12 }}
      >
        <View style={{ paddingVertical: 10, flexDirection: 'row', alignItems: 'center' }}>
          <Icon
            name={isSelected ? 'radio_button_checked' : 'radio_button_off'}
            color={isSelected ? AppColors.primary : secondaryColor}
            size={20}
          />
          <View style={{ width: 12 }} />
          <Text style={{ flex: 1, fontSize: 14.5, fontWeight: isSelected ? '700' : '500', color: textColor }}>
            {v.name}
          </Text>
          {v.hasDiscount && (
            <>
              <Text style={{ fontSize: 12, color: secondaryColor, textDecorationLine: 'line-through' }}>
                {rupees(v.otherPrice!)}
              </Text>
              <View style={{ width: 6 }} />
            </>
          )}
          <Text style={{ fontSize: 14, fontWeight: '700', color: textColor }}>{rupees(v.price)}</Text>
        </View>
      </Pressable>
    );
  };

  const addonTile = (a: FoodAddon) => {
    const isSelected = addonIds.has(a.id);
    return (
      <Pressable
        key={`a_${a.id}`}
        onPress={() => {
          Haptics.light();
          const { picked, message } = toggleAddonPick(addons, addonIds, a);
          if (message != null) AppSnackbar.show(message);
          setAddonIds(picked);
        }}
        style={{ borderRadius: 12 }}
      >
        <View style={{ paddingVertical: 10, flexDirection: 'row', alignItems: 'center' }}>
          <Icon
            name={isSelected ? 'check_box_rounded' : 'check_box_outline_blank_rounded'}
            color={isSelected ? AppColors.primary : secondaryColor}
            size={20}
          />
          <View style={{ width: 12 }} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 14.5, fontWeight: isSelected ? '700' : '500', color: textColor }}>{a.name}</Text>
            {a.description.length > 0 && (
              <Text numberOfLines={1} style={{ fontSize: 12, color: secondaryColor }}>
                {a.description}
              </Text>
            )}
          </View>
          <Text style={{ fontSize: 14, fontWeight: '700', color: textColor }}>{`+${rupees(a.price)}`}</Text>
        </View>
      </Pressable>
    );
  };

  return (
    <View
      style={{
        maxHeight: height * 0.85,
        backgroundColor: isDark ? AppColors.surfaceDark : palette.bg(Colors.white),
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
        alignItems: 'stretch',
      }}
    >
      <View style={{ height: 12 }} />
      <View style={{ alignSelf: 'center', width: 40, height: 4, backgroundColor: Colors.grey300, borderRadius: 2 }} />
      <View style={{ paddingLeft: 20, paddingRight: 20, paddingTop: 16, paddingBottom: 8, flexDirection: 'row', alignItems: 'center' }}>
        <Text style={{ flex: 1, fontSize: 18, fontWeight: '700', color: textColor }}>{food.name}</Text>
        <Pressable onPress={() => close()} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="close_rounded" color={secondaryColor} size={24} />
        </Pressable>
      </View>
      <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ paddingHorizontal: 20 }}>
        {food.variants.length > 0 && (
          <>
            {sectionTitle('Choose a size', textColor, { required: true })}
            {food.variants.map((v: FoodVariant) => variantTile(v))}
            <View style={{ height: 8 }} />
          </>
        )}
        {addonGroups.map((g) => {
          const options = addons.filter((a) => a.groupName === g);
          return (
            <React.Fragment key={`g_${g}`}>
              {sectionTitle(g || 'Add extras', textColor, { required: g.length > 0 && options[0].minSelect > 0 })}
              {options.map((a) => addonTile(a))}
            </React.Fragment>
          );
        })}
        <View style={{ height: 12 }} />
      </ScrollView>
      <View
        style={{
          paddingLeft: 20,
          paddingRight: 20,
          paddingTop: 12,
          // viewInsets is the keyboard (handled by the sheet host); padding is the gesture bar.
          paddingBottom: 20 + insets.bottom,
        }}
      >
        <Pressable
          onPress={() => {
            Haptics.light();
            const missing = missingRequiredChoice(addons, (a) => addonIds.has(a.id));
            if (missing != null) {
              AppSnackbar.show(missing);
              return;
            }
            Keyboard.dismiss();
            close(new VariantSelection({ variant, addons: selected }));
          }}
          style={({ pressed }) => ({
            width: '100%',
            height: 50,
            backgroundColor: AppColors.primary,
            borderRadius: 14,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: pressed ? 0.9 : 1,
          })}
        >
          <Text style={{ color: Colors.white, fontSize: 15, fontWeight: '700' }}>{`Add item • ${rupees(total)}`}</Text>
        </Pressable>
      </View>
    </View>
  );
}

/** Returns undefined if the user dismissed the sheet. */
VariantPickerSheet.show = (food: FoodModel): Promise<VariantSelection | undefined> =>
  showModalBottomSheet<VariantSelection>({
    isScrollControlled: true,
    useSafeArea: true,
    backgroundColor: 'transparent',
    borderRadius: 24,
    builder: () => <VariantPickerSheet food={food} />,
  });

/**
 * True when there is something for the user to choose. Callers use this to
 * decide between showing the sheet and adding directly.
 */
VariantPickerSheet.needsSelection = (food: FoodModel, addons: FoodAddon[]): boolean =>
  food.variants.length > 0 || addons.length > 0;
