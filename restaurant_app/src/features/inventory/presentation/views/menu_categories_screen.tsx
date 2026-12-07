import React, { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { Text } from "../../../../ui/Text";
import { Icon } from "../../../../ui/Icon";
import { router } from "../../../../ui/router";
import {
  showDialog,
  showModalBottomSheet,
  showSnackBar,
  useOverlayClose,
} from "../../../../ui/overlay";
import {
  useProviderRef,
  useWatch,
  type WidgetRef,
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
import { CategoryModel } from "../../../menu_categories/domain/category_model";
import { categoryControllerProvider } from "../../../menu_categories/presentation/controllers/category_controller";
import { LabeledTextField } from "../../../registration/presentation/widgets/labeled_text_field";
import {
  ImagePickerTile,
  pickImageWithSourceSheet,
} from "../../../registration/presentation/widgets/image_picker_tile";
import { restaurantRepositoryProvider } from "../../../restaurant_profile/data/restaurant_repository";
import { restaurantProfileControllerProvider } from "../../../restaurant_profile/presentation/controllers/restaurant_profile_controller";
import { AppRefreshIndicator } from "../../../../core/widgets/app_refresh_indicator";

/** The picked file type, whatever the image_picker_tile port returns (Dart `XFile`). */
type PickedImage = NonNullable<
  Awaited<ReturnType<typeof pickImageWithSourceSheet>>
>;

const secondaryText = (theme: AppThemeData) =>
  theme.isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight;

export function MenuCategoriesScreen() {
  const theme = useAppTheme();
  const ref = useProviderRef();
  const insets = useSafeAreaInsets();
  const categoriesAsync = useWatch(categoryControllerProvider);

  const onRefresh = () =>
    ref.read(categoryControllerProvider.notifier).refresh();

  return (
    <View style={{ flex: 1, backgroundColor: theme.scaffoldBackgroundColor }}>
      {/* AppBar */}
      <View
        style={{
          paddingTop: insets.top,
          backgroundColor: theme.scaffoldBackgroundColor,
          flexDirection: "row",
          alignItems: "center",
          minHeight: insets.top + 56,
        }}
      >
        <Pressable
          onPress={() => {
            if (router.canPop()) router.pop();
          }}
          style={{
            width: 56,
            height: 56,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Icon name="arrow_back" color={theme.colorScheme.onSurface} />
        </Pressable>
        <View style={{ flex: 1, paddingRight: 16 }}>
          <Text
            style={{
              color: theme.colorScheme.onSurface,
              fontWeight: "bold",
              fontSize: 18,
            }}
          >
            Menu Categories
          </Text>
          <Text
            style={{ color: secondaryText(theme), fontSize: 11 }}
            numberOfLines={2}
          >
            Create categories, track approvals, and resubmit edits safely.
          </Text>
        </View>
      </View>
      {categoriesAsync.when({
        loading: () => (
          <View
            style={{ flex: 1, alignItems: "center", justifyContent: "center" }}
          >
            <ActivityIndicator color={AppColors.primary} />
          </View>
        ),
        error: (error) => (
          <AppRefreshIndicator
            onRefresh={onRefresh}
            child={
              <ScrollView>
                <View style={{ padding: 24 }}>
                  <Text style={{ textAlign: "center" }}>
                    {error instanceof ApiException
                      ? error.message
                      : "Failed to load categories."}
                  </Text>
                </View>
              </ScrollView>
            }
          />
        ),
        data: (all) => {
          // GET /categories also returns the approved admin/global ones (the
          // dish form's picker needs them). This screen manages only the
          // restaurant's own: the ones it owns (`canEdit`, restaurantId = it).
          const categories = all.filter((c) => !c.isGlobal && c.canEdit);
          return (
          <AppRefreshIndicator
            onRefresh={onRefresh}
            child={
              <ScrollView contentContainerStyle={{ padding: 16 }}>
                <HowThisWorksCard theme={theme} />
                <View style={{ height: 16 }} />
                <Pressable
                  onPress={() => void showCategorySheet({})}
                  style={({ pressed }) => ({
                    height: 48,
                    borderRadius: 14,
                    backgroundColor: AppColors.primary,
                    opacity: pressed ? 0.85 : 1,
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "center",
                  })}
                >
                  <Icon name="add" color="#FFFFFF" size={20} />
                  <View style={{ width: 8 }} />
                  <Text style={{ color: "#FFFFFF", fontWeight: "bold", fontSize: 15 }}>
                    Add category
                  </Text>
                </Pressable>
                <View style={{ height: 24 }} />
                {categories.length === 0 ? (
                  <View style={{ paddingVertical: 48, alignItems: "center" }}>
                    <Text style={{ color: secondaryText(theme) }}>
                      No categories yet. Add your first one above.
                    </Text>
                  </View>
                ) : (
                  categories.map((category) => (
                    <React.Fragment key={category.id}>
                      <CategoryCard
                        theme={theme}
                        widgetRef={ref}
                        category={category}
                      />
                      <View style={{ height: 16 }} />
                    </React.Fragment>
                  ))
                )}
              </ScrollView>
            }
          />
          );
        },
      })}
    </View>
  );
}

function HowThisWorksCard({ theme }: { theme: AppThemeData }) {
  return (
    <View
      style={{
        padding: 16,
        backgroundColor: theme.cardColor,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: withAlpha(theme.dividerColor, 0.3),
      }}
    >
      <Text
        style={{
          fontWeight: "bold",
          fontSize: 16,
          color: theme.colorScheme.onSurface,
        }}
      >
        How this works
      </Text>
      <View style={{ height: 8 }} />
      <Text
        style={{
          color: theme.isDark ? AppColors.textSecondaryDark : "#4A5568",
          fontSize: 14,
          lineHeight: 14 * 1.4,
        }}
      >
        New categories stay pending until admin approval. Editing an approved
        category sends it back for review. Only approved categories can be used
        for food uploads.
      </Text>
    </View>
  );
}

function CategoryCard({
  theme,
  widgetRef,
  category,
}: {
  theme: AppThemeData;
  widgetRef: WidgetRef;
  category: CategoryModel;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const badgeColor = category.isPending ? AppColors.warning : AppColors.primary;
  return (
    <View
      style={{
        padding: 16,
        backgroundColor: theme.cardColor,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: withAlpha(theme.dividerColor, 0.3),
        flexDirection: "row",
        alignItems: "flex-start",
      }}
    >
      <View
        style={{
          width: 70,
          height: 70,
          backgroundColor: theme.isDark
            ? AppColors.surfaceVariantDark
            : "#F5F6FA",
          borderRadius: 12,
          overflow: "hidden",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {category.image.length > 0 ? (
          imageFailed ? (
            <Icon name="fastfood" color={Colors.grey} />
          ) : (
            <Image
              source={{ uri: category.image }}
              contentFit="cover"
              cachePolicy="memory-disk"
              style={{ width: 70, height: 70 }}
              onError={() => setImageFailed(true)}
            />
          )
        ) : (
          <Text
            style={{
              fontWeight: "bold",
              fontSize: 24,
              color: theme.colorScheme.onSurface,
            }}
          >
            {category.name.length > 0
              ? category.name.substring(0, 1).toUpperCase()
              : "?"}
          </Text>
        )}
      </View>
      <View style={{ width: 16 }} />
      <View style={{ flex: 1 }}>
        <Text
          style={{
            fontWeight: "bold",
            fontSize: 16,
            color: theme.colorScheme.onSurface,
          }}
        >
          {category.name}
        </Text>
        <View style={{ height: 8 }} />
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <View
            style={{
              paddingHorizontal: 10,
              paddingVertical: 4,
              backgroundColor: withAlpha(badgeColor, 0.1),
              borderRadius: 12,
              borderWidth: 0.5,
              borderColor: badgeColor,
              flexDirection: "row",
              alignItems: "center",
            }}
          >
            <Icon
              name={category.isPending ? "access_time" : "check_circle_outline"}
              size={12}
              color={badgeColor}
            />
            <View style={{ width: 4 }} />
            <Text
              style={{ color: badgeColor, fontSize: 12, fontWeight: "bold" }}
            >
              {category.isPending
                ? "Pending"
                : category.isApproved
                  ? "Approved"
                  : "Rejected"}
            </Text>
          </View>
          <View
            style={{
              paddingHorizontal: 10,
              paddingVertical: 4,
              backgroundColor: withAlpha(AppColors.primary, 0.1),
              borderRadius: 12,
            }}
          >
            <Text
              style={{
                color: AppColors.primary,
                fontSize: 12,
                fontWeight: "bold",
              }}
            >
              {category.foodTypeScope}
            </Text>
          </View>
        </View>
        <View style={{ height: 12 }} />
        <Text
          style={{ color: secondaryText(theme), fontSize: 13 }}
        >{`${category.itemCount} item(s) linked`}</Text>
        {category.approvalStatus === "rejected" &&
        category.rejectionReason.length > 0 ? (
          <>
            <View style={{ height: 8 }} />
            <Text
              style={{ color: AppColors.error, fontSize: 12 }}
            >{`Rejected: ${category.rejectionReason}`}</Text>
          </>
        ) : null}
      </View>
      <View style={{ width: 8 }} />
      <View>
        <IconAction
          theme={theme}
          icon="edit_outlined"
          color={AppColors.primary}
          onTap={
            category.canEdit
              ? () => showCategorySheet({ existing: category })
              : undefined
          }
        />
        <View style={{ height: 12 }} />
        <IconAction
          theme={theme}
          icon="delete_outline"
          color={Colors.red}
          dimmed={!category.canDelete}
          onTap={
            category.canDelete
              ? () => void confirmDelete(widgetRef, category)
              : () =>
                  showSnackBar({
                    message:
                      category.itemCount > 0
                        ? `Move or delete its ${category.itemCount} item${category.itemCount === 1 ? "" : "s"} first.`
                        : "This category cannot be deleted.",
                  })
          }
        />
      </View>
    </View>
  );
}

function IconAction({
  theme,
  icon,
  color,
  onTap,
  dimmed = false,
}: {
  theme: AppThemeData;
  icon: string;
  color: string;
  onTap?: () => void;
  dimmed?: boolean;
}) {
  return (
    <Pressable onPress={onTap} disabled={onTap == null}>
      <View
        style={{
          width: 32,
          height: 32,
          borderRadius: 16,
          backgroundColor: theme.isDark
            ? AppColors.surfaceVariantDark
            : "#F5F6FA",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Icon
          name={icon}
          size={16}
          color={onTap == null || dimmed ? withAlpha(color, 0.3) : color}
        />
      </View>
    </Pressable>
  );
}

/** Material AlertDialog body: title, content, text-button actions. */
function AlertDialogBody({
  title,
  content,
  onCancel,
  onConfirm,
}: {
  title: string;
  content: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const theme = useAppTheme();
  return (
    <View style={{ padding: 24, paddingBottom: 12 }}>
      <Text style={{ fontSize: 24, color: theme.colorScheme.onSurface }}>
        {title}
      </Text>
      <View style={{ height: 16 }} />
      <Text style={{ fontSize: 14, color: theme.colorScheme.onSurface }}>
        {content}
      </Text>
      <View style={{ height: 24 }} />
      <View style={{ flexDirection: "row", justifyContent: "flex-end" }}>
        <Pressable
          onPress={onCancel}
          style={{ paddingHorizontal: 12, paddingVertical: 10 }}
        >
          <Text style={{ color: AppColors.primary, fontWeight: "500" }}>
            Cancel
          </Text>
        </Pressable>
        <Pressable
          onPress={onConfirm}
          style={{ paddingHorizontal: 12, paddingVertical: 10 }}
        >
          <Text style={{ color: Colors.red, fontWeight: "500" }}>Delete</Text>
        </Pressable>
      </View>
    </View>
  );
}

async function confirmDelete(
  ref: WidgetRef,
  category: CategoryModel,
): Promise<void> {
  const confirmed = await showDialog<boolean>({
    builder: (close) => (
      <AlertDialogBody
        title="Delete category?"
        content={`This will permanently remove "${category.name}".`}
        onCancel={() => close(false)}
        onConfirm={() => close(true)}
      />
    ),
  });
  if (confirmed !== true) return;
  try {
    await ref.read(categoryControllerProvider.notifier).delete(category.id);
  } catch (e) {
    const message =
      e instanceof ApiException ? e.message : "Failed to delete category.";
    showSnackBar({ message, backgroundColor: AppColors.error });
  }
}

function showCategorySheet({
  existing,
}: { existing?: CategoryModel | null } = {}): void {
  void showModalBottomSheet({
    isScrollControlled: true,
    backgroundColor: "transparent",
    borderRadius: 0,
    builder: () => <CreateCategoryBottomSheet existing={existing} />,
  });
}

export interface CreateCategoryBottomSheetProps {
  existing?: CategoryModel | null;
}

export function CreateCategoryBottomSheet({
  existing,
}: CreateCategoryBottomSheetProps) {
  const theme = useAppTheme();
  const ref = useProviderRef();
  const close = useOverlayClose();

  const [name, setName] = useState(existing?.name ?? "");
  const [type, setType] = useState(existing?.type ?? "");
  const [keepActive, setKeepActive] = useState(existing?.isActive ?? true);
  const [dietScopeState, setDietScope] = useState(
    existing?.foodTypeScope ?? "Veg",
  );
  const [existingImageUrl, setExistingImageUrl] = useState(
    existing?.image ?? "",
  );
  const [pickedImage, setPickedImage] = useState<PickedImage | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [existingImageFailed, setExistingImageFailed] = useState(false);

  const isEditing = existing != null;

  const restaurant = useWatch(restaurantProfileControllerProvider).value;
  const isPureVeg = restaurant?.pureVegRestaurant ?? false;

  const options = isPureVeg ? ["Veg"] : ["Veg", "Non-Veg", "Both"];
  // Dart reassigns _dietScope during build when it isn't an option.
  const dietScope = options.includes(dietScopeState)
    ? dietScopeState
    : options[0];

  const submit = async () => {
    const trimmedName = name.trim();
    if (trimmedName.length === 0) {
      showSnackBar({
        message: "Category name is required.",
        backgroundColor: AppColors.error,
      });
      return;
    }

    const current = ref.read(restaurantProfileControllerProvider).value;
    if (current != null && current.pureVegRestaurant && dietScope !== "Veg") {
      showSnackBar({
        message: "Pure veg restaurants can only create Veg categories.",
        backgroundColor: AppColors.error,
      });
      return;
    }

    setIsSaving(true);
    try {
      let imageUrl = existingImageUrl;
      if (pickedImage != null) {
        imageUrl = await ref
          .read(restaurantRepositoryProvider)
          .uploadAttachment(pickedImage, { folder: "menu" });
      }

      if (isEditing) {
        await ref
          .read(categoryControllerProvider.notifier)
          .updateCategory(existing!.id, {
            name: trimmedName,
            foodTypeScope: dietScope,
            type: type.trim(),
            image: imageUrl,
            isActive: keepActive,
          });
      } else {
        await ref.read(categoryControllerProvider.notifier).create({
          name: trimmedName,
          foodTypeScope: dietScope,
          type: type.trim(),
          image: imageUrl,
          isActive: keepActive,
        });
      }
      close();
      showSnackBar({
        message: isEditing
          ? "Category updated — pending re-approval."
          : "Category submitted for approval.",
      });
    } catch (e) {
      const message =
        e instanceof ApiException
          ? e.message
          : "Something went wrong. Please try again.";
      showSnackBar({ message, backgroundColor: AppColors.error });
    } finally {
      setIsSaving(false);
    }
  };

  const pick = async () => {
    const file = await pickImageWithSourceSheet();
    if (file != null) setPickedImage(file);
  };

  const imagePlaceholder = () => (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
      <Icon name="cloud_upload_outlined" color={AppColors.primary} size={28} />
      <View style={{ height: 6 }} />
      <Text style={{ fontSize: 12, color: Colors.black45 }}>
        Tap to upload image
      </Text>
    </View>
  );

  const buildImagePicker = () => {
    if (pickedImage != null) {
      return (
        <ImagePickerTile
          label="Category image"
          image={pickedImage}
          height={120}
          onPick={() => void pick()}
          onRemove={() => {
            setPickedImage(null);
            setExistingImageUrl("");
          }}
        />
      );
    }
    return (
      <View>
        <Text
          style={{ fontSize: 13, fontWeight: "700", color: Colors.black87 }}
        >
          Category image
        </Text>
        <View style={{ height: 8 }} />
        <Pressable onPress={() => void pick()}>
          <View
            style={{
              height: 120,
              width: "100%",
              backgroundColor: Colors.white,
              borderRadius: 14,
              borderWidth: 1,
              borderColor: Colors.black12,
            }}
          >
            {existingImageUrl.length > 0 ? (
              <View style={{ flex: 1 }}>
                <View
                  style={{
                    position: "absolute",
                    top: 0,
                    left: 0,
                    right: 0,
                    bottom: 0,
                    borderRadius: 14,
                    overflow: "hidden",
                  }}
                >
                  {existingImageFailed ? (
                    imagePlaceholder()
                  ) : (
                    <Image
                      source={{ uri: existingImageUrl }}
                      contentFit="cover"
                      cachePolicy="memory-disk"
                      style={{ width: "100%", height: "100%" }}
                      onError={() => setExistingImageFailed(true)}
                    />
                  )}
                </View>
                <Pressable
                  onPress={() => setExistingImageUrl("")}
                  style={{
                    position: "absolute",
                    top: 6,
                    right: 6,
                    padding: 4,
                    borderRadius: 999,
                    backgroundColor: Colors.black54,
                  }}
                >
                  <Icon name="close" color={Colors.white} size={16} />
                </Pressable>
              </View>
            ) : (
              imagePlaceholder()
            )}
          </View>
        </Pressable>
      </View>
    );
  };

  const buildDropdown = () => (
    <Pressable
      onPress={async () => {
        // RN: no DropdownButton — the options open in a small menu dialog.
        const picked = await showDialog<string>({
          builder: (closeMenu) => (
            <View style={{ paddingVertical: 8 }}>
              {options.map((value) => (
                <Pressable
                  key={value}
                  onPress={() => closeMenu(value)}
                  style={{ paddingHorizontal: 24, paddingVertical: 14 }}
                >
                  <Text
                    style={{
                      color: theme.colorScheme.onSurface,
                      fontWeight: value === dietScope ? "bold" : "normal",
                    }}
                  >
                    {value}
                  </Text>
                </Pressable>
              ))}
            </View>
          ),
        });
        if (picked != null) setDietScope(picked);
      }}
      style={{
        paddingHorizontal: 16,
        paddingVertical: 4,
        backgroundColor: theme.cardColor,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: withAlpha(theme.dividerColor, 0.5),
      }}
    >
      <View style={{ height: 48, flexDirection: "row", alignItems: "center" }}>
        <Text style={{ flex: 1, color: theme.colorScheme.onSurface }}>
          {dietScope}
        </Text>
        <Icon name="keyboard_arrow_down" color={secondaryText(theme)} />
      </View>
    </Pressable>
  );

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View
        style={{
          backgroundColor: theme.scaffoldBackgroundColor,
          borderTopLeftRadius: 24,
          borderTopRightRadius: 24,
          paddingLeft: 20,
          paddingRight: 20,
          paddingTop: 24,
          paddingBottom: 24,
        }}
      >
        <ScrollView keyboardShouldPersistTaps="handled">
          <View
            style={{ flexDirection: "row", justifyContent: "space-between" }}
          >
            <View style={{ flex: 1 }}>
              <Text
                style={{
                  fontWeight: "bold",
                  fontSize: 20,
                  color: theme.colorScheme.onSurface,
                }}
              >
                {isEditing ? "Edit Category" : "Create Category"}
              </Text>
              <View style={{ height: 4 }} />
              <Text style={{ color: secondaryText(theme), fontSize: 13 }}>
                {isEditing
                  ? "Editing sends this category back for admin approval."
                  : "Choose the diet scope carefully before sending it for approval."}
              </Text>
            </View>
            <Pressable
              onPress={() => close()}
              style={{
                width: 48,
                height: 48,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name="close" color={theme.colorScheme.onSurface} />
            </Pressable>
          </View>
          <View style={{ height: 24 }} />
          <LabeledTextField
            label="Category Name"
            controller={name}
            onChanged={setName}
            hint="Enter category name"
          />
          <View style={{ height: 16 }} />
          <Text style={{ fontWeight: "bold", fontSize: 14 }}>Diet Scope</Text>
          <View style={{ height: 8 }} />
          {buildDropdown()}
          <View style={{ height: 16 }} />
          <LabeledTextField
            label="Optional Type Label"
            controller={type}
            onChanged={setType}
            hint="Examples: Starters, Desserts, Drinks"
          />
          <View style={{ height: 16 }} />
          {buildImagePicker()}
          <View style={{ height: 16 }} />
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <Pressable
              onPress={() => setKeepActive((v) => !v)}
              style={{
                height: 24,
                width: 24,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <View
                style={{
                  width: 18,
                  height: 18,
                  borderRadius: 2,
                  borderWidth: 2,
                  borderColor: keepActive ? Colors.blue : secondaryText(theme),
                  backgroundColor: keepActive ? Colors.blue : "transparent",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {keepActive ? (
                  <Icon name="check" size={14} color={Colors.white} />
                ) : null}
              </View>
            </Pressable>
            <View style={{ width: 8 }} />
            <Text style={{ color: theme.colorScheme.onSurface, fontSize: 14 }}>
              Keep category active
            </Text>
          </View>
          <View style={{ height: 32 }} />
          <View style={{ flexDirection: "row" }}>
            <Pressable
              onPress={() => close()}
              style={{
                flex: 1,
                height: 52,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: withAlpha(theme.dividerColor, 0.5),
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text
                style={{
                  color: theme.colorScheme.onSurface,
                  fontWeight: "bold",
                  fontSize: 16,
                }}
              >
                Cancel
              </Text>
            </Pressable>
            <View style={{ width: 16 }} />
            <Pressable
              onPress={isSaving ? undefined : () => void submit()}
              disabled={isSaving}
              style={{
                flex: 1,
                height: 52,
                borderRadius: 12,
                backgroundColor: isSaving
                  ? withAlpha(theme.colorScheme.onSurface, 0.12)
                  : AppColors.primary,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {isSaving ? (
                <View
                  style={{
                    height: 20,
                    width: 20,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <ActivityIndicator size="small" color={Colors.white} />
                </View>
              ) : (
                <Text
                  style={{
                    color: Colors.white,
                    fontWeight: "bold",
                    fontSize: 16,
                  }}
                >
                  {isEditing ? "Save" : "Create"}
                </Text>
              )}
            </Pressable>
          </View>
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  );
}
