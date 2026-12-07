import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Keyboard, Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text, TextInput } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { h, r, sp, w } from '../../../../ui/screen_util';
import { useProviderRef } from '../../../../core/state/riverpod';
import { useIsDarkMode } from '../../../../presentation/branding/app_theme';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { AppColors } from '../../../../core/theme/app_colors';
import { ReviewService } from '../../../../core/services/review_service';
import { pendingCustomerRatingControllerProvider } from '../../application/pending_customer_rating_controller';
import type { DeliveryOrder } from '../../data/models/delivery_order';
import { ordersRepositoryProvider } from '../../data/orders_repository';

export interface RateCustomerScreenProps {
  order: DeliveryOrder;
}

/**
 * Full-screen overlay stacked over the app (see main.tsx) whenever
 * pendingCustomerRatingControllerProvider is non-null — auto-shown right
 * after a delivery completes, regardless of which screen the app lands on
 * afterward.
 */
export function RateCustomerScreen({ order }: RateCustomerScreenProps) {
  const ref = useProviderRef();
  const insets = useSafeAreaInsets();
  const [rating, setRating] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [comment, setComment] = useState('');
  const mounted = useRef(true);

  // This panel is stacked over the whole app rather than shown as a route, so
  // nothing moves it out of the keyboard's way: typing a comment hid
  // everything but the title. Lift it by the keyboard's height (150ms easeOut),
  // and let it scroll if what is left is shorter than the card.
  const keyboardInset = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const animateTo = (toValue: number) =>
      Animated.timing(keyboardInset, {
        toValue,
        duration: 150,
        easing: Easing.out(Easing.ease),
        useNativeDriver: false,
      }).start();
    const showEvt = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvt = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const s1 = Keyboard.addListener(showEvt, (e) => animateTo(e.endCoordinates.height));
    const s2 = Keyboard.addListener(hideEvt, () => animateTo(0));
    return () => {
      mounted.current = false;
      s1.remove();
      s2.remove();
    };
  }, [keyboardInset]);

  const cancel = () => {
    if (submitting) return;
    ref.read(pendingCustomerRatingControllerProvider.notifier).dismiss();
  };

  const submit = async () => {
    if (rating === 0 || submitting) return;
    setSubmitting(true);
    setError(null);
    const trimmed = comment.trim();
    const result = await ref.read(ordersRepositoryProvider).rateCustomer(order.id, {
      rating,
      comment: trimmed.length === 0 ? null : trimmed,
    });
    if (!mounted.current) return;
    result.when({
      success: () => {
        if (rating >= 4) {
          void ReviewService.requestReview();
        }
        ref.read(pendingCustomerRatingControllerProvider.notifier).dismiss();
      },
      failure: (e) => {
        setError(e.message);
        setSubmitting(false);
      },
    });
  };

  const isDarkMode = useIsDarkMode();
  const textColor = isDarkMode ? AppColors.darkTextPrimary : AppColors.lightTextPrimary;
  const subTextColor = isDarkMode ? Colors.grey400 : Colors.grey600;
  const scaffoldBg = isDarkMode ? AppColors.darkBackground : AppColors.lightBackground;
  const canSubmit = !(rating === 0 || submitting);

  return (
    <View style={{ flex: 1, backgroundColor: withAlpha(Colors.black, 0.5) }}>
      <Pressable style={{ flex: 1 }} onPress={cancel}>
        <Animated.View style={{ flex: 1, paddingBottom: keyboardInset, justifyContent: 'flex-end' }}>
          {/* Absorbs taps so tapping the card does not dismiss the sheet. */}
          <Pressable onPress={() => {}} style={{ paddingBottom: insets.bottom, maxHeight: '100%' }}>
            <ScrollView bounces={false} keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }}>
              <View
                style={{
                  margin: w(12),
                  padding: r(20),
                  backgroundColor: scaffoldBg,
                  borderRadius: r(28),
                  alignItems: 'center',
                }}
              >
                <Text style={{ fontSize: sp(18), fontWeight: '900', color: textColor }}>Rate the Customer</Text>
                <View style={{ height: h(6) }} />
                <Text style={{ fontSize: sp(13), color: subTextColor, fontWeight: '600', textAlign: 'center' }}>
                  {order.customerName.length > 0 ? order.customerName : 'How was your delivery experience?'}
                </Text>
                <View style={{ height: h(18) }} />
                <View style={{ flexDirection: 'row', justifyContent: 'center' }}>
                  {Array.from({ length: 5 }, (_, i) => {
                    const starIndex = i + 1;
                    return (
                      <Pressable key={i} onPress={() => setRating(starIndex)} style={{ paddingHorizontal: w(4) }}>
                        <Icon
                          name={starIndex <= rating ? 'star_rounded' : 'star_outline_rounded'}
                          color={starIndex <= rating ? '#FFC107' : subTextColor}
                          size={sp(38)}
                        />
                      </Pressable>
                    );
                  })}
                </View>
                <View style={{ height: h(16) }} />
                <TextInput
                  value={comment}
                  onChangeText={setComment}
                  multiline
                  numberOfLines={2}
                  textAlignVertical="top"
                  placeholder="Add a comment (optional)"
                  placeholderTextColor={subTextColor}
                  style={{
                    alignSelf: 'stretch',
                    color: textColor,
                    fontSize: sp(13),
                    backgroundColor: isDarkMode ? Colors.white10 : withAlpha(Colors.black, 0.04),
                    borderRadius: r(16),
                    paddingHorizontal: w(14),
                    paddingVertical: h(12),
                    minHeight: sp(13) * 1.5 * 2 + h(24),
                  }}
                />
                {error != null && (
                  <>
                    <View style={{ height: h(8) }} />
                    <Text style={{ color: AppColors.error, fontSize: 12 }}>{error}</Text>
                  </>
                )}
                <View style={{ height: h(16) }} />
                <Pressable
                  onPress={canSubmit ? () => void submit() : undefined}
                  disabled={!canSubmit}
                  style={{
                    alignSelf: 'stretch',
                    minHeight: h(48),
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: canSubmit ? AppColors.primary : withAlpha(AppColors.primary, 0.45),
                    borderRadius: r(16),
                  }}
                >
                  {submitting ? (
                    <ActivityIndicator size="small" color={AppColors.onPrimary} style={{ width: w(20), height: w(20) }} />
                  ) : (
                    <Text
                      style={{
                        fontSize: 15,
                        fontWeight: '800',
                        color: canSubmit ? AppColors.onPrimary : withAlpha(AppColors.onPrimary, 0.55),
                      }}
                    >
                      Submit Rating
                    </Text>
                  )}
                </Pressable>
                <View style={{ height: h(8) }} />
                <Pressable
                  onPress={submitting ? undefined : cancel}
                  disabled={submitting}
                  style={{ paddingHorizontal: 12, paddingVertical: 8, opacity: submitting ? 0.38 : 1 }}
                >
                  <Text style={{ color: subTextColor, fontWeight: '700' }}>Cancel</Text>
                </Pressable>
              </View>
            </ScrollView>
          </Pressable>
        </Animated.View>
      </Pressable>
    </View>
  );
}
