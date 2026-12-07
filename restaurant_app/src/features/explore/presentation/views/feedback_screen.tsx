import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppColors } from '../../../../config/theme/app_colors';
import { ApiException } from '../../../../core/network/api_exception';
import { ReviewService } from '../../../../core/services/review_service';
import { useProviderRef } from '../../../../core/state/riverpod';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { useAppTheme, type AppThemeData } from '../../../../presentation/branding/app_theme';
import { Icon } from '../../../../ui/Icon';
import { showSnackBar } from '../../../../ui/overlay';
import { router } from '../../../../ui/router';
import { Text, TextInput } from '../../../../ui/Text';
import { feedbackRepositoryProvider } from '../../../feedback/data/feedback_repository';

export function FeedbackScreen() {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const ref = useProviderRef();
  const [selectedRating, setSelectedRating] = useState<number | null>(null);
  const [comment, setComment] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const mountedRef = useRef(true);
  useEffect(
    () => () => {
      mountedRef.current = false;
    },
    [],
  );

  const submit = async () => {
    if (selectedRating == null) return;
    setIsSubmitting(true);
    try {
      const backendRating = Math.min(5, Math.max(1, Math.ceil(selectedRating / 2)));
      await ref.read(feedbackRepositoryProvider).submit({ rating: backendRating, comment: comment.trim() });
      if (mountedRef.current) {
        showSnackBar({ message: 'Thanks for your feedback!' });
        router.pop();
        void ReviewService.requestReviewIfEligible(backendRating);
      }
    } catch (e) {
      if (mountedRef.current) {
        const message = e instanceof ApiException ? e.message : 'Failed to submit feedback. Please try again.';
        showSnackBar({ message, backgroundColor: AppColors.error });
      }
    } finally {
      if (mountedRef.current) setIsSubmitting(false);
    }
  };

  const enabled = selectedRating != null && !isSubmitting;

  return (
    <View style={{ flex: 1, backgroundColor: theme.scaffoldBackgroundColor, paddingTop: insets.top }}>
      <View style={{ height: 56, flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center' }}>
        <Pressable
          onPress={() => {
            if (router.canPop()) router.pop();
          }}
          style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center', marginRight: 4 }}
        >
          <Icon name="close" color={theme.colorScheme.onSurface} />
        </Pressable>
      </View>
      <ScrollView
        contentContainerStyle={{ padding: 24, paddingBottom: 24 + insets.bottom, alignItems: 'center' }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ height: 16 }} />
        <Text style={{ fontWeight: '700', fontSize: 24, color: theme.colorScheme.onSurface }}>Share your feedback</Text>
        <View style={{ height: 16 }} />
        <Text
          style={{
            textAlign: 'center',
            fontSize: 14,
            color: theme.isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight,
          }}
        >
          0 to 10 rating scale where 0 is 'not at all likely' and 10 is 'extremely likely'
        </Text>
        <View style={{ height: 48 }} />
        <RatingScale theme={theme} selected={selectedRating} onSelect={setSelectedRating} />
        <View style={{ height: 32 }} />
        <View
          style={{
            alignSelf: 'stretch',
            backgroundColor: theme.cardColor,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: withAlpha(theme.dividerColor, 0.3),
          }}
        >
          <TextInput
            value={comment}
            onChangeText={setComment}
            multiline
            numberOfLines={3}
            placeholder="Anything you'd like to add? (optional)"
            placeholderTextColor={theme.hintColor}
            textAlignVertical="top"
            style={{ minHeight: 3 * 24 + 28, paddingHorizontal: 16, paddingVertical: 14, backgroundColor: 'transparent' }}
          />
        </View>
        <View style={{ height: 32 }} />
        <Graphic />
        <View style={{ height: 32 }} />
        <Pressable
          onPress={enabled ? () => void submit() : undefined}
          disabled={!enabled}
          style={{
            alignSelf: 'stretch',
            height: 52,
            borderRadius: 12,
            backgroundColor: enabled ? AppColors.primary : withAlpha(AppColors.primary, 0.5),
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {isSubmitting ? (
            <ActivityIndicator size="small" color={Colors.white} />
          ) : (
            <Text style={{ fontWeight: '700', fontSize: 16, color: Colors.white }}>Continue</Text>
          )}
        </Pressable>
      </ScrollView>
    </View>
  );
}

function RatingScale({
  theme,
  selected,
  onSelect,
}: {
  theme: AppThemeData;
  selected: number | null;
  onSelect: (i: number) => void;
}) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 8, rowGap: 16 }}>
      {Array.from({ length: 11 }, (_, index) => {
        const isSelected = selected === index;
        return (
          <Pressable
            key={index}
            onPress={() => onSelect(index)}
            style={{
              width: 44,
              height: 44,
              borderRadius: 22,
              backgroundColor: isSelected ? AppColors.primary : theme.cardColor,
              borderWidth: 1,
              borderColor: isSelected ? AppColors.primary : withAlpha(theme.dividerColor, 0.5),
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text
              style={{
                fontWeight: '700',
                fontSize: 16,
                color: isSelected ? Colors.white : theme.colorScheme.onSurface,
              }}
            >
              {`${index}`}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function Graphic() {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'flex-end' }}>
      <Bar color={Colors.red} height={40} />
      <Bar color={Colors.redAccent} height={60} />
      <Bar color={Colors.orange} height={80} />
      <Bar color={Colors.amber} height={100} />
      <Bar color={Colors.yellow} height={120} />
      <Bar color="#8BC34A" height={140} />
      <Bar color={Colors.green} height={160} />
    </View>
  );
}

function Bar({ color, height }: { color: string; height: number }) {
  return (
    <View
      style={{
        width: 16,
        height,
        marginHorizontal: 4,
        backgroundColor: color,
        borderTopLeftRadius: 8,
        borderTopRightRadius: 8,
      }}
    />
  );
}
