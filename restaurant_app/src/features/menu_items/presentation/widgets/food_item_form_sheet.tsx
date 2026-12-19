import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Pressable, ScrollView, Switch, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';

import { Text, TextInput } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { confirmDiscardChanges, showModalBottomSheet, showSnackBar, useOverlayClose, useOverlayWillPop } from '../../../../ui/overlay';
import { useProviderRef, useWatch } from '../../../../core/state/riverpod';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { ForceLightTheme, useAppTheme } from '../../../../presentation/branding/app_theme';
import { AppColors } from '../../../../config/theme/app_colors';
import { ApiException } from '../../../../core/network/api_exception';
import { categoryControllerProvider } from '../../../menu_categories/presentation/controllers/category_controller';
import type { CategoryModel } from '../../../menu_categories/domain/category_model';
import { categoryRepositoryProvider } from '../../../menu_categories/data/category_repository';
import type { AddonModel } from '../../../addons/domain/addon_model';
import { addonControllerProvider } from '../../../addons/presentation/controllers/addon_controller';
import { showAddonFormSheet } from '../../../addons/presentation/widgets/addon_form_sheet';
import { askImageSource, pickImageWithSourceSheet } from '../../../registration/presentation/widgets/image_picker_tile';
import { LabeledTextField } from '../../../registration/presentation/widgets/labeled_text_field';
import { SegmentedOption, SegmentedToggle } from '../../../registration/presentation/widgets/segmented_toggle';
import { restaurantRepositoryProvider } from '../../../restaurant_profile/data/restaurant_repository';
import { restaurantProfileControllerProvider } from '../../../restaurant_profile/presentation/controllers/restaurant_profile_controller';
import { MenuRepository, menuRepositoryProvider } from '../../data/menu_repository';
import type { FoodItemModel } from '../../domain/food_item_model';
import { menuControllerProvider } from '../controllers/menu_controller';

type PickedImage = NonNullable<Awaited<ReturnType<typeof pickImageWithSourceSheet>>>;

const orange800 = '#EF6C00';

/** `FilteringTextInputFormatter.allow(RegExp(r'^\d*\.?\d*'))`. */
const decimalFormatter = (t: string): string => t.match(/^\d*\.?\d*/)?.[0] ?? '';

/** Dart `double.tryParse`. */
function tryParseDouble(s: string): number | null {
  if (s.length === 0) return null;
  const n = Number(s);
  return Number.isNaN(n) ? null : n;
}

/** Dart `double.toString()` (whole numbers keep their ".0"). */
function dartDouble(v: number): string {
  return Number.isInteger(v) ? v.toFixed(1) : String(v);
}

export function showFoodItemFormSheet({ existing }: { existing?: FoodItemModel | null } = {}): Promise<void> {
  return showModalBottomSheet<void>({
    isScrollControlled: true,
    backgroundColor: Colors.transparent,
    // The form is drawn on white; in dark mode the fields, dropdown and its
    // menu otherwise took the dark theme's white text and vanished.
    builder: () => (
      <ForceLightTheme>
        <FoodItemFormSheet existing={existing} />
      </ForceLightTheme>
    ),
  }).then(() => undefined);
}

/** One dish photo: a saved [url], or a picked [file] not uploaded yet. */
interface _DishPhoto {
  url?: string;
  file?: PickedImage;
}

class _UploadFailed extends Error {
  constructor(message: string) {
    super(message);
    Object.setPrototypeOf(this, _UploadFailed.prototype);
  }
}

/** One variant row: the server id ('' for ones added here) and its three fields. */
interface _Variant {
  key: number;
  id: string;
  name: string;
  price: string;
  otherPrice: string;
}

export interface FoodItemFormSheetProps {
  existing?: FoodItemModel | null;
}

/** The dish photos, primary first: already-saved ones keep their url. */
const _maxPhotos = 6;

export function FoodItemFormSheet({ existing }: FoodItemFormSheetProps) {
  const ref = useProviderRef();
  const close = useOverlayClose();
  const theme = useAppTheme();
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
  const [otherPrice, setOtherPrice] = useState(existing != null ? dartDouble(existing.otherPrice) : '');
  const [preparationTime, setPreparationTime] = useState(existing?.preparationTime ?? '');
  const [isVegState, setIsVeg] = useState<boolean>(existing?.isVeg ?? true);
  const [isAvailable, setIsAvailable] = useState<boolean>(existing?.isAvailable ?? true);
  const [isRecommended, setIsRecommended] = useState<boolean>(existing?.isRecommended ?? false);
  const [categoryId, setCategoryId] = useState<string | null>(existing?.categoryId ?? null);

  const [photos, setPhotos] = useState<_DishPhoto[]>(() => {
    if (existing == null) return [];
    const saved = existing.images.length > 0 ? existing.images : existing.image.length > 0 ? [existing.image] : [];
    return saved.map((url) => ({ url }));
  });

  /** The dish video: a saved url, a newly picked file, or neither. */
  const existingVideoUrl = existing?.videoUrl ?? '';
  const [pickedVideo, setPickedVideo] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [videoRemoved, setVideoRemoved] = useState(false);

  const [isSaving, setIsSaving] = useState(false);

  const variantKey = useRef(0);
  const n = (v: number | null | undefined) =>
    v == null || v <= 0 ? '' : v % 1 === 0 ? v.toFixed(0) : String(v);
  const makeVariant = ({
    id = '',
    name: vName = '',
    price: vPrice,
    otherPrice: vOther,
  }: { id?: string; name?: string; price?: number | null; otherPrice?: number | null } = {}): _Variant => ({
    key: variantKey.current++,
    id,
    name: vName,
    price: n(vPrice),
    otherPrice: n(vOther),
  });

  // Variants were never loaded, so editing a sized dish showed none.
  const [variants, setVariants] = useState<_Variant[]>(() =>
    (existing?.variants ?? []).map((v) =>
      makeVariant({
        id: v['id'] as string,
        name: v['name'] as string,
        price: Number(v['price']),
        otherPrice: Number(v['otherPrice']),
      }),
    ),
  );

  const addVariant = () => setVariants((prev) => [...prev, makeVariant()]);
  const removeVariant = (index: number) => setVariants((prev) => prev.filter((_, i) => i !== index));
  const updateVariant = (index: number, field: 'name' | 'price' | 'otherPrice', value: string) =>
    setVariants((prev) => prev.map((v, i) => (i === index ? { ...v, [field]: value } : v)));

  const isEditing = existing != null;

  const showError = (message: string) => {
    showSnackBar({ message, backgroundColor: AppColors.error });
  };

  const addPhoto = async () => {
    if (photos.length >= _maxPhotos) {
      showError(`You can add up to ${_maxPhotos} photos.`);
      return;
    }
    const file = await pickImageWithSourceSheet();
    if (file != null && mountedRef.current) setPhotos((prev) => [...prev, { file }]);
  };

  const makePrimary = (index: number) => {
    setPhotos((prev) => {
      if (index <= 0 || index >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      return [moved, ...next];
    });
  };

  const pickVideo = async () => {
    const source = await askImageSource({ video: true });
    if (source == null) return;
    if (source === 'camera' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) return;
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['videos'], videoMaxDuration: 60 };
    const result =
      source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    if (result.canceled || result.assets.length === 0) return;
    const file = result.assets[0];
    const fileName = (file.fileName ?? file.uri.split('/').pop() ?? '').toLowerCase();
    if (!fileName.endsWith('.mp4') && !fileName.endsWith('.webm')) {
      showError('Only MP4 or WebM videos can be added.');
      return;
    }
    const size = file.fileSize ?? (await (await fetch(file.uri)).blob()).size;
    if (size > MenuRepository.maxVideoBytes) {
      showError('The video must be 12 MB or smaller.');
      return;
    }
    if (!mountedRef.current) return;
    setPickedVideo(file);
    setVideoRemoved(false);
  };

  const removeVideo = () => {
    setPickedVideo(null);
    setVideoRemoved(true);
  };

  const hasVideo = pickedVideo != null || (existingVideoUrl.length > 0 && !videoRemoved);

  const restaurant = useWatch(restaurantProfileControllerProvider).value;
  const isPureVeg = restaurant?.pureVegRestaurant ?? false;
  const isVeg = isPureVeg ? true : isVegState;

  const categoriesAsync = useWatch(categoryControllerProvider);
  // The picker's own list, fetched fresh on open (compact=true): the cached
  // management list was loaded once per session, so categories the admin made
  // later never showed here (QA 24). The cached list shows until it arrives.
  const [pickerCategories, setPickerCategories] = useState<CategoryModel[] | null>(null);
  useEffect(() => {
    ref
      .read(categoryRepositoryProvider)
      .list({ compact: true })
      .then((list) => {
        if (mountedRef.current) setPickerCategories(list);
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Same rule as the backend (restaurantFood.service resolveCategoryForRestaurant):
  // a pure-veg restaurant can use Veg and Both categories, never Non-Veg ones.
  const approvedCategories = (pickerCategories ?? categoriesAsync.value ?? []).filter(
    (c) =>
      c.isApproved &&
      c.isActive &&
      (!isPureVeg || ['veg', 'both'].includes(c.foodTypeScope.trim().toLowerCase())),
  );

  const addonsAsync = useWatch(addonControllerProvider);

  // Unsaved-changes guard: back, the barrier and the close button ask before
  // throwing away what was typed.
  const snapshot = JSON.stringify([
    name, description, price, otherPrice, preparationTime, isVegState, isAvailable, isRecommended, categoryId,
    photos.map((p) => p.url ?? p.file?.uri), pickedVideo?.uri, videoRemoved,
    variants.map((v) => [v.name, v.price, v.otherPrice]),
  ]);
  const initialSnapshot = useRef(snapshot).current;
  const isDirty = snapshot !== initialSnapshot;
  const confirmClose = (): boolean => {
    if (isSaving) return false;
    if (!isDirty) return true;
    void confirmDiscardChanges().then((discard) => {
      if (discard && mountedRef.current) close();
    });
    return false;
  };
  useOverlayWillPop(confirmClose);

  const submit = async () => {
    const trimmedName = name.trim();
    if (trimmedName.length === 0) {
      showError('Item name is required.');
      return;
    }
    // Variants were shown on the form but never sent, and the price field is
    // hidden once there is one, so saving a sized dish failed on "valid price".
    const variantBody: Array<Record<string, any>> = [];
    for (const v of variants) {
      const vName = v.name.trim();
      const vPrice = tryParseDouble(v.price.trim());
      const vOther = tryParseDouble(v.otherPrice.trim()) ?? 0;
      if (vName.length === 0 && (vPrice ?? 0) === 0) continue; // a blank row
      if (vName.length === 0 || vPrice == null || vPrice <= 0) {
        showError('Each variant needs a name and a price above 0.');
        return;
      }
      // New rows only, and not real sizes such as "Extra Large" or "Cheese Burst".
      const looksLikeAddon =
        /\b(add|addon|add-on|topping|dip)\b|\bextra\b(?!\s*(large|small|big|long|jumbo))|\bcheese?\b(?!\s*burst)/i.test(vName);
      if (v.id.length === 0 && looksLikeAddon) {
        showError(`"${vName}" looks like an add-on, not a size. Add it under "Add-ons for this dish" instead.`);
        return;
      }
      variantBody.push({
        ...(v.id.length > 0 ? { id: v.id } : {}),
        name: vName,
        price: vPrice,
        otherPrice: vOther,
      });
    }
    // Rows were added but all left blank: the main price is hidden, so asking
    // for it would point at a field that isn't on screen.
    if (variants.length > 0 && variantBody.length === 0) {
      showError('Fill in at least one variant (name and price), or remove the empty variant rows.');
      return;
    }
    // With variants the server sets price to the lowest variant price itself;
    // sending the same value keeps older servers happy too.
    const finalPrice =
      variantBody.length > 0
        ? variantBody.map((v) => v['price'] as number).reduce((a, b) => (a < b ? a : b))
        : tryParseDouble(price.trim());
    if (finalPrice == null || finalPrice <= 0) {
      showError('Enter a price above 0.');
      return;
    }

    setIsSaving(true);
    try {
      // Upload the new photos in place, so the saved order is the one shown.
      const imageUrls: string[] = [];
      for (const photo of photos) {
        if (photo.url != null) {
          imageUrls.push(photo.url);
        } else {
          const url = await ref.read(restaurantRepositoryProvider).uploadAttachment(photo.file!, { folder: 'menu' });
          if (url.length === 0) throw new _UploadFailed('A photo could not be uploaded. Please try again.');
          imageUrls.push(url);
        }
      }
      const imageUrl = imageUrls.length > 0 ? imageUrls[0] : '';

      // null leaves the saved video alone; '' removes it.
      let videoUrl: string | null = null;
      if (pickedVideo != null) {
        videoUrl = await ref.read(menuRepositoryProvider).uploadVideo(pickedVideo);
        if (videoUrl.length === 0) throw new _UploadFailed('The video could not be uploaded. Please try again.');
      } else if (videoRemoved) {
        videoUrl = '';
      }

      const foodType = isVeg ? 'Veg' : 'Non-Veg';
      const parsedOtherPrice = tryParseDouble(otherPrice.trim()) ?? 0;

      if (isEditing) {
        await ref.read(menuControllerProvider.notifier).updateFood(existing!.id, {
          name: trimmedName,
          foodType,
          description: description.trim(),
          price: finalPrice,
          otherPrice: parsedOtherPrice,
          image: imageUrl,
          images: imageUrls,
          videoUrl,
          categoryId: categoryId ?? '',
          isAvailable,
          isRecommended,
          preparationTime: preparationTime.trim(),
          // Always the full set on edit, so removing the last size works.
          variants: variantBody,
        });
      } else {
        await ref.read(menuControllerProvider.notifier).createFood({
          name: trimmedName,
          foodType,
          description: description.trim(),
          price: finalPrice,
          otherPrice: parsedOtherPrice,
          image: imageUrl,
          images: imageUrls,
          videoUrl,
          categoryId,
          isAvailable,
          isRecommended,
          preparationTime: preparationTime.trim(),
          variants: variantBody,
        });
      }
      if (mountedRef.current) {
        close();
        showSnackBar({
          message: isEditing ? 'Item updated — pending re-approval.' : 'Item submitted for approval.',
        });
      }
    } catch (e) {
      showError(
        e instanceof ApiException
          ? e.message
          : e instanceof _UploadFailed
            ? e.message
            : 'Something went wrong. Please try again.',
      );
    } finally {
      if (mountedRef.current) setIsSaving(false);
    }
  };

  const pickCategory = async (categories: CategoryModel[]) => {
    // The price field's keyboard stays up otherwise and fights the new sheet.
    Keyboard.dismiss();
    const picked = await showModalBottomSheet<string>({
      isScrollControlled: true,
      backgroundColor: Colors.white,
      borderRadius: 20,
      builder: (closeSheet) => (
        <_CategoryPickerSheet categories={categories} selectedId={categoryId} onPick={(id) => closeSheet(id)} />
      ),
    });
    if (picked == null || !mountedRef.current) return;
    setCategoryId(picked.length === 0 ? null : picked);
  };

  /** The add-ons this dish is offered with, and a way to add one for it. */
  const buildDishAddons = () => {
    const dishId = existing!.id;
    const addons = (addonsAsync.value ?? ([] as AddonModel[])).filter(
      (a) => a.foodIds.length === 0 || a.foodIds.includes(dishId),
    );
    return (
      <View style={{ padding: 14, borderRadius: 16, borderWidth: 1, borderColor: Colors.grey300 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 16, fontWeight: 'bold', color: Colors.black87 }}>Add-ons for this dish</Text>
          </View>
          <Pressable
            onPress={() => void showAddonFormSheet({ forFoodId: dishId })}
            style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20 }}
          >
            <Icon name="add" color={AppColors.primary} size={18} />
            <View style={{ width: 8 }} />
            <Text style={{ color: AppColors.primary, fontSize: 14, fontWeight: '500' }}>Add add-on</Text>
          </Pressable>
        </View>
        <Text style={{ fontSize: 12, color: Colors.grey600 }}>
          Extras like Extra cheese or Dip. Customers see these separately from sizes.
        </Text>
        <View style={{ height: 8 }} />
        {addons.length === 0 ? (
          <Text style={{ fontSize: 13, color: Colors.grey600 }}>No add-ons yet.</Text>
        ) : (
          addons.map((a) => (
            <View key={a.id} style={{ paddingVertical: 4, flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 14, color: Colors.black87 }}>
                  {a.foodIds.length === 0 ? `${a.name} (all dishes)` : a.name}
                </Text>
              </View>
              {a.isPending && (
                <View style={{ paddingRight: 8 }}>
                  <Text style={{ fontSize: 11, color: orange800 }}>Pending approval</Text>
                </View>
              )}
              <Text style={{ fontWeight: '700', color: Colors.black87 }}>{`₹${a.price.toFixed(0)}`}</Text>
            </View>
          ))
        )}
      </View>
    );
  };

  const selectedCategoryName = approvedCategories.find((c) => c.id === categoryId)?.name ?? 'No category';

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
        contentContainerStyle={{ paddingLeft: 20, paddingRight: 20, paddingTop: 24, paddingBottom: 100 }}
      >
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={{ fontWeight: 'bold', fontSize: 20, color: Colors.black87 }}>
            {isEditing ? 'Edit Item' : 'Add Item'}
          </Text>
          <Pressable onPress={() => confirmClose() && close()} hitSlop={8} style={{ padding: 12 }}>
            <Icon name="close" color={Colors.black87} />
          </Pressable>
        </View>
        <View style={{ height: 8 }} />
        <LabeledTextField label="Item name" controller={name} onChanged={setName} hint="e.g. Paneer Tikka" required />
        <View style={{ height: 16 }} />
        <LabeledTextField label="Description" controller={description} onChanged={setDescription} maxLines={3} />
        <View style={{ height: 16 }} />
        <Text style={{ fontSize: 16, fontWeight: 'bold', color: Colors.black87 }}>Item price</Text>
        <View style={{ height: 8 }} />
        {variants.length > 0 && (
          <>
            <View
              style={{
                padding: 12,
                backgroundColor: AppColors.warningSurface,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: AppColors.warning,
                flexDirection: 'row',
              }}
            >
              <View style={{ flex: 1 }}>
                <Text style={{ color: AppColors.warningDark, fontSize: 13 }}>
                  Customers will see the lowest variant price first.
                </Text>
              </View>
            </View>
            <View style={{ height: 12 }} />
          </>
        )}
        {variants.length === 0 && (
          <View style={{ flexDirection: 'row' }}>
            <View style={{ flex: 1 }}>
              <LabeledTextField
                label="Price"
                controller={price}
                onChanged={setPrice}
                required
                keyboardType="numeric"
                inputFormatters={[decimalFormatter]}
                prefixText="₹ "
              />
            </View>
            <View style={{ width: 12 }} />
            <View style={{ flex: 1 }}>
              <LabeledTextField
                label="Strike price (optional)"
                controller={otherPrice}
                onChanged={setOtherPrice}
                keyboardType="numeric"
                inputFormatters={[decimalFormatter]}
                prefixText="₹ "
              />
            </View>
          </View>
        )}
        <View style={{ height: 16 }} />
        <View style={{ padding: 16, borderRadius: 16, borderWidth: 1, borderColor: Colors.grey300 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: 'bold', fontSize: 16, color: Colors.black87 }}>Variants</Text>
              <View style={{ height: 4 }} />
              <Text style={{ color: Colors.grey600, fontSize: 12 }}>
                Optional. Add multiple names and prices like Half, Full, Small, Large.
              </Text>
            </View>
            <View style={{ width: 8 }} />
            <Pressable
              onPress={addVariant}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                borderWidth: 1,
                borderColor: withAlpha(AppColors.primary, 0.5),
                borderRadius: 20,
                paddingHorizontal: 12,
                paddingVertical: 8,
                backgroundColor: withAlpha(AppColors.primary, 0.05),
              }}
            >
              <Icon name="add" color={AppColors.primary} size={18} />
              <View style={{ width: 8 }} />
              <Text style={{ color: AppColors.primary, fontSize: 13 }}>Add variant</Text>
            </Pressable>
          </View>
          {variants.length > 0 && (
            <>
              <View style={{ height: 16 }} />
              {variants.map((variant, index) => (
                <View
                  key={variant.key}
                  style={{
                    marginBottom: 12,
                    padding: 12,
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor: Colors.grey200,
                    backgroundColor: Colors.grey50,
                  }}
                >
                  {/* Name on its own line, prices below: four fields in one
                      row left the price boxes too narrow to read. */}
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <View style={{ flex: 1 }}>
                      <LabeledTextField
                        label="Variant name"
                        hint="e.g. Small, Half"
                        controller={variant.name}
                        onChanged={(v) => updateVariant(index, 'name', v)}
                      />
                    </View>
                    <Pressable onPress={() => removeVariant(index)} style={{ padding: 12 }}>
                      <Icon name="delete_outline" color={Colors.black54} />
                    </Pressable>
                  </View>
                  <View style={{ height: 10 }} />
                  <View style={{ flexDirection: 'row' }}>
                    <View style={{ flex: 1 }}>
                      <LabeledTextField
                        label="Price"
                        controller={variant.price}
                        onChanged={(v) => updateVariant(index, 'price', v)}
                        keyboardType="decimal-pad"
                        inputFormatters={[decimalFormatter]}
                        prefixText="₹ "
                      />
                    </View>
                    <View style={{ width: 10 }} />
                    <View style={{ flex: 1 }}>
                      <LabeledTextField
                        label="MRP (optional)"
                        controller={variant.otherPrice}
                        onChanged={(v) => updateVariant(index, 'otherPrice', v)}
                        keyboardType="decimal-pad"
                        inputFormatters={[decimalFormatter]}
                        prefixText="₹ "
                      />
                    </View>
                  </View>
                </View>
              ))}
            </>
          )}
        </View>
        {/* Add-ons are extras on top of the size ("Extra cheese"), shown to
            the customer as their own list. A size is one choice; an extra is
            not, so they must not be entered as variants. */}
        {isEditing && (
          <>
            <View style={{ height: 16 }} />
            {buildDishAddons()}
          </>
        )}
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
          onChanged={isPureVeg ? () => {} : (v: boolean) => setIsVeg(v)}
        />
        {isPureVeg && (
          <>
            <View style={{ height: 6 }} />
            <Text style={{ fontSize: 11, color: Colors.black45 }}>
              Your restaurant is pure veg — all items must be Veg.
            </Text>
          </>
        )}
        <View style={{ height: 16 }} />
        <Text style={{ fontSize: 13, fontWeight: '700', color: Colors.black87 }}>Category (optional)</Text>
        <View style={{ height: 8 }} />
        {/* A sheet rather than a dropdown: with many categories the dropdown
            menu ran off the screen and could not be scrolled. */}
        <View
          style={{
            paddingHorizontal: 16,
            paddingVertical: 4,
            backgroundColor: Colors.white,
            borderRadius: 14,
            borderWidth: 1,
            borderColor: Colors.black12,
          }}
        >
          <Pressable onPress={() => void pickCategory(approvedCategories)}>
            <View style={{ paddingVertical: 12, flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 16, color: Colors.black87 }}>{selectedCategoryName}</Text>
              </View>
              <Icon name="arrow_drop_down" color={Colors.black54} />
            </View>
          </Pressable>
        </View>
        <View style={{ height: 16 }} />
        <LabeledTextField
          label="Preparation time (mins)"
          controller={preparationTime}
          onChanged={setPreparationTime}
          keyboardType="numeric"
        />
        <View style={{ height: 16 }} />
        <Text style={{ fontSize: 13, fontWeight: '700', color: Colors.black87 }}>
          {`Item photos (${photos.length}/${_maxPhotos})`}
        </Text>
        <View style={{ height: 4 }} />
        <Text style={{ fontSize: 11, color: Colors.black45 }}>
          The first photo is the one shown in the menu. Tap another to make it first.
        </Text>
        <View style={{ height: 8 }} />
        <_PhotoGrid
          photos={photos}
          maxCount={_maxPhotos}
          onAdd={() => void addPhoto()}
          onRemove={(i) => setPhotos((prev) => prev.filter((_, j) => j !== i))}
          onMakePrimary={makePrimary}
        />
        <View style={{ height: 16 }} />
        <Text style={{ fontSize: 13, fontWeight: '700', color: Colors.black87 }}>Item video (optional)</Text>
        <View style={{ height: 8 }} />
        <_VideoTile
          hasVideo={hasVideo}
          label={pickedVideo != null ? (pickedVideo.fileName ?? pickedVideo.uri.split('/').pop() ?? null) : hasVideo ? 'Video added' : null}
          onPick={() => void pickVideo()}
          onRemove={removeVideo}
        />
        <View style={{ height: 16 }} />
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View style={{ flex: 1 }}>
            <Text style={theme.textTheme.bodyMedium}>Available for order</Text>
          </View>
          <_Switch value={isAvailable} onChanged={setIsAvailable} />
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View style={{ flex: 1 }}>
            <Text style={theme.textTheme.bodyMedium}>Mark as recommended</Text>
          </View>
          <_Switch value={isRecommended} onChanged={setIsRecommended} />
        </View>
        <View style={{ height: 28 }} />
        <Pressable
          onPress={isSaving ? undefined : () => void submit()}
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

/** Material Switch with `activeThumbColor: AppColors.primary`. */
function _Switch({ value, onChanged }: { value: boolean; onChanged: (v: boolean) => void }) {
  return (
    <Switch
      value={value}
      onValueChange={onChanged}
      thumbColor={value ? AppColors.primary : Colors.white}
      trackColor={{ true: withAlpha(AppColors.primary, 0.5), false: Colors.grey300 }}
    />
  );
}

/** The category picker: a search field over "No category" + every category. */
function _CategoryPickerSheet({
  categories,
  selectedId,
  onPick,
}: {
  categories: CategoryModel[];
  selectedId: string | null;
  onPick: (id: string) => void;
}) {
  const { height } = useWindowDimensions();
  const [query, setQuery] = useState('');
  const shown = categories.filter((c) => c.name.toLowerCase().includes(query));

  const tile = (key: string, title: string, checked: boolean, id: string) => (
    <Pressable
      key={key}
      onPress={() => onPick(id)}
      style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16 }}
    >
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 16, color: Colors.black87 }}>{title}</Text>
      </View>
      {checked && <Icon name="check" color={AppColors.primary} />}
    </Pressable>
  );

  return (
    // Shrinks (flexShrink) to the space above the keyboard instead of pushing
    // its search box off the top of the screen.
    <View style={{ height: height * 0.7, flexShrink: 1 }}>
      <View style={{ paddingLeft: 16, paddingRight: 16, paddingTop: 16, paddingBottom: 8 }}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            borderWidth: 1,
            borderColor: Colors.grey600,
            borderRadius: 4,
            paddingHorizontal: 12,
          }}
        >
          <Icon name="search" color={Colors.black54} />
          <View style={{ width: 12 }} />
          <TextInput
            style={{ flex: 1, color: Colors.black87, fontSize: 16, paddingVertical: 16 }}
            placeholder="Search category"
            placeholderTextColor={Colors.black54}
            onChangeText={(v) => setQuery(v.trim().toLowerCase())}
          />
        </View>
      </View>
      <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled">
        {tile('__none__', 'No category', selectedId == null, '')}
        {shown.map((c) => tile(c.id, c.name, c.id === selectedId, c.id))}
      </ScrollView>
    </View>
  );
}

/** One grid thumbnail; a saved url that fails to load shows a broken-image tile. */
function _Thumb({ photo }: { photo: _DishPhoto }) {
  const [failed, setFailed] = useState(false);
  if (photo.url != null) {
    if (failed) {
      return (
        <View style={{ flex: 1, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="broken_image_outlined" color={Colors.black26} />
        </View>
      );
    }
    return (
      <Image
        source={{ uri: photo.url }}
        contentFit="cover"
        cachePolicy="memory-disk"
        style={{ flex: 1 }}
        onError={() => setFailed(true)}
      />
    );
  }
  return <Image source={{ uri: photo.file!.uri }} contentFit="cover" style={{ flex: 1 }} />;
}

/** The dish photos, primary first, with an "add" tile until [maxCount]. */
function _PhotoGrid({
  photos,
  maxCount,
  onAdd,
  onRemove,
  onMakePrimary,
}: {
  photos: _DishPhoto[];
  maxCount: number;
  onAdd: () => void;
  onRemove: (index: number) => void;
  onMakePrimary: (index: number) => void;
}) {
  const [width, setWidth] = useState(0);
  const showAdd = photos.length < maxCount;
  // 3 columns, 10 spacing.
  const cell = width > 0 ? (width - 20) / 3 : 0;

  return (
    <View
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}
    >
      {cell > 0 &&
        photos.map((photo, index) => {
          const isPrimary = index === 0;
          return (
            <Pressable
              key={photo.url ?? photo.file?.uri ?? index}
              onPress={isPrimary ? undefined : () => onMakePrimary(index)}
              style={{ width: cell, height: cell }}
            >
              <View style={{ flex: 1, borderRadius: 12, overflow: 'hidden' }}>
                <_Thumb photo={photo} />
              </View>
              {isPrimary && (
                <View
                  style={{
                    position: 'absolute',
                    left: 4,
                    bottom: 4,
                    paddingHorizontal: 6,
                    paddingVertical: 2,
                    backgroundColor: AppColors.primary,
                    borderRadius: 6,
                  }}
                >
                  <Text style={{ fontSize: 10, color: Colors.white, fontWeight: '700' }}>Primary</Text>
                </View>
              )}
              <Pressable
                onPress={() => onRemove(index)}
                style={{
                  position: 'absolute',
                  top: 4,
                  right: 4,
                  padding: 3,
                  backgroundColor: Colors.black54,
                  borderRadius: 999,
                }}
              >
                <Icon name="close" color={Colors.white} size={14} />
              </Pressable>
            </Pressable>
          );
        })}
      {cell > 0 && showAdd && (
        <Pressable
          onPress={onAdd}
          style={{
            width: cell,
            height: cell,
            backgroundColor: Colors.white,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: Colors.black12,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="add_photo_alternate_outlined" color={AppColors.primary} />
        </Pressable>
      )}
    </View>
  );
}

/**
 * Add / replace / remove the dish video. No player here: the restaurant only
 * needs to know one is attached; customers see it in the dish gallery.
 */
function _VideoTile({
  hasVideo,
  label,
  onPick,
  onRemove,
}: {
  hasVideo: boolean;
  label: string | null;
  onPick: () => void;
  onRemove: () => void;
}) {
  return (
    <View
      style={{
        paddingHorizontal: 12,
        paddingVertical: 10,
        backgroundColor: Colors.white,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: Colors.black12,
        flexDirection: 'row',
        alignItems: 'center',
      }}
    >
      <Icon
        name={hasVideo ? 'play_circle_fill_rounded' : 'video_call_outlined'}
        color={AppColors.primary}
        size={28}
      />
      <View style={{ width: 10 }} />
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={{ fontSize: 13, color: Colors.black87 }}>
          {hasVideo ? (label ?? 'Video added') : 'Add a short video (MP4, up to 12 MB)'}
        </Text>
      </View>
      <Pressable onPress={onPick} style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20 }}>
        <Text style={{ color: AppColors.primary, fontSize: 14, fontWeight: '500' }}>{hasVideo ? 'Replace' : 'Add'}</Text>
      </Pressable>
      {hasVideo && (
        <Pressable onPress={onRemove} accessibilityLabel="Remove video" style={{ padding: 12 }}>
          <Icon name="delete_outline" color={AppColors.error} />
        </Pressable>
      )}
    </View>
  );
}
