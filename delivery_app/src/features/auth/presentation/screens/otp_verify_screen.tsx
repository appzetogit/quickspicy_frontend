import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  TextInput as RNTextInput,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text, TextInput } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { h, r, sp, w } from '../../../../ui/screen_util';
import { router } from '../../../../ui/router';
import { useProviderRef } from '../../../../core/state/riverpod';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { useAppTheme } from '../../../../presentation/branding/app_theme';
import { AppColors } from '../../../../core/theme/app_colors';
import { authControllerProvider } from '../../application/auth_controller';
import { AuthFailure } from '../../application/auth_state';
import { AuthPrimaryButton, authInputDecoration } from '../widgets/auth_widgets';

const OTP_LENGTH = 4;

/**
 * True when the backend is saying the stored OTP is no longer usable, as
 * opposed to simply mistyped.
 *
 * `verifyOtp` deletes the record the moment a code checks out
 * (otp.service.js), so a partner who verified once and then came back to
 * this screen — after a failed registration, or a process restart — gets
 * "OTP not found" for the very code that just worked. Retyping it can
 * never succeed; only a new code can.
 */
function isCodeGone(message: string): boolean {
  const m = message.toLowerCase();
  return m.includes('not found') || m.includes('expired') || m.includes('max attempts');
}

/**
 * Server wording is written for the API, not for the person holding the
 * phone. "OTP not found" in particular reads as a fault on their side.
 */
function friendlyOtpError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes('not found')) {
    return 'That code has already been used or was never sent. Tap Resend OTP to get a new one.';
  }
  if (m.includes('expired')) {
    return 'This code has expired. Tap Resend OTP to get a new one.';
  }
  if (m.includes('max attempts')) {
    return 'Too many incorrect attempts. Tap Resend OTP to get a new code.';
  }
  if (m.includes('invalid')) {
    return 'That code is not correct. Please check and try again.';
  }
  return message;
}

export interface OtpVerifyScreenProps {
  phone: string;
}

export function OtpVerifyScreen({ phone }: OtpVerifyScreenProps) {
  const ref = useProviderRef();
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();

  // Empty. The OTP is whatever the backend actually sent by SMS — a
  // pre-filled '1234' let anyone past this screen without one.
  const [digits, setDigitsState] = useState<string[]>(() => Array(OTP_LENGTH).fill(''));
  const digitsRef = useRef(digits);
  const setDigits = (next: string[]) => {
    digitsRef.current = next;
    setDigitsState(next);
  };
  const inputs = useRef<(RNTextInput | null)[]>([]);
  const [focused, setFocused] = useState<number | null>(null);

  const [isSubmitting, setIsSubmittingState] = useState(false);
  const submittingRef = useRef(false);
  const setIsSubmitting = (v: boolean) => {
    submittingRef.current = v;
    setIsSubmittingState(v);
  };
  const [isResending, setIsResending] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeftState] = useState(30);
  const secondsRef = useRef(30);
  const setSecondsLeft = (v: number) => {
    secondsRef.current = v;
    setSecondsLeftState(v);
  };
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const mounted = useRef(true);

  const cancelTimer = () => {
    if (timer.current != null) clearInterval(timer.current);
    timer.current = null;
  };

  const startResendTimer = useCallback(() => {
    setSecondsLeft(30);
    cancelTimer();
    timer.current = setInterval(() => {
      if (secondsRef.current <= 1) {
        cancelTimer();
        setSecondsLeft(0);
      } else {
        setSecondsLeft(secondsRef.current - 1);
      }
    }, 1000);
  }, []);

  useEffect(() => {
    startResendTimer();
    return () => {
      mounted.current = false;
      cancelTimer();
    };
  }, [startResendTimer]);

  const otp = () => digitsRef.current.join('');

  const resend = async () => {
    setIsResending(true);
    setErrorText(null);
    const result = await ref.read(authControllerProvider.notifier).requestOtp(phone);
    if (!mounted.current) return;
    setIsResending(false);
    result.when({
      success: () => {
        // Empty the boxes: whatever is in them belongs to the previous code.
        setDigits(Array(OTP_LENGTH).fill(''));
        inputs.current[0]?.focus();
        startResendTimer();
      },
      failure: (error) => setErrorText(error.message),
    });
  };

  /** Ends the cooldown now, so Resend is reachable straight away. */
  const allowImmediateResend = () => {
    cancelTimer();
    setSecondsLeft(0);
  };

  const submit = async () => {
    if (otp().length !== OTP_LENGTH) {
      setErrorText('Enter the complete OTP');
      return;
    }
    setIsSubmitting(true);
    setErrorText(null);

    try {
      const result = await ref.read(authControllerProvider.notifier).verifyOtp({ phone, otp: otp() });

      if (!mounted.current) return;

      if (result instanceof AuthFailure) {
        setErrorText(friendlyOtpError(result.message));
        if (isCodeGone(result.message)) allowImmediateResend();
      }
    } catch (e) {
      if (mounted.current) setErrorText(String(e));
    } finally {
      if (mounted.current) setIsSubmitting(false);
    }
  };

  const onChanged = (index: number, raw: string) => {
    const clean = raw.replace(/\D/g, '');
    // A pasted or autofilled code fills every box at once.
    if (clean.length === OTP_LENGTH) {
      setDigits(clean.split(''));
      Keyboard.dismiss();
      if (!submittingRef.current) void submit();
      return;
    }
    // Typing next to the box's old digit (cursor before or after it) keeps
    // only the new one; there is no maxLength, which blocked any change once
    // a box was filled — a wrong code could not be corrected.
    const old = digitsRef.current[index] ?? '';
    const value = (clean.length > 1 && clean.includes(old) ? clean.replace(old, '') : clean).slice(-1);
    const next = [...digitsRef.current];
    next[index] = value;
    setDigits(next);
    if (value.length > 0 && index < OTP_LENGTH - 1) {
      inputs.current[index + 1]?.focus();
    } else if (value.length === 0 && index > 0) {
      inputs.current[index - 1]?.focus();
    }
    if (index === OTP_LENGTH - 1 && value.length > 0) {
      Keyboard.dismiss();
    }
    // The last digit submits; no button tap needed.
    if (otp().length === OTP_LENGTH && !submittingRef.current) {
      void submit();
    }
  };

  const deco = authInputDecoration(theme.isDark, { label: '' });
  const bodyMedium = theme.textTheme.bodyMedium.color as string | undefined;
  const bodyLarge = (theme.textTheme.bodyLarge.color as string | undefined) ?? Colors.black87;

  return (
    <View style={{ flex: 1, backgroundColor: theme.scaffoldBackgroundColor }}>
      {/* AppBar */}
      <View style={{ paddingTop: insets.top, height: 56 + insets.top, flexDirection: 'row', alignItems: 'center' }}>
        <Pressable
          onPress={() => router.pop()}
          hitSlop={8}
          style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center', marginLeft: 4 }}
        >
          <Icon name="arrow_back" size={24} color={bodyLarge} />
        </Pressable>
      </View>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: w(24), alignItems: 'center', paddingBottom: insets.bottom }}
        >
          <View style={{ height: h(20) }} />
          <Image
            source={require('../../../../../assets/images/verify_otp.png')}
            style={{ height: h(120), width: '100%' }}
            contentFit="contain"
          />
          <View style={{ height: h(32) }} />
          <Text style={{ textAlign: 'center', fontSize: sp(28), fontWeight: '900', color: AppColors.primary }}>
            Verify <Text style={{ fontSize: sp(28), fontWeight: '900', color: bodyLarge }}>your number</Text>
          </Text>
          <View style={{ height: h(12) }} />
          <Text style={{ fontSize: sp(14), color: bodyMedium ? withAlpha(bodyMedium, 0.6) : undefined }}>
            Enter the OTP sent to
          </Text>
          <View style={{ height: h(4) }} />
          <Text style={{ fontSize: sp(16), fontWeight: 'bold', color: AppColors.primary }}>+91 {phone}</Text>
          <View style={{ height: h(40) }} />
          <View style={{ flexDirection: 'row', justifyContent: 'center' }}>
            {digits.map((d, index) => (
              <View key={index} style={{ paddingHorizontal: w(8) }}>
                <TextInput
                  ref={(el) => {
                    inputs.current[index] = el;
                  }}
                  value={d}
                  onChangeText={(v) => onChanged(index, v)}
                  onFocus={() => setFocused(index)}
                  contextMenuHidden
                  onKeyPress={({ nativeEvent }) => {
                    if (nativeEvent.key !== 'Backspace') return;
                    // Backspace always empties this box, wherever the cursor
                    // sits (before the digit it deleted nothing); in an empty
                    // box it clears and moves to the one before.
                    const next = [...digitsRef.current];
                    if (next[index] !== '') {
                      next[index] = '';
                      setDigits(next);
                    } else if (index > 0) {
                      next[index - 1] = '';
                      setDigits(next);
                      inputs.current[index - 1]?.focus();
                    }
                  }}
                  onBlur={() => setFocused((f) => (f === index ? null : f))}
                  keyboardType="number-pad"
                  textAlign="center"
                  style={{
                    width: w(56),
                    height: h(64),
                    padding: 0,
                    fontSize: sp(24),
                    fontWeight: 'bold',
                    backgroundColor: deco.fillColor,
                    borderRadius: deco.borderRadius,
                    borderWidth: focused === index ? deco.focusedBorderWidth : deco.borderWidth,
                    borderColor: focused === index ? deco.focusedBorderColor : deco.borderColor,
                  }}
                />
              </View>
            ))}
          </View>
          {errorText != null && (
            <>
              <View style={{ height: h(16) }} />
              <Text style={{ color: AppColors.error, fontSize: sp(13) }}>{errorText}</Text>
            </>
          )}
          <View style={{ height: h(40) }} />
          <AuthPrimaryButton
            label="Verify & Continue"
            isLoading={isSubmitting}
            onPressed={() => void submit()}
            icon={
              <View style={{ padding: w(2), backgroundColor: Colors.white, borderRadius: 999 }}>
                <Icon name="check" color={AppColors.primary} size={sp(14)} />
              </View>
            }
          />
          <View style={{ height: h(24) }} />
          {secondsLeft > 0 ? (
            <Text style={{ fontSize: sp(13), color: Colors.grey }}>
              Resend OTP in{' '}
              <Text style={{ fontSize: sp(13), color: AppColors.primary, fontWeight: 'bold' }}>{secondsLeft} s</Text>
            </Text>
          ) : null}
          <View style={{ height: h(40) }} />
          <View
            style={{
              alignSelf: 'stretch',
              padding: w(16),
              backgroundColor: withAlpha(AppColors.primary, 0.05),
              borderRadius: r(16),
              flexDirection: 'row',
              alignItems: 'center',
            }}
          >
            <View
              style={{
                padding: w(8),
                backgroundColor: withAlpha(AppColors.primary, 0.1),
                borderRadius: 999,
              }}
            >
              <Icon name="shield_outlined" color={AppColors.primary} size={sp(24)} />
            </View>
            <View style={{ width: w(12) }} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: 'bold', fontSize: sp(13) }}>Didn't receive the OTP?</Text>
              <View style={{ height: h(2) }} />
              <Text style={{ fontSize: sp(11), color: Colors.grey, lineHeight: sp(11) * 1.3 }}>
                Make sure your number is correct and check your SMS inbox.
              </Text>
            </View>
            {secondsLeft === 0 && (
              <>
                <View style={{ width: w(8) }} />
                <Pressable
                  onPress={isResending ? undefined : () => void resend()}
                  disabled={isResending}
                  style={{
                    borderWidth: 1,
                    borderColor: isResending ? withAlpha(AppColors.primary, 0.38) : AppColors.primary,
                    paddingHorizontal: w(12),
                    paddingVertical: h(8),
                    borderRadius: r(20),
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {isResending ? (
                    <ActivityIndicator size="small" color={AppColors.primary} style={{ width: w(14), height: w(14) }} />
                  ) : (
                    <Text style={{ fontSize: sp(12), fontWeight: 'bold', color: AppColors.primary }}>Resend OTP</Text>
                  )}
                </Pressable>
              </>
            )}
          </View>
          <View style={{ height: h(24) }} />
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
