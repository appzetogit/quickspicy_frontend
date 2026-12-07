import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type TextInput as RNTextInput,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text, TextInput } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';
import { router } from '../../../ui/router';
import { useProviderRef } from '../../../core/state/riverpod';
import { Haptics } from '../../../core/utils/haptics';
import { AppColors, Colors, withAlpha } from '../../branding/app_colors';
import { AppSnackbar } from '../../common_widgets/app_snackbar';
import { RouteNames } from '../../navigation/route_names';
import { authViewModelProvider } from '../viewmodels/auth_viewmodel';

export interface OtpScreenProps {
  phoneNumber: string;
  devOtp?: string | null;
  name?: string | null;
  fromPath?: string | null;
}

const _otpLength = 4;

export function OtpScreen({ phoneNumber, devOtp, fromPath }: OtpScreenProps) {
  const ref = useProviderRef();
  const insets = useSafeAreaInsets();

  /// One field holds the whole code and the boxes only draw it. Four separate
  /// fields made backspace and paste behave oddly.
  // Pre-fill only the dev OTP the server chose to return, and only in a debug
  // build. There is deliberately no fallback.
  const [otp, setOtp] = useState<string>(() =>
    __DEV__ && devOtp != null && devOtp.length === _otpLength ? devOtp : '',
  );
  const otpFocusNode = useRef<RNTextInput>(null);
  const [hasFocus, setHasFocus] = useState(false);

  const [resendCountdown, setResendCountdown] = useState(28);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const isVerifyingRef = useRef(false);
  const mountedRef = useRef(true);

  const startResendTimer = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    setResendCountdown(28);
    let remaining = 28;
    timerRef.current = setInterval(() => {
      if (remaining > 0) {
        remaining--;
        if (mountedRef.current) setResendCountdown(remaining);
      } else if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    }, 1000);
  };

  useEffect(() => {
    mountedRef.current = true;
    if (__DEV__) console.log(`[AUTH] OTP screen opened for +91 ${phoneNumber}`);
    startResendTimer();
    const raf = requestAnimationFrame(() => {
      if (mountedRef.current) otpFocusNode.current?.focus();
    });
    return () => {
      mountedRef.current = false;
      cancelAnimationFrame(raf);
      if (timerRef.current) clearInterval(timerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const showErrorSnackBar = (message: string) => {
    if (!mountedRef.current) return;
    AppSnackbar.error(message);
  };

  const verifyOtp = async (code: string) => {
    if (isVerifyingRef.current) return;

    const enteredOtp = code;
    if (enteredOtp.length < 4) {
      showErrorSnackBar('Please enter all 4 digits of your OTP');
      return;
    }

    Haptics.light();
    isVerifyingRef.current = true;
    setIsVerifying(true);

    const session = await ref.read(authViewModelProvider.notifier).verifyOtp({
      phone: phoneNumber,
      otp: enteredOtp,
    });

    if (!mountedRef.current) return;
    isVerifyingRef.current = false;
    setIsVerifying(false);

    if (session == null) {
      showErrorSnackBar(ref.read(authViewModelProvider.notifier).lastError ?? 'Invalid OTP code. Please try again.');
      return;
    }

    Haptics.success();
    const target = fromPath ?? RouteNames.home;

    // A first-time customer (or anyone whose account still has no name) is
    // asked for it here, otherwise the profile read "Guest".
    if (session.needsProfileSetup) {
      router.go(RouteNames.profileSetup, { from: target });
      return;
    }

    router.go(target);
  };

  const onOtpChanged = (raw: string) => {
    const value = raw.replace(/\D/g, '').slice(0, _otpLength);
    setOtp(value);
    if (value.length === 0) return;
    Haptics.light();
    if (value.length === _otpLength && !isVerifyingRef.current) {
      otpFocusNode.current?.blur();
      void verifyOtp(value);
    }
  };

  const handleResend = async () => {
    if (resendCountdown > 0) return;
    Haptics.medium();
    startResendTimer();

    const result = await ref.read(authViewModelProvider.notifier).requestOtp(phoneNumber);
    if (!mountedRef.current) return;

    if (result.ok) {
      AppSnackbar.success(`New 4-digit OTP code sent to +91 ${phoneNumber}`);
      if (result.devOtp != null && result.devOtp.length === _otpLength) {
        setOtp(result.devOtp);
      }
    } else {
      showErrorSnackBar(ref.read(authViewModelProvider.notifier).lastError ?? 'Failed to resend OTP. Try again.');
    }
  };

  const formatTimer = (seconds: number) => `00:${seconds.toString().padStart(2, '0')}`;

  const pop = () => router.pop();

  return (
    <View style={{ flex: 1, backgroundColor: '#FAFDFF', overflow: 'hidden' }}>
      {/* Background soft gradient motifs */}
      <View
        style={{
          position: 'absolute',
          bottom: -80,
          right: -60,
          width: 260,
          height: 260,
          borderRadius: 130,
          backgroundColor: withAlpha(AppColors.primary, 0.06),
        }}
      />

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          bounces={false}
          overScrollMode="never"
          keyboardShouldPersistTaps="handled"
          style={{ flex: 1, marginTop: insets.top, marginBottom: insets.bottom }}
          contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 24, alignItems: 'center' }}
        >
          <View style={{ height: 12 }} />

          {/* Top Header Row (Back Arrow on Left) */}
          <View style={{ alignSelf: 'stretch', flexDirection: 'row', justifyContent: 'flex-start' }}>
            <Pressable onPress={pop} hitSlop={8}>
              <Icon name="arrow_back_rounded" color="#0F172A" size={24} />
            </Pressable>
          </View>

          <View style={{ flex: 1 }} />

          {/* Smartphone & Security Verification Vector Graphic Header */}
          <VerificationIllustration />

          <View style={{ height: 28 }} />

          {/* Header Title & Phone Subtitle */}
          <View style={{ alignItems: 'center' }}>
            <Text
              style={{ textAlign: 'center', fontSize: 24, fontWeight: '900', color: '#0F172A', letterSpacing: -0.4 }}
            >
              Verify your number
            </Text>
            <View style={{ height: 8 }} />
            <Pressable
              onPress={pop}
              style={{
                paddingHorizontal: 14,
                paddingVertical: 6,
                backgroundColor: withAlpha(AppColors.primary, 0.08),
                borderRadius: 20,
                borderWidth: 1,
                borderColor: withAlpha(AppColors.primary, 0.2),
                flexDirection: 'row',
                alignItems: 'center',
              }}
            >
              <Text style={{ fontSize: 14, fontWeight: '800', color: AppColors.primary }}>{`+91 ${phoneNumber}`}</Text>
              <View style={{ width: 8 }} />
              <Icon name="edit_rounded" size={15} color={AppColors.primary} />
            </Pressable>
          </View>

          <View style={{ height: 32 }} />

          {/* One hidden field behind four display boxes. */}
          <View style={{ alignSelf: 'stretch' }}>
            <TextInput
              ref={otpFocusNode}
              value={otp}
              onChangeText={onOtpChanged}
              keyboardType="number-pad"
              maxLength={_otpLength}
              // SMS autofill (Android SMS Retriever / iOS one-time-code).
              textContentType="oneTimeCode"
              autoComplete="sms-otp"
              onFocus={() => setHasFocus(true)}
              onBlur={() => setHasFocus(false)}
              caretHidden
              style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 60, opacity: 0 }}
            />
            <View style={{ flexDirection: 'row' }}>
              {Array.from({ length: _otpLength }, (_, i) => (
                <React.Fragment key={i}>
                  {i > 0 && <View style={{ width: 12 }} />}
                  <View style={{ flex: 1 }}>
                    <OtpSquareBox
                      index={i}
                      code={otp}
                      hasFocus={hasFocus}
                      onTap={() => otpFocusNode.current?.focus()}
                    />
                  </View>
                </React.Fragment>
              ))}
            </View>
          </View>

          <View style={{ height: 28 }} />

          {/* Resend Timer & Button Badge */}
          <Pressable
            onPress={resendCountdown === 0 ? () => void handleResend() : undefined}
            style={{
              paddingHorizontal: 16,
              paddingVertical: 9,
              backgroundColor: resendCountdown === 0 ? withAlpha(AppColors.primary, 0.1) : '#F1F5F9',
              borderRadius: 20,
              flexDirection: 'row',
              alignItems: 'center',
            }}
          >
            {resendCountdown === 0 && (
              <>
                <Icon name="refresh_rounded" size={16} color={AppColors.primary} />
                <View style={{ width: 6 }} />
              </>
            )}
            <Text style={{ fontSize: 13, color: '#64748B', fontWeight: '600' }}>
              {resendCountdown > 0 ? 'Resend OTP in ' : "Didn't get OTP? "}
            </Text>
            <Text style={{ fontSize: 13.5, fontWeight: '800', color: AppColors.primary }}>
              {resendCountdown > 0 ? formatTimer(resendCountdown) : 'Resend OTP'}
            </Text>
          </Pressable>

          <View style={{ height: 24 }} />

          {/* Verify & Continue Pill Button */}
          <Pressable
            onPress={isVerifying ? undefined : () => void verifyOtp(otp)}
            disabled={isVerifying}
            style={({ pressed }) => [
              styles.pill,
              isVerifying
                ? { backgroundColor: withAlpha(AppColors.textPrimaryLight, 0.12), elevation: 0, shadowOpacity: 0 }
                : { backgroundColor: AppColors.primary, shadowColor: AppColors.primary, opacity: pressed ? 0.9 : 1 },
            ]}
          >
            {isVerifying ? (
              <View style={{ width: 22, height: 22, alignItems: 'center', justifyContent: 'center' }}>
                <ActivityIndicator color={Colors.white} size="small" />
              </View>
            ) : (
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ fontSize: 16, fontWeight: '800', letterSpacing: 0.2, color: Colors.white }}>
                  Verify & Continue
                </Text>
                <View style={{ width: 8 }} />
                <Icon name="arrow_forward_rounded" size={20} color={Colors.white} />
              </View>
            )}
          </Pressable>

          {/* A fixed gap before the flexible one: with the keyboard up the
              flexible spacers collapse to zero. */}
          <View style={{ height: 28 }} />
          <View style={{ flex: 2 }} />

          {/* Security Footer Badge */}
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }}>
            <View
              style={{
                width: 34,
                height: 34,
                borderRadius: 17,
                backgroundColor: withAlpha(AppColors.primary, 0.12),
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon name="shield_outlined" color={AppColors.primary} size={18} />
            </View>
            <View style={{ width: 12 }} />
            <Pressable onPress={() => void router.push(RouteNames.privacyPolicy)} hitSlop={6}>
              <Text style={{ fontSize: 12, fontWeight: '600', color: '#64748B', lineHeight: 12 * 1.35 }}>
                {'How we use your data:\n'}
                <Text style={{ fontSize: 12, fontWeight: '700', color: AppColors.primary }}>Privacy Policy</Text>
              </Text>
            </Pressable>
          </View>

          <View style={{ height: 16 }} />
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

/// One box of the code. It only draws: the digit if typed, a caret on the box
/// being filled, and a dot on the ones still to come.
function OtpSquareBox({
  index,
  code,
  hasFocus,
  onTap,
}: {
  index: number;
  code: string;
  hasFocus: boolean;
  onTap: () => void;
}) {
  const digit = index < code.length ? code[index] : '';

  // The caret sits on the next empty box, or on the last one when complete.
  const isFocused = code.length === index || (code.length === _otpLength && index === _otpLength - 1);
  const isActive = isFocused && hasFocus;

  // AnimatedContainer(200ms, easeOutCubic) on the border.
  const anim = useRef(new Animated.Value(isActive ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(anim, {
      toValue: isActive ? 1 : 0,
      duration: 200,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [isActive, anim]);

  return (
    <Pressable onPress={onTap}>
      <Animated.View
        style={{
          height: 60,
          backgroundColor: Colors.white,
          borderRadius: 12,
          borderColor: anim.interpolate({ inputRange: [0, 1], outputRange: [Colors.black12, AppColors.primary] }),
          borderWidth: anim.interpolate({ inputRange: [0, 1], outputRange: [1.0, 1.5] }),
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {digit.length > 0 ? (
          <Text style={{ color: Colors.black, fontSize: 24, fontWeight: '700' }}>{digit}</Text>
        ) : isActive ? (
          <Text style={{ color: AppColors.primary, fontSize: 24, fontWeight: '300' }}>|</Text>
        ) : (
          <Icon name="circle" size={8} color={Colors.black26} />
        )}
      </Animated.View>
    </Pressable>
  );
}

/// Verification Vector Smartphone Graphic Widget
function VerificationIllustration() {
  return (
    <View style={{ width: 170, height: 170, alignItems: 'center', justifyContent: 'center' }}>
      {/* Soft circular background tint */}
      <View style={{ position: 'absolute', width: 160, height: 160, borderRadius: 80, backgroundColor: '#F6ECE8' }} />

      {/* Smartphone device vector */}
      <View
        style={{
          width: 80,
          height: 135,
          backgroundColor: Colors.white,
          borderRadius: 16,
          borderWidth: 3,
          borderColor: '#0F172A',
          shadowColor: '#000000',
          shadowOpacity: 0.08,
          shadowRadius: 5,
          shadowOffset: { width: 0, height: 4 },
          elevation: 5,
          alignItems: 'center',
        }}
      >
        {/* Flutter's border is painted inside the box; RN's too, so the
            column offsets line up. */}
        <View style={{ height: 6 }} />
        {/* Speaker notch bar */}
        <View style={{ width: 22, height: 3, backgroundColor: '#0F172A', borderRadius: 2 }} />
        <View style={{ height: 16 }} />
        {/* Teal Shield badge on screen */}
        <View
          style={{
            width: 38,
            height: 38,
            borderRadius: 19,
            backgroundColor: AppColors.primary,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="shield_rounded" color={Colors.white} size={22} />
        </View>
        <View style={{ height: 14 }} />
        {/* Dotted password lines • • • • • */}
        <View style={{ flexDirection: 'row', justifyContent: 'center' }}>
          {Array.from({ length: 5 }, (_, i) => (
            <View
              key={i}
              style={{ marginHorizontal: 1.5, width: 4, height: 4, borderRadius: 2, backgroundColor: AppColors.primary }}
            />
          ))}
        </View>
      </View>

      {/* Envelope Mail on Left with Checkmark Badge */}
      <View style={{ position: 'absolute', left: 8, top: 60 }}>
        <View
          style={{
            padding: 8,
            backgroundColor: Colors.white,
            borderRadius: 10,
            shadowColor: '#000000',
            shadowOpacity: 0.1,
            shadowRadius: 4,
            shadowOffset: { width: 0, height: 3 },
            elevation: 4,
          }}
        >
          <Icon name="mail_outline_rounded" color="#64748B" size={24} />
        </View>
        <View
          style={{
            position: 'absolute',
            right: -4,
            bottom: -4,
            padding: 2,
            borderRadius: 999,
            backgroundColor: AppColors.primary,
            elevation: 5,
          }}
        >
          <Icon name="check" color={Colors.white} size={12} />
        </View>
      </View>

      {/* Chat Bubble Icon on Right */}
      <View
        style={{
          position: 'absolute',
          right: 8,
          top: 45,
          paddingHorizontal: 10,
          paddingVertical: 8,
          backgroundColor: AppColors.primary,
          borderRadius: 12,
          shadowColor: AppColors.primary,
          shadowOpacity: 0.3,
          shadowRadius: 4,
          shadowOffset: { width: 0, height: 3 },
          elevation: 4,
          flexDirection: 'row',
        }}
      >
        {Array.from({ length: 3 }, (_, i) => (
          <View
            key={i}
            style={{ marginHorizontal: 1.5, width: 4, height: 4, borderRadius: 2, backgroundColor: Colors.white }}
          />
        ))}
      </View>

      {/* Sparkle ✨ top right */}
      <View style={{ position: 'absolute', top: 24, right: 32 }}>
        <Icon name="auto_awesome" color={AppColors.primary} size={14} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    alignSelf: 'stretch',
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
    shadowOpacity: 0.35,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
});
