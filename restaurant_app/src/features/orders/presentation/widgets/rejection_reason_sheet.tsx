import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import Animated, { interpolateColor, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppColors } from '../../../../config/theme/app_colors';
import { FutureProvider, useWatch } from '../../../../core/state/riverpod';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { useAppTheme, type AppThemeData } from '../../../../presentation/branding/app_theme';
import { Icon } from '../../../../ui/Icon';
import { showModalBottomSheet, useOverlayClose } from '../../../../ui/overlay';
import { Text, TextInput } from '../../../../ui/Text';
import { orderRepositoryProvider } from '../../data/order_repository';

/**
 * Reasons offered when rejecting an order.
 *
 * Fetched rather than built in, so the list can change without a release.
 * Deliberately NOT `autoDispose`: a seller who cancels and reopens the sheet
 * should not wait on a second round trip.
 */
export const rejectionReasonsProvider = FutureProvider<readonly string[]>((ref) => {
  return ref.watch(orderRepositoryProvider).fetchRejectionReasons();
});

/**
 * Sentinel for the free-text option. A real reason can never collide with it
 * because the backend trims and drops blanks.
 */
const _otherReason = '__other__';
const _minCustomReason = 3;

/**
 * Asks why, before anything is rejected.
 *
 * Resolves with the chosen reason, or undefined if the seller backed out — so
 * the caller can treat "no reason" and "cancelled" as the same thing and do
 * nothing. The rejection itself is the caller's to perform; this sheet only
 * decides the reason, which is what keeps a mis-tap on Reject from ending an
 * order.
 */
export function RejectionReasonSheet() {
  const reasonsAsync = useWatch(rejectionReasonsProvider);
  const theme = useAppTheme();
  const close = useOverlayClose();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [selected, setSelected] = useState<string | null>(null);
  const [custom, setCustom] = useState('');

  /** What would be sent, or null while the choice is not yet valid. */
  const resolvedReason = (() => {
    if (selected == null) return null;
    if (selected !== _otherReason) return selected;
    // The customer's push quotes this reason; a one-letter one read as
    // "cancelled … C". The server drops reasons under 3 characters anyway.
    const typed = custom.trim();
    return typed.length < _minCustomReason ? null : typed;
  })();

  const surface = theme.isDark ? AppColors.surfaceDark : AppColors.white;

  const reasonList = (reasons: readonly string[]) => (
    <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingVertical: 8 }} keyboardShouldPersistTaps="handled">
      {reasons.map((reason) => (
        <Tile key={reason} label={reason} selected={selected === reason} onTap={() => setSelected(reason)} theme={theme} />
      ))}
      <Tile
        label="Other reason"
        selected={selected === _otherReason}
        onTap={() => setSelected(_otherReason)}
        theme={theme}
      />
      {selected === _otherReason ? (
        <View style={{ paddingTop: 4, paddingBottom: 4 }}>
          <TextInput
            value={custom}
            // Re-renders so Confirm enables the moment there is something to
            // send, and disables again if they clear it.
            onChangeText={setCustom}
            autoFocus
            maxLength={200}
            multiline
            numberOfLines={2}
            autoCapitalize="sentences"
            placeholder="Tell the customer what happened"
            placeholderTextColor={theme.input.hintColor}
            style={{
              minHeight: 2 * 22 + 32,
              maxHeight: 4 * 22 + 32,
              borderWidth: 1,
              borderColor: theme.colorScheme.outline,
              borderRadius: 12,
              paddingHorizontal: 12,
              paddingVertical: 16,
              textAlignVertical: 'top',
              fontSize: 16,
              color: theme.colorScheme.onSurface,
            }}
          />
          {custom.trim().length > 0 && custom.trim().length < _minCustomReason ? (
            <Text style={{ marginTop: 4, fontSize: 12, color: AppColors.error }}>
              Please write a short reason for the customer.
            </Text>
          ) : null}
        </View>
      ) : null}
    </ScrollView>
  );

  return (
    // RN: the overlay's KeyboardAvoidingView lifts the sheet clear of the keyboard.
    <View
      style={{
        // Never taller than most of the screen, however many reasons the
        // backend returns — the list scrolls inside instead.
        maxHeight: height * 0.85,
        backgroundColor: surface,
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
      }}
    >
      <View style={{ height: 10 }} />
      <View style={{ alignSelf: 'center', width: 40, height: 4, backgroundColor: AppColors.border, borderRadius: 2 }} />
      <View style={{ paddingLeft: 20, paddingTop: 16, paddingRight: 20, paddingBottom: 4 }}>
        <Text style={{ ...theme.textTheme.titleMedium, fontWeight: 'bold' }}>Why are you rejecting this order?</Text>
        <View style={{ height: 4 }} />
        <Text style={{ ...theme.textTheme.bodySmall, color: theme.hintColor }}>
          The customer is told what went wrong, so pick the closest reason.
        </Text>
      </View>
      <View style={{ flexShrink: 1 }}>
        {reasonsAsync.when({
          loading: () => (
            <View style={{ padding: 32, alignItems: 'center' }}>
              <ActivityIndicator color={AppColors.primary} />
            </View>
          ),
          // A failed fetch must not trap the seller with an order they
          // cannot refuse — they can still type a reason.
          error: () => reasonList([]),
          data: (reasons) => reasonList(reasons),
        })}
      </View>
      <View
        style={{
          paddingLeft: 20,
          paddingTop: 12,
          paddingRight: 20,
          paddingBottom: 12 + insets.bottom,
          borderTopWidth: 1,
          borderTopColor: AppColors.border,
          flexDirection: 'row',
        }}
      >
        <Pressable
          onPress={() => close()}
          style={({ pressed }) => ({
            flex: 1,
            minHeight: 56,
            paddingVertical: 14,
            borderRadius: 12,
            borderWidth: 2,
            borderColor: AppColors.primary,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: pressed ? withAlpha(AppColors.primary, 0.1) : 'transparent',
          })}
        >
          <Text style={{ fontSize: 16, fontWeight: '600', letterSpacing: 0.5, color: AppColors.primary }}>Cancel</Text>
        </Pressable>
        <View style={{ width: 12 }} />
        <Pressable
          // Disabled until there is a reason to send — this is the whole
          // point of the sheet, so it is enforced here and not by a toast
          // after the fact.
          disabled={resolvedReason == null}
          onPress={() => close(resolvedReason)}
          style={({ pressed }) => ({
            flex: 1,
            minHeight: 56,
            paddingVertical: 14,
            borderRadius: 12,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor:
              resolvedReason == null
                ? withAlpha(theme.colorScheme.onSurface, 0.12)
                : pressed
                  ? withAlpha(AppColors.error, 0.85)
                  : AppColors.error,
          })}
        >
          <Text
            style={{
              fontSize: 16,
              fontWeight: 'bold',
              letterSpacing: 0.5,
              color: resolvedReason == null ? withAlpha(theme.colorScheme.onSurface, 0.38) : AppColors.white,
            }}
          >
            Confirm Rejection
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

/** `RejectionReasonSheet.show(context)`. */
RejectionReasonSheet.show = function show(): Promise<string | undefined> {
  return showModalBottomSheet<string>({
    isScrollControlled: true,
    backgroundColor: Colors.transparent,
    builder: () => <RejectionReasonSheet />,
  });
};

function Tile({
  label,
  selected,
  onTap,
  theme,
}: {
  label: string;
  selected: boolean;
  onTap: () => void;
  theme: AppThemeData;
}) {
  // AnimatedContainer(duration: 120ms) between the two looks.
  const t = useSharedValue(selected ? 1 : 0);
  useEffect(() => {
    t.value = withTiming(selected ? 1 : 0, { duration: 120 });
  }, [selected, t]);
  const animated = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(t.value, [0, 1], ['rgba(255,255,255,0)', AppColors.primarySurfaceSubtle]),
    borderColor: interpolateColor(t.value, [0, 1], [AppColors.border, AppColors.primary]),
    borderWidth: 1 + 0.6 * t.value,
  }));
  return (
    <View style={{ paddingVertical: 5 }}>
      <Pressable onPress={onTap} style={{ borderRadius: 12 }}>
        <Animated.View
          style={[
            { paddingHorizontal: 16, paddingVertical: 16, borderRadius: 12, flexDirection: 'row', alignItems: 'center' },
            animated,
          ]}
        >
          {/* Free to wrap: a reason set from the admin side can be long, and a
              clipped reason is one the seller cannot read. */}
          <Text style={{ flex: 1, ...theme.textTheme.bodyLarge, fontWeight: selected ? '600' : 'normal' }}>{label}</Text>
          {selected ? (
            <>
              <View style={{ width: 12 }} />
              <Icon name="check_circle" size={22} color={AppColors.primary} />
            </>
          ) : null}
        </Animated.View>
      </Pressable>
    </View>
  );
}
