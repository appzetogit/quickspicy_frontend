import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text, TextInput } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { h, r, sp, w } from '../../../../ui/screen_util';
import { router } from '../../../../ui/router';
import { showSnackBar } from '../../../../ui/overlay';
import { useProviderRef } from '../../../../core/state/riverpod';
import { useIsDarkMode } from '../../../../presentation/branding/app_theme';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { AppColors } from '../../../../core/theme/app_colors';
import { supportRepositoryProvider } from '../../data/support_repository';

/** `AppColors.of(context)` — brightness-resolved palette from the theme constants. */
function usePaletteColors() {
  const d = useIsDarkMode();
  return {
    background: d ? AppColors.darkBackground : AppColors.lightBackground,
    textPrimary: d ? AppColors.darkTextPrimary : AppColors.lightTextPrimary,
    textSecondary: d ? AppColors.darkTextSecondary : AppColors.lightTextSecondary,
    // grey50 behind dark mode's white text made what was typed invisible.
    fieldBackground: d ? AppColors.darkSurface : Colors.grey50,
  };
}

const validateSubject = (value: string): string | null => {
  if (value.trim().length === 0) return 'Please enter a subject';
  return null;
};

const validateDescription = (value: string): string | null => {
  if (value.trim().length === 0) return 'Please enter a description';
  if (value.trim().length < 10) return 'Description is too short';
  return null;
};

export function SupportTicketScreen() {
  const ref = useProviderRef();
  const c = usePaletteColors();
  const insets = useSafeAreaInsets();
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  // Form errors appear on submit (AutovalidateMode.disabled) and stay until the next validate().
  const [errors, setErrors] = useState<{ subject: string | null; description: string | null }>({
    subject: null,
    description: null,
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  const submitTicket = async () => {
    const next = { subject: validateSubject(subject), description: validateDescription(description) };
    setErrors(next);
    if (next.subject != null || next.description != null) return;

    setIsSubmitting(true);

    const result = await ref.read(supportRepositoryProvider).createSupportTicket({
      subject: subject.trim(),
      description: description.trim(),
    });

    if (mounted.current) setIsSubmitting(false);

    result.when({
      success: () => {
        if (!mounted.current) return;
        showSnackBar({ message: 'Support ticket submitted successfully!', backgroundColor: AppColors.success });
        router.pop();
      },
      failure: (error) => {
        if (!mounted.current) return;
        showSnackBar({ message: error.message, backgroundColor: AppColors.error });
      },
    });
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      {/* AppBar(centerTitle: true, title: 'Open Ticket') */}
      <View style={{ paddingTop: insets.top, backgroundColor: c.background }}>
        <View style={{ height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }}>
          {router.canPop() && (
            <Pressable onPress={() => router.pop()} hitSlop={8} style={{ position: 'absolute', left: 4, padding: 12 }}>
              <Icon name="arrow_back" color={c.textPrimary} size={24} />
            </Pressable>
          )}
          <Text style={{ color: c.textPrimary, fontSize: 18, fontWeight: '800' }}>Open Ticket</Text>
        </View>
      </View>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: w(24), paddingBottom: w(24) + insets.bottom }}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={{ fontSize: sp(20), fontWeight: '800', color: c.textPrimary }}>What seems to be the problem?</Text>
        <View style={{ height: h(8) }} />
        <Text style={{ fontSize: sp(14), color: c.textSecondary, lineHeight: sp(14) * 1.5 }}>
          Please provide as much detail as possible so we can help you better.
        </Text>
        <View style={{ height: h(32) }} />
        <Text style={{ fontSize: sp(14), fontWeight: '600', color: c.textPrimary }}>Subject</Text>
        <View style={{ height: h(8) }} />
        <FormField
          value={subject}
          onChangeText={setSubject}
          hintText="e.g. Issue with recent delivery"
          error={errors.subject}
          textColor={c.textPrimary}
          backgroundColor={c.fieldBackground}
        />
        <View style={{ height: h(24) }} />
        <Text style={{ fontSize: sp(14), fontWeight: '600', color: c.textPrimary }}>Description</Text>
        <View style={{ height: h(8) }} />
        <FormField
          value={description}
          onChangeText={setDescription}
          hintText="Describe the issue you are facing..."
          error={errors.description}
          textColor={c.textPrimary}
          backgroundColor={c.fieldBackground}
          maxLines={6}
        />
        <View style={{ height: h(40) }} />
        <Pressable
          onPress={isSubmitting ? undefined : () => void submitTicket()}
          disabled={isSubmitting}
          style={{
            width: '100%',
            height: h(54),
            backgroundColor: isSubmitting ? withAlpha(AppColors.primary, 0.45) : AppColors.primary,
            borderRadius: r(27),
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {isSubmitting ? (
            <ActivityIndicator color={AppColors.onPrimary} style={{ width: r(24), height: r(24) }} />
          ) : (
            <Text style={{ fontSize: sp(16), fontWeight: 'bold', color: AppColors.onPrimary }}>Submit Ticket</Text>
          )}
        </Pressable>
      </ScrollView>
    </View>
  );
}

function FormField({
  value,
  onChangeText,
  hintText,
  error,
  textColor,
  backgroundColor,
  maxLines = 1,
}: {
  value: string;
  onChangeText: (v: string) => void;
  hintText: string;
  error: string | null;
  textColor: string;
  backgroundColor: string;
  maxLines?: number;
}) {
  const [focused, setFocused] = useState(false);
  const borderColor = error != null ? AppColors.error : focused ? AppColors.primary : Colors.grey300;
  const multiline = maxLines > 1;
  return (
    <View>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={hintText}
        placeholderTextColor={Colors.grey400}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        multiline={multiline}
        numberOfLines={maxLines}
        textAlignVertical={multiline ? 'top' : 'center'}
        style={{
          color: textColor,
          fontSize: 16,
          backgroundColor,
          borderRadius: r(12),
          borderWidth: focused || error != null ? 2 : 1,
          borderColor,
          paddingHorizontal: 12,
          paddingVertical: 16,
          minHeight: multiline ? maxLines * 24 + 32 : undefined,
        }}
      />
      {error != null && (
        <Text style={{ color: AppColors.error, fontSize: 12, marginTop: 8, marginLeft: 12 }}>{error}</Text>
      )}
    </View>
  );
}
