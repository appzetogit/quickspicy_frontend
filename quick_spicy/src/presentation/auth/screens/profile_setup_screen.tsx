import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  View,
  type KeyboardTypeOptions,
  type ReturnKeyTypeOptions,
  type TextInput as RNTextInput,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ExpoClipboard from 'expo-clipboard';
import { Text, TextInput } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';
import { router } from '../../../ui/router';
import { useProviderRef } from '../../../core/state/riverpod';
import { Failure } from '../../../core/error/failures';
import { Haptics } from '../../../core/utils/haptics';
import { accountRemoteDataSourceProvider } from '../../../di/account_providers';
import { AppColors, Colors, usePalette, withAlpha } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import { AppSnackbar } from '../../common_widgets/app_snackbar';
import { authViewModelProvider } from '../viewmodels/auth_viewmodel';

/// Final onboarding step, shown only for accounts the backend flagged as new.
///
/// The backend requires exactly one thing to make an account usable: a name
/// (`PATCH /food/user/profile`, 2–200 chars). Email is accepted but optional.
export interface ProfileSetupScreenProps {
  redirectTo: string;
}

const _codePattern = /^[a-fA-F0-9]{24}$/;

export function ProfileSetupScreen({ redirectTo }: ProfileSetupScreenProps) {
  const ref = useProviderRef();
  const insets = useSafeAreaInsets();
  const theme = useAppTheme();
  const palette = usePalette();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [referral, setReferral] = useState('');
  const referralRef = useRef('');
  referralRef.current = referral;
  const nameFocus = useRef<RNTextInput>(null);
  const emailFocus = useRef<RNTextInput>(null);
  const referralFocus = useRef<RNTextInput>(null);

  const [isSaving, setIsSaving] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [referralError, setReferralError] = useState<string | null>(null);
  const mountedRef = useRef(true);

  const orange = AppColors.primary;

  useEffect(() => {
    mountedRef.current = true;
    const raf = requestAnimationFrame(() => nameFocus.current?.focus());
    void prefillReferral();
    return () => {
      mountedRef.current = false;
      cancelAnimationFrame(raf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /// The invite page copies the friend's code before sending them to the
  /// store, so a code on the clipboard is almost certainly theirs.
  const prefillReferral = async () => {
    let text = '';
    try {
      text = ((await ExpoClipboard.getStringAsync()) ?? '').trim();
    } catch {
      text = '';
    }
    if (!mountedRef.current || !_codePattern.test(text) || referralRef.current.length > 0) return;
    setReferral(text.toLowerCase());
  };

  const validate = (): boolean => {
    const n = name.trim();
    const e = email.trim();
    const code = referral.trim();

    const rErr = code.length > 0 && !_codePattern.test(code) ? 'Please check the referral code' : null;
    const nErr = n.length < 2 ? 'Please enter your name' : null;
    const eErr = e.length > 0 && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) ? 'Please enter a valid email' : null;
    setReferralError(rErr);
    setNameError(nErr);
    setEmailError(eErr);

    return nErr == null && eErr == null && rErr == null;
  };

  const save = async () => {
    Haptics.light();
    if (!validate()) {
      Haptics.error();
      return;
    }

    setIsSaving(true);
    const notifier = ref.read(authViewModelProvider.notifier);
    const e = email.trim();

    const ok = await notifier.updateProfile({
      name: name.trim(),
      email: e.length === 0 ? null : e,
    });

    if (!mountedRef.current) return;

    if (!ok) {
      setIsSaving(false);
      Haptics.error();
      AppSnackbar.error(notifier.lastError ?? 'Could not save your details.');
      return;
    }

    const code = referral.trim().toLowerCase();
    if (code.length > 0) {
      try {
        await ref.read(accountRemoteDataSourceProvider).applyReferralCode(code);
        if (mountedRef.current) AppSnackbar.success('Referral code applied');
      } catch (err) {
        if (!(err instanceof Failure)) throw err;
        if (!mountedRef.current) return;
        // Stays here so the code can be fixed, or cleared to skip it.
        setIsSaving(false);
        setReferralError(err.message);
        Haptics.error();
        return;
      }
    }

    if (!mountedRef.current) return;
    setIsSaving(false);

    Haptics.success();
    router.go(redirectTo);
  };

  const isDark = theme.isDark;
  const textColor = isDark ? Colors.white : '#1E1E1E';
  const secondary = isDark ? AppColors.textSecondaryDark : '#757575';
  const bg = isDark ? AppColors.backgroundDark : '#FAF9F6';

  const field = (o: {
    value: string;
    onChange: (v: string) => void;
    focusRef: React.RefObject<RNTextInput>;
    label: string;
    hint: string;
    icon: string;
    error: string | null;
    keyboardType?: KeyboardTypeOptions;
    returnKeyType?: ReturnKeyTypeOptions;
    onSubmitted?: () => void;
    autoCapitalize?: 'none' | 'sentences' | 'words';
  }) => (
    <View style={{ alignItems: 'stretch' }}>
      <Text style={{ fontSize: 13, fontWeight: '600', color: textColor }}>{o.label}</Text>
      <View style={{ height: 8 }} />
      <View
        style={{
          backgroundColor: isDark ? AppColors.cardDark : palette.bg(Colors.white),
          borderRadius: 14,
          borderWidth: 1,
          borderColor: o.error != null ? palette.line('#E53935') : isDark ? AppColors.borderDark : '#E5E7EB',
          flexDirection: 'row',
          alignItems: 'center',
        }}
      >
        <View style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={o.icon} color={orange} size={20} />
        </View>
        <TextInput
          ref={o.focusRef}
          value={o.value}
          onChangeText={o.onChange}
          keyboardType={o.keyboardType}
          returnKeyType={o.returnKeyType}
          onSubmitEditing={o.onSubmitted}
          blurOnSubmit={o.returnKeyType === 'done'}
          autoCapitalize={o.autoCapitalize}
          // A new account starts blank: Android autofill otherwise drops the
          // phone owner's saved name / email into the form (QA #4).
          autoComplete="off"
          importantForAutofill="no"
          placeholder={o.hint}
          placeholderTextColor={secondary}
          style={[
            { flex: 1, paddingRight: 12, paddingVertical: 16, paddingLeft: 0 },
            o.value.length === 0
              ? { fontSize: 14, fontWeight: '400', color: textColor }
              : { fontSize: 15, fontWeight: '600', color: textColor },
          ]}
        />
      </View>
      {o.error != null && (
        <View style={{ paddingTop: 6, paddingLeft: 4 }}>
          <Text style={{ fontSize: 12, color: palette.fg('#E53935') }}>{o.error}</Text>
        </View>
      )}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: bg }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          style={{ flex: 1, marginTop: insets.top, marginBottom: insets.bottom }}
          contentContainerStyle={{ paddingTop: 32, paddingHorizontal: 24, paddingBottom: 24 }}
        >
          {/* Step 3 of 3 — phone, OTP, then this. */}
          <View style={{ flexDirection: 'row' }}>
            {Array.from({ length: 3 }, (_, i) => (
              <View
                key={i}
                style={{ flex: 1, height: 4, marginRight: i === 2 ? 0 : 6, backgroundColor: orange, borderRadius: 2 }}
              />
            ))}
          </View>
          <View style={{ height: 28 }} />

          <View
            style={{
              width: 64,
              height: 64,
              borderRadius: 32,
              backgroundColor: withAlpha(orange, 0.12),
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="person_rounded" color={orange} size={32} />
          </View>
          <View style={{ height: 20 }} />

          <Text style={{ fontSize: 26, fontWeight: '700', color: textColor }}>Almost there!</Text>
          <View style={{ height: 6 }} />
          <Text style={{ fontSize: 14, color: secondary, lineHeight: 14 * 1.35 }}>
            Tell us what to call you so we can personalise your orders.
          </Text>
          <View style={{ height: 28 }} />

          {field({
            value: name,
            onChange: (v) => setName(v.slice(0, 200)),
            focusRef: nameFocus,
            label: 'Full Name',
            hint: 'Enter your full name',
            icon: 'person_outline_rounded',
            error: nameError,
            returnKeyType: 'next',
            onSubmitted: () => emailFocus.current?.focus(),
            autoCapitalize: 'sentences',
          })}
          <View style={{ height: 16 }} />

          {field({
            value: email,
            onChange: (v) => setEmail(v.slice(0, 200)),
            focusRef: emailFocus,
            label: 'Email',
            hint: 'Optional — for order receipts',
            icon: 'mail_outline_rounded',
            error: emailError,
            keyboardType: 'email-address',
            returnKeyType: 'next',
            onSubmitted: () => referralFocus.current?.focus(),
            autoCapitalize: 'none',
          })}
          <View style={{ height: 16 }} />

          {field({
            value: referral,
            onChange: (v) => setReferral(v.replace(/[^a-fA-F0-9]/g, '').slice(0, 24)),
            focusRef: referralFocus,
            label: 'Referral Code',
            hint: 'Optional — got one from a friend?',
            icon: 'card_giftcard_rounded',
            error: referralError,
            returnKeyType: 'done',
            onSubmitted: () => void save(),
            autoCapitalize: 'none',
          })}
          <View style={{ height: 32 }} />

          <Pressable
            onPress={isSaving ? undefined : () => void save()}
            disabled={isSaving}
            style={({ pressed }) => ({
              alignSelf: 'stretch',
              height: 54,
              borderRadius: 16,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: isSaving ? withAlpha(orange, 0.5) : orange,
              opacity: pressed && !isSaving ? 0.9 : 1,
            })}
          >
            {isSaving ? (
              <View style={{ width: 22, height: 22, alignItems: 'center', justifyContent: 'center' }}>
                <ActivityIndicator color={Colors.white} size="small" />
              </View>
            ) : (
              <Text style={{ color: Colors.white, fontSize: 16, fontWeight: '700', letterSpacing: 0.3 }}>Continue</Text>
            )}
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
