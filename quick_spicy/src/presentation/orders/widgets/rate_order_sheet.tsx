import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useProviderRef } from '../../../core/state/riverpod';
import { ReviewService } from '../../../core/services/review_service';
import { Haptics } from '../../../core/utils/haptics';
import type { OrderItem, OrderModel } from '../../../data/models/order_model';
import { Icon } from '../../../ui/Icon';
import { showModalBottomSheet, useOverlayClose } from '../../../ui/overlay';
import { Text, TextInput } from '../../../ui/Text';
import { AppColors, Colors, usePalette, withAlpha } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import { AppSnackbar } from '../../common_widgets/app_snackbar';
import { ImageCategory, SmartImage } from '../../common_widgets/smart_image';
import { ordersViewModelProvider } from '../viewmodels/orders_viewmodel';

/**
 * Rates a delivered order: the restaurant, and the partner who brought it.
 *
 * Each side is sent independently, and the server accepts each only once — so
 * a side already rated is left out of this sheet entirely rather than offered
 * again and rejected.
 */
export class RateOrderSheet {
  private constructor() {}

  static show(order: OrderModel): Promise<boolean | undefined> {
    return showModalBottomSheet<boolean>({
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: 'transparent',
      borderRadius: 0,
      builder: () => <RateOrderSheetBody order={order} />,
    });
  }
}

function RateOrderSheetBody({ order }: { order: OrderModel }) {
  const theme = useAppTheme();
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const { height: screenHeight } = useWindowDimensions();
  const ref = useProviderRef();
  const pop = useOverlayClose();
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  const [restaurantRating, setRestaurantRating] = useState(0);
  const [deliveryRating, setDeliveryRating] = useState(0);
  const [restaurantComment, setRestaurantComment] = useState('');
  const [deliveryComment, setDeliveryComment] = useState('');
  const [submitting, setSubmitting] = useState(false);

  /**
   * Per-dish scores, keyed by itemId. Optional throughout: the server accepts
   * a rating with none of these.
   */
  const [itemRatings, setItemRatings] = useState<Map<string, number>>(new Map());
  const [itemComments, setItemComments] = useState<Record<string, string>>({});

  /**
   * One entry per distinct dish. An order can list the same itemId twice
   * (different variants), and the server rejects a dish rated twice.
   */
  const rateableItems: OrderItem[] = (() => {
    const seen = new Set<string>();
    return order.items.filter((i) => {
      if (i.itemId.length === 0 || seen.has(i.itemId)) return false;
      seen.add(i.itemId);
      return true;
    });
  })();

  /** Whether this sheet still has a restaurant / a partner to rate. */
  const canRateRestaurant = !order.hasRatedRestaurant;
  const canRateDelivery = !order.hasRatedDelivery && (order.deliveryPartner != null || order.isDelivered);

  /** Every side on show has to be scored, and at least one has to be on show. */
  const canSubmit =
    (canRateRestaurant || canRateDelivery) &&
    (!canRateRestaurant || restaurantRating > 0) &&
    (!canRateDelivery || deliveryRating > 0);

  const submit = async () => {
    if (!canSubmit || submitting) return;
    setSubmitting(true);
    Haptics.medium();

    const error = await ref.read(ordersViewModelProvider.notifier).submitRating(order.id, {
      restaurantRating: canRateRestaurant ? restaurantRating : null,
      deliveryPartnerRating: canRateDelivery ? deliveryRating : null,
      restaurantComment: !canRateRestaurant || restaurantComment.trim().length === 0 ? null : restaurantComment.trim(),
      deliveryPartnerComment: !canRateDelivery || deliveryComment.trim().length === 0 ? null : deliveryComment.trim(),
      itemRatings:
        itemRatings.size === 0
          ? null
          : [...itemRatings.entries()].map(([itemId, rating]) => {
              const comment = (itemComments[itemId] ?? '').trim();
              return {
                itemId,
                rating,
                ...(comment.length > 0 ? { comment } : {}),
              };
            }),
    });

    if (!mounted.current) return;
    setSubmitting(false);

    if (error != null) {
      AppSnackbar.error(error);
      return;
    }

    // Only ask for a store review off the back of a happy one.
    void ReviewService.requestReviewIfQualified(restaurantRating);
    pop(true);
    AppSnackbar.success('Thanks for your feedback!');
  };

  const isDark = theme.isDark;
  const partner = order.deliveryPartner;
  const maxHeight = screenHeight * 0.85;
  const titleColor = isDark ? Colors.white : palette.fg('#0F172A');
  const mutedColor = isDark ? palette.fg('#94A3B8') : palette.fg('#64748B');
  const enabled = canSubmit && !submitting;

  return (
    <View
      style={{
        maxHeight,
        backgroundColor: isDark ? palette.bg('#0F172A') : palette.bg(Colors.white),
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
        paddingLeft: 20,
        paddingTop: 12,
        paddingRight: 20,
        paddingBottom: 20 + insets.bottom,
      }}
    >
      <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={{ alignItems: 'center' }}>
          <View
            style={{
              width: 38,
              height: 4,
              marginBottom: 16,
              backgroundColor: isDark ? palette.bg('#334155') : palette.bg('#CBD5E1'),
              borderRadius: 2,
            }}
          />
        </View>
        <Text style={{ fontSize: 19, fontWeight: '900', color: titleColor }}>Rate your order</Text>
        <View style={{ height: 2 }} />
        <Text style={{ fontSize: 12.5, fontWeight: '500', color: mutedColor }}>
          Your feedback helps everyone do better
        </Text>
        <View style={{ height: 20 }} />

        {canRateRestaurant && (
          <RatingBlock
            isDark={isDark}
            title={order.restaurantName.length === 0 ? 'The restaurant' : order.restaurantName}
            subtitle="How was the food?"
            imageUrl={order.restaurantImage}
            fallbackIcon="storefront_rounded"
            rating={restaurantRating}
            onRate={setRestaurantRating}
            value={restaurantComment}
            onChangeText={setRestaurantComment}
            hint="Tell us about the food (optional)"
          />
        )}

        {canRateDelivery && (
          <>
            {canRateRestaurant && <View style={{ height: 18 }} />}
            <RatingBlock
              isDark={isDark}
              title={(partner?.name.length ?? 0) === 0 ? 'Your delivery partner' : partner!.name}
              subtitle="How was the delivery?"
              imageUrl={partner?.photoUrl ?? ''}
              fallbackIcon="two_wheeler_rounded"
              rating={deliveryRating}
              onRate={setDeliveryRating}
              value={deliveryComment}
              onChangeText={setDeliveryComment}
              hint="Tell us about the delivery (optional)"
            />
          </>
        )}

        {rateableItems.length > 0 && (
          <>
            <View style={{ height: 18 }} />
            <Text style={{ fontSize: 14, fontWeight: '900', color: titleColor }}>Rate items</Text>
            <View style={{ height: 2 }} />
            <Text style={{ fontSize: 11.5, fontWeight: '500', color: mutedColor }}>
              Optional — skip any dish you would rather not score
            </Text>
            <View style={{ height: 10 }} />
            {rateableItems.map((item) => (
              <View key={item.itemId} style={{ paddingBottom: 10 }}>
                <RatingBlock
                  isDark={isDark}
                  title={item.name}
                  subtitle={`Qty ${item.quantity}`}
                  imageUrl={item.imageUrl}
                  fallbackIcon="restaurant_menu_rounded"
                  rating={itemRatings.get(item.itemId) ?? 0}
                  onRate={(value) =>
                    setItemRatings((prev) => {
                      const next = new Map(prev);
                      next.set(item.itemId, value);
                      return next;
                    })
                  }
                  value={itemComments[item.itemId] ?? ''}
                  onChangeText={(t) => setItemComments((prev) => ({ ...prev, [item.itemId]: t }))}
                  hint="Comment on this dish (optional)"
                />
              </View>
            ))}
          </>
        )}

        <View style={{ height: 22 }} />
        <Pressable
          disabled={!enabled}
          onPress={() => void submit()}
          style={{
            width: '100%',
            height: 50,
            borderRadius: 14,
            backgroundColor: enabled ? AppColors.primary : '#CBD5E1',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {submitting ? (
            <ActivityIndicator size={20} color={Colors.white} />
          ) : (
            <Text
              style={{
                fontSize: 15,
                fontWeight: '900',
                color: enabled ? Colors.white : withAlpha(theme.colorScheme.onSurface, 0.38),
              }}
            >
              Submit Rating
            </Text>
          )}
        </Pressable>
      </ScrollView>
    </View>
  );
}

/** One rateable subject: who it is, its stars, and an optional comment. */
function RatingBlock({
  isDark,
  title,
  subtitle,
  imageUrl,
  fallbackIcon,
  rating,
  onRate,
  value,
  onChangeText,
  hint,
}: {
  isDark: boolean;
  title: string;
  subtitle: string;
  imageUrl: string;
  fallbackIcon: string;
  rating: number;
  onRate: (value: number) => void;
  value: string;
  onChangeText: (t: string) => void;
  hint: string;
}) {
  const palette = usePalette();
  const [focused, setFocused] = useState(false);

  return (
    <View
      style={{
        padding: 14,
        backgroundColor: isDark ? palette.bg('#1E293B') : palette.bg('#F8FAFC'),
        borderRadius: 16,
        borderWidth: 1,
        borderColor: isDark ? palette.line('#334155') : palette.line('#E2E8F0'),
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ width: 40, height: 40, borderRadius: 10, overflow: 'hidden' }}>
          {imageUrl.length > 0 ? (
            <SmartImage url={imageUrl} category={ImageCategory.restaurant} width={40} height={40} fit="cover" />
          ) : (
            <View
              style={{
                flex: 1,
                backgroundColor: AppColors.primaryAlpha(0.12),
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon name={fallbackIcon} size={20} color={AppColors.primary} />
            </View>
          )}
        </View>
        <View style={{ width: 10 }} />
        <View style={{ flex: 1 }}>
          <Text
            numberOfLines={1}
            style={{ fontSize: 14, fontWeight: '900', color: isDark ? Colors.white : palette.fg('#0F172A') }}
          >
            {title}
          </Text>
          <Text numberOfLines={1} style={{ fontSize: 11.5, fontWeight: '500', color: palette.fg('#64748B') }}>
            {subtitle}
          </Text>
        </View>
      </View>
      <View style={{ height: 12 }} />
      <View style={{ flexDirection: 'row', justifyContent: 'center' }}>
        {Array.from({ length: 5 }, (_, index) => {
          const v = index + 1;
          const filled = v <= rating;
          return (
            <Pressable
              key={index}
              onPress={() => {
                Haptics.light();
                onRate(v);
              }}
              style={{ paddingHorizontal: 5 }}
            >
              <Icon
                name={filled ? 'star_rounded' : 'star_outline_rounded'}
                size={34}
                color={filled ? palette.fg('#FFB800') : palette.fg('#CBD5E1')}
              />
            </Pressable>
          );
        })}
      </View>
      {rating > 0 && (
        <>
          <View style={{ height: 10 }} />
          <TextInput
            value={value}
            onChangeText={onChangeText}
            maxLength={500}
            multiline
            numberOfLines={2}
            placeholder={hint}
            placeholderTextColor={palette.fg('#94A3B8')}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            style={{
              fontSize: 13,
              color: isDark ? Colors.white : palette.fg('#0F172A'),
              backgroundColor: isDark ? palette.bg('#0F172A') : palette.bg(Colors.white),
              paddingHorizontal: 12,
              paddingVertical: 10,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: focused ? AppColors.primary : palette.line('#E2E8F0'),
              // minLines 1, maxLines 2
              maxHeight: 10 + 10 + 13 * 1.5 * 2,
              textAlignVertical: 'top',
            }}
          />
        </>
      )}
    </View>
  );
}
