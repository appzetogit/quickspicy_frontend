import React, { useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text, TextInput } from '../../../../ui/Text';
import { h, r, sp, w } from '../../../../ui/screen_util';
import { useOverlayClose } from '../../../../ui/overlay';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { Notifier, NotifierProvider, useProviderRef } from '../../../../core/state/riverpod';
import { AppColors, useAppPalette } from '../../../../core/theme/app_colors';
import type { AppError } from '../../../../core/error/result';
import { supportRepositoryProvider } from '../../../support/data/support_repository';
import type { DeliveryOrder } from '../../data/models/delivery_order';

/**
 * Ids of orders this rider has already asked the admin to reassign during
 * this app session, so the trip screen stops offering the option and the
 * same request is not sent twice. The server rejects a duplicate anyway
 * ("An active reassignment request already exists for this order").
 */
export class ReassignRequestedOrders extends Notifier<Set<string>> {
  build(): Set<string> {
    return new Set<string>();
  }

  add(orderId: string) {
    this.state = new Set([...this.state, orderId]);
  }
}

export const reassignRequestedOrdersProvider = NotifierProvider<ReassignRequestedOrders, Set<string>>(
  () => new ReassignRequestedOrders(),
);

const _otherReason = 'Other';
const _quickReasons = ['Vehicle breakdown', 'Accident / emergency', 'Restaurant too far', 'Health issue', _otherReason];

/** The server refuses shorter reasons. */
const _minReasonLength = 10;

export interface ReassignRequestSheetProps {
  order: DeliveryOrder;
}

/**
 * Asks the admin to give the rider's order to someone else. Pops `true`
 * once the request is accepted by the server; on failure the server's
 * message is shown here and the sheet stays open.
 */
export function ReassignRequestSheet({ order }: ReassignRequestSheetProps) {
  const ref = useProviderRef();
  const pop = useOverlayClose();
  const insets = useSafeAreaInsets();
  const mountedRef = useRef(true);
  React.useEffect(() => () => void (mountedRef.current = false), []);

  const [detail, setDetail] = useState('');
  const [selectedReason, setSelectedReason] = useState<string | null>(null);
  const [inputError, setInputError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [focused, setFocused] = useState(false);

  /**
   * The reason sent to the server: the chosen chip plus whatever the rider
   * typed, or null (with inputError set) when it is not good enough.
   */
  const composeReason = (): string | null => {
    const d = detail.trim();
    const chip = selectedReason;
    if (chip == null && d.length === 0) {
      setInputError('Pick a reason or tell us what happened');
      return null;
    }
    if (chip === _otherReason && d.length < _minReasonLength) {
      setInputError(`Please describe the problem (at least ${_minReasonLength} characters)`);
      return null;
    }
    const reason = chip == null ? d : d.length === 0 ? chip : `${chip}: ${d}`;
    if (reason.length < _minReasonLength) {
      setInputError(`Please add a little more detail (at least ${_minReasonLength} characters)`);
      return null;
    }
    setInputError(null);
    return reason;
  };

  const submit = async () => {
    if (submitting) return;
    const reason = composeReason();
    if (reason == null) {
      setServerError(null);
      return;
    }
    Keyboard.dismiss();
    setSubmitting(true);
    setServerError(null);
    const result = await ref.read(supportRepositoryProvider).createEmergencyRequest({ orderId: order.id, reason });
    if (!mountedRef.current) return;
    result.when({
      success: () => {
        ref.read(reassignRequestedOrdersProvider.notifier).add(order.id);
        pop(true);
      },
      failure: (error: AppError) => {
        setServerError(error.message);
        setSubmitting(false);
      },
    });
  };

  const c = useAppPalette();
  const isDarkMode = c.isDark;
  const textColor = c.textPrimary;
  const subTextColor = isDarkMode ? Colors.grey400 : Colors.grey600;
  const orderLabel = order.orderCode.length > 0 ? `Order #${order.orderCode}` : 'This order';
  const inputBorder = inputError != null ? AppColors.error : focused ? AppColors.primary : Colors.grey300;

  return (
    <View style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}>
      <View style={{ margin: w(12), backgroundColor: c.background, borderRadius: r(28), overflow: 'hidden' }}>
        <ScrollView contentContainerStyle={{ padding: r(20) }} keyboardShouldPersistTaps="handled">
          <Text style={{ fontSize: sp(18), fontWeight: '900', color: textColor }}>Ask admin to reassign</Text>
          <View style={{ height: h(6) }} />
          <Text style={{ fontSize: sp(13), color: subTextColor, lineHeight: sp(13) * 1.4 }}>
            {`${orderLabel} will stay with you until the admin approves. ` + "Tell us why you can't complete it."}
          </Text>
          <View style={{ height: h(18) }} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: w(8), rowGap: h(8) }}>
            {_quickReasons.map((reason) => {
              const selected = selectedReason === reason;
              return (
                <Pressable
                  key={reason}
                  disabled={submitting}
                  onPress={() => {
                    setSelectedReason(selected ? null : reason);
                    setInputError(null);
                  }}
                  style={{
                    paddingHorizontal: 12,
                    paddingVertical: 6,
                    borderRadius: r(20),
                    borderWidth: 1,
                    borderColor: selected ? AppColors.primaryDark : Colors.grey300,
                    backgroundColor: selected ? AppColors.primaryLight : 'transparent',
                    opacity: submitting ? 0.38 : 1,
                  }}
                >
                  <Text
                    style={{
                      fontSize: sp(12),
                      fontWeight: '600',
                      color: selected ? AppColors.primaryDark : textColor,
                    }}
                  >
                    {reason}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <View style={{ height: h(16) }} />
          <TextInput
            value={detail}
            editable={!submitting}
            multiline
            numberOfLines={3}
            maxLength={300}
            autoCapitalize="sentences"
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onChangeText={(v) => {
              setDetail(v);
              if (inputError != null) setInputError(null);
            }}
            placeholder={selectedReason === _otherReason ? 'Describe the problem' : 'Add details (optional)'}
            placeholderTextColor={Colors.grey400}
            style={{
              minHeight: 3 * 22 + 28,
              textAlignVertical: 'top',
              paddingHorizontal: 16,
              paddingVertical: 14,
              fontSize: 14,
              color: textColor,
              backgroundColor: c.surfaceVariant,
              borderRadius: r(12),
              borderWidth: focused && inputError == null ? 2 : 1,
              borderColor: inputBorder,
            }}
          />
          <View style={{ flexDirection: 'row', paddingHorizontal: 12, paddingTop: 4 }}>
            <Text numberOfLines={2} style={{ flex: 1, fontSize: 12, color: AppColors.error }}>
              {inputError ?? ''}
            </Text>
            <Text style={{ fontSize: 12, color: c.textSecondary }}>{`${detail.length}/300`}</Text>
          </View>
          {serverError != null && (
            <>
              <View style={{ height: h(8) }} />
              <View
                style={{ width: '100%', padding: r(12), backgroundColor: AppColors.errorBg, borderRadius: r(12) }}
              >
                <Text style={{ fontSize: sp(12), fontWeight: '600', color: AppColors.errorText }}>
                  {serverError}
                </Text>
              </View>
            </>
          )}
          <View style={{ height: h(16) }} />
          <Pressable
            disabled={submitting}
            onPress={() => void submit()}
            style={{
              width: '100%',
              height: h(52),
              borderRadius: r(16),
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: submitting ? withAlpha(AppColors.primaryDark, 0.6) : AppColors.primaryDark,
            }}
          >
            {submitting ? (
              <ActivityIndicator size={r(22)} color={AppColors.onPrimary} />
            ) : (
              <Text style={{ fontSize: sp(15), fontWeight: '800', color: AppColors.onPrimary }}>Send request</Text>
            )}
          </Pressable>
          <View style={{ height: h(4) }} />
          <View style={{ alignItems: 'center' }}>
            <Pressable
              disabled={submitting}
              onPress={() => pop(false)}
              style={{ paddingHorizontal: 12, paddingVertical: 10, opacity: submitting ? 0.38 : 1 }}
            >
              <Text style={{ fontSize: sp(13), fontWeight: '600', color: subTextColor }}>Cancel</Text>
            </Pressable>
          </View>
        </ScrollView>
      </View>
    </View>
  );
}
