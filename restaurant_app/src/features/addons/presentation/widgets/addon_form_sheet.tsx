import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { showModalBottomSheet, showSnackBar, useOverlayClose } from '../../../../ui/overlay';
import { useProviderRef, useWatch } from '../../../../core/state/riverpod';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { ForceLightTheme } from '../../../../presentation/branding/app_theme';
import { AppColors } from '../../../../config/theme/app_colors';
import { ApiException } from '../../../../core/network/api_exception';
import { AddonModel } from '../../domain/addon_model';
import { addonControllerProvider } from '../controllers/addon_controller';
import { menuControllerProvider } from '../../../menu_items/presentation/controllers/menu_controller';
import {
  ImagePickerTile,
  pickImageWithSourceSheet,
} from '../../../registration/presentation/widgets/image_picker_tile';
import { LabeledTextField } from '../../../registration/presentation/widgets/labeled_text_field';
import { SegmentedOption, SegmentedToggle } from '../../../registration/presentation/widgets/segmented_toggle';
import { restaurantRepositoryProvider } from '../../../restaurant_profile/data/restaurant_repository';
import { restaurantProfileControllerProvider } from '../../../restaurant_profile/presentation/controllers/restaurant_profile_controller';

type PickedImage = NonNullable<Awaited<ReturnType<typeof pickImageWithSourceSheet>>>;

/** [forFoodId] opens a new add-on already tied to that dish. */
export function showAddonFormSheet({
  existing,
  forFoodId,
}: { existing?: AddonModel | null; forFoodId?: string | null } = {}): Promise<void> {
  return showModalBottomSheet<void>({
    isScrollControlled: true,
    backgroundColor: Colors.transparent,
    // Drawn on white; see showFoodItemFormSheet.
    builder: () => (
      <ForceLightTheme>
        <AddonFormSheet existing={existing} forFoodId={forFoodId} />
      </ForceLightTheme>
    ),
  }).then(() => undefined);
}

export interface AddonFormSheetProps {
  existing?: AddonModel | null;
  forFoodId?: string | null;
}

// FilteringTextInputFormatter.allow(RegExp(r'^\d*\.?\d*')) — keeps the
// longest matching prefix, like the Flutter formatter rejecting the edit.
function allowDecimal(next: string, prev: string): string {
  return /^\d*\.?\d*$/.test(next) ? next : prev;
}
// FilteringTextInputFormatter.digitsOnly
function digitsOnly(next: string): string {
  return next.replace(/[^0-9]/g, '');
}

export function AddonFormSheet({ existing, forFoodId }: AddonFormSheetProps) {
  const ref = useProviderRef();
  const close = useOverlayClose();
  const insets = useSafeAreaInsets();
  const { height: screenHeight } = useWindowDimensions();
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const [name, setName] = useState(existing?.name ?? '');
  const [description, setDescription] = useState(existing?.description ?? '');
  const [price, setPrice] = useState(existing != null ? String(Math.round(existing.price * 100) / 100) : '');
  const [isVegState, setIsVeg] = useState<boolean>(existing?.isVeg ?? true);
  // A pure-veg restaurant only offers Veg add-ons (same rule as dishes).
  const isPureVeg = useWatch(restaurantProfileControllerProvider).value?.pureVegRestaurant ?? false;
  const isVeg = isPureVeg ? true : isVegState;

  /** Dishes it is offered on; empty is the whole menu. */
  const [foodIds, setFoodIds] = useState<Set<string>>(
    () =>
      new Set<string>([
        ...(existing?.foodIds ?? []),
        ...(existing == null && forFoodId != null ? [forFoodId] : []),
      ]),
  );
  const [groupName, setGroupName] = useState(existing?.groupName ?? '');
  const [minSelect, setMinSelect] = useState(
    (existing?.minSelect ?? 0) > 0 ? `${existing!.minSelect}` : '',
  );
  const [maxSelect, setMaxSelect] = useState(
    (existing?.groupName ?? '').length > 0 ? `${existing!.maxSelect}` : '',
  );
  const [existingImageUrl, setExistingImageUrl] = useState(existing?.image ?? '');
  const [pickedImage, setPickedImage] = useState<PickedImage | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const isEditing = existing != null;

  const menuAsync = useWatch(menuControllerProvider);

  const showError = (message: string) => {
    showSnackBar({ message, backgroundColor: AppColors.error });
  };

  const submit = async () => {
    const trimmedName = name.trim();
    if (trimmedName.length === 0) {
      showError('Add-on name is required.');
      return;
    }
    const priceText = price.trim();
    const parsedPrice = priceText === '' ? NaN : Number(priceText);
    if (Number.isNaN(parsedPrice) || parsedPrice < 0) {
      showError('Enter a valid price.');
      return;
    }

    // A named group sets how many the customer picks from it ("pick 1 crust").
    const trimmedGroup = groupName.trim();
    const minParsed = parseInt(minSelect.trim(), 10);
    const maxParsed = parseInt(maxSelect.trim(), 10);
    const min = Number.isNaN(minParsed) ? 0 : minParsed;
    const max = Number.isNaN(maxParsed) ? 1 : maxParsed;
    if (trimmedGroup.length > 0 && (max < 1 || min > max)) {
      showError('Combo: "at most" must be 1 or more, and not less than "at least".');
      return;
    }
    const group: Record<string, any> = {
      name: trimmedGroup,
      minSelect: trimmedGroup.length === 0 ? 0 : min,
      maxSelect: trimmedGroup.length === 0 ? 1 : max,
    };

    setIsSaving(true);
    try {
      let imageUrl = existingImageUrl;
      if (pickedImage != null) {
        imageUrl = await ref
          .read(restaurantRepositoryProvider)
          .uploadAttachment(pickedImage, { folder: 'menu' });
      }
      const foodType = isVeg ? 'veg' : 'non-veg';

      if (isEditing) {
        await ref.read(addonControllerProvider.notifier).updateAddon(existing!.id, {
          name: trimmedName,
          foodType,
          description: description.trim(),
          price: parsedPrice,
          image: imageUrl,
          foodIds: [...foodIds],
          group,
        });
      } else {
        await ref.read(addonControllerProvider.notifier).create({
          name: trimmedName,
          foodType,
          description: description.trim(),
          price: parsedPrice,
          image: imageUrl,
          foodIds: [...foodIds],
          group,
        });
      }
      if (mountedRef.current) {
        close();
        showSnackBar({
          message: isEditing ? 'Add-on updated — pending re-approval.' : 'Add-on submitted for approval.',
        });
      }
    } catch (e) {
      showError(e instanceof ApiException ? e.message : 'Something went wrong. Please try again.');
    } finally {
      if (mountedRef.current) setIsSaving(false);
    }
  };

  /** "All dishes", or the dishes ticked here. */
  const buildDishPicker = () => {
    const dishes = (menuAsync.value ?? []).flatMap((section) => section.items);
    return (
      <View style={{ alignItems: 'flex-start' }}>
        <Text style={{ fontSize: 13, fontWeight: '700', color: Colors.black87 }}>Offer on</Text>
        <View style={{ height: 8 }} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <FilterChip
            label="All dishes"
            selected={foodIds.size === 0}
            onSelected={() => setFoodIds(new Set())}
          />
          {dishes.map((d) => (
            <FilterChip
              key={d.id}
              label={d.name}
              selected={foodIds.has(d.id)}
              onSelected={(on) =>
                setFoodIds((prev) => {
                  const next = new Set(prev);
                  if (on) next.add(d.id);
                  else next.delete(d.id);
                  return next;
                })
              }
            />
          ))}
        </View>
      </View>
    );
  };

  return (
    <View
      style={{
        backgroundColor: Colors.white,
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
        maxHeight: screenHeight - insets.top,
      }}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingLeft: 20, paddingRight: 20, paddingTop: 24, paddingBottom: 24 }}
      >
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={{ fontWeight: 'bold', fontSize: 20, color: Colors.black87 }}>
            {isEditing ? 'Edit Add-on' : 'Add Add-on'}
          </Text>
          <Pressable onPress={() => close()} hitSlop={8} style={{ padding: 8 }}>
            <Icon name="close" color={Colors.black87} />
          </Pressable>
        </View>
        <View style={{ height: 8 }} />
        <LabeledTextField
          label="Add-on name"
          controller={name}
          onChanged={setName}
          hint="e.g. Extra Cheese"
          required
        />
        <View style={{ height: 16 }} />
        <LabeledTextField label="Description" controller={description} onChanged={setDescription} maxLines={2} />
        <View style={{ height: 16 }} />
        <LabeledTextField
          label="Price"
          controller={price}
          onChanged={(v: string) => setPrice((prev) => allowDecimal(v, prev))}
          required
          keyboardType="numeric"
          prefixText="₹ "
        />
        <View style={{ height: 16 }} />
        <Text style={{ fontSize: 13, fontWeight: '700', color: Colors.black87 }}>Food type</Text>
        <View style={{ height: 8 }} />
        <SegmentedToggle<boolean>
          options={
            isPureVeg
              ? [new SegmentedOption(true, 'Veg')]
              : [new SegmentedOption(true, 'Veg'), new SegmentedOption(false, 'Non-Veg')]
          }
          value={isVeg}
          onChanged={(v: boolean) => setIsVeg(v)}
        />
        {isPureVeg && (
          <>
            <View style={{ height: 6 }} />
            <Text style={{ fontSize: 11, color: Colors.black45 }}>
              Your restaurant is pure veg — all add-ons must be Veg.
            </Text>
          </>
        )}
        <View style={{ height: 16 }} />
        {buildDishPicker()}
        <View style={{ height: 16 }} />
        <Text style={{ fontSize: 13, fontWeight: '700', color: Colors.black87 }}>Combo (optional)</Text>
        <View style={{ height: 4 }} />
        <Text style={{ fontSize: 12, color: Colors.grey600 }}>
          Give add-ons the same combo name, e.g. "Choose your crust", so the customer picks from them together as
          one combo.
        </Text>
        <View style={{ height: 8 }} />
        <LabeledTextField
          label="Combo name"
          controller={groupName}
          onChanged={setGroupName}
          hint="e.g. Choose your crust"
        />
        <View style={{ height: 12 }} />
        <View style={{ flexDirection: 'row' }}>
          <View style={{ flex: 1 }}>
            <LabeledTextField
              label="Pick at least"
              controller={minSelect}
              onChanged={setMinSelect}
              inputFormatters={[digitsOnly]}
              hint="0"
              keyboardType="numeric"
            />
          </View>
          <View style={{ width: 12 }} />
          <View style={{ flex: 1 }}>
            <LabeledTextField
              label="Pick at most"
              controller={maxSelect}
              onChanged={setMaxSelect}
              inputFormatters={[digitsOnly]}
              hint="1"
              keyboardType="numeric"
            />
          </View>
        </View>
        <View style={{ height: 16 }} />
        <ImagePickerTile
          label="Add-on photo"
          image={pickedImage}
          height={120}
          onPick={async () => {
            const file = await pickImageWithSourceSheet();
            if (file != null) setPickedImage(file);
          }}
          onRemove={() => {
            setPickedImage(null);
            setExistingImageUrl('');
          }}
        />
        <View style={{ height: 28 }} />
        <Pressable
          onPress={isSaving ? undefined : submit}
          disabled={isSaving}
          style={{
            width: '100%',
            height: 52,
            borderRadius: 14,
            alignItems: 'center',
            justifyContent: 'center',
            // Disabled ElevatedButton: onSurface at 12%.
            backgroundColor: isSaving ? withAlpha(Colors.black, 0.12) : AppColors.primary,
          }}
        >
          {isSaving ? (
            <View style={{ height: 20, width: 20, alignItems: 'center', justifyContent: 'center' }}>
              <ActivityIndicator size="small" color={Colors.white} />
            </View>
          ) : (
            <Text style={{ fontWeight: 'bold', fontSize: 16, color: Colors.white }}>
              {isEditing ? 'Save' : 'Create'}
            </Text>
          )}
        </Pressable>
      </ScrollView>
    </View>
  );
}

/** Material 3 FilterChip, drawn on the light theme like the Dart sheet. */
function FilterChip({
  label,
  selected,
  onSelected,
}: {
  label: string;
  selected: boolean;
  onSelected: (on: boolean) => void;
}) {
  return (
    <Pressable
      onPress={() => onSelected(!selected)}
      style={{
        height: 32,
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 8,
        borderRadius: 8,
        borderWidth: selected ? 0 : 1,
        borderColor: '#79747E',
        backgroundColor: selected ? withAlpha(AppColors.primary, 0.16) : Colors.transparent,
      }}
    >
      {selected ? <Icon name="check" size={18} color={Colors.black87} /> : null}
      <Text
        style={{
          paddingHorizontal: selected ? 4 : 8,
          fontSize: 14,
          fontWeight: '500',
          color: Colors.black87,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}
