import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text, TextInput } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { h, r, sp, w } from '../../../../ui/screen_util';
import { router } from '../../../../ui/router';
import { useProviderRef } from '../../../../core/state/riverpod';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { AppColors } from '../../../../core/theme/app_colors';
import { LegalPageSheet } from '../../../../core/widgets/legal_page_sheet';
import { authControllerProvider } from '../../application/auth_controller';

function validatePhone(value: string | null | undefined): string | null {
  const v = value?.trim() ?? '';
  if (v.length === 0) return 'Enter mobile number';
  if (!/^[6-9]\d{9}$/.test(v)) return 'Enter valid 10-digit number';
  return null;
}

export function PhoneLoginScreen() {
  const ref = useProviderRef();
  const insets = useSafeAreaInsets();
  const [phoneText, setPhoneText] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const mounted = useRef(true);
  useEffect(() => () => void (mounted.current = false), []);

  const tealPrimary = AppColors.primary;
  const darkText = AppColors.lightTextPrimary;
  const subtitleColor = AppColors.lightTextSecondary;
  const borderColor = AppColors.lightBorder;

  const submit = async () => {
    const validation = validatePhone(phoneText);
    setFieldError(validation);
    if (validation != null) return;
    setIsSubmitting(true);
    setErrorText(null);

    try {
      const phone = phoneText.replace(/\D/g, '');
      const result = await ref.read(authControllerProvider.notifier).requestOtp(phone);

      if (!mounted.current) return;

      result.when({
        success: () => void router.push('/otp-verify', phone),
        failure: (error) => setErrorText(error.message),
      });
    } catch (e) {
      if (mounted.current) setErrorText(String(e));
    } finally {
      if (mounted.current) setIsSubmitting(false);
    }
  };

  const dash = (width: number) => (
    <View style={{ width: w(width), height: h(3), backgroundColor: tealPrimary, borderRadius: r(2) }} />
  );

  const inputBorder =
    fieldError != null
      ? { borderColor: Colors.redAccent, borderWidth: focused ? 1.5 : 1 }
      : focused
        ? { borderColor: tealPrimary, borderWidth: 1.5 }
        : { borderColor, borderWidth: 1 };

  return (
    <View style={{ flex: 1, backgroundColor: Colors.white, paddingTop: insets.top }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: w(16), paddingBottom: insets.bottom }}
        >
          <View style={{ height: h(10) }} />

          {/* 2. HEADER SECTION (brand mark) */}
          <View style={{ height: h(150), flexDirection: 'row', alignItems: 'center' }}>
            {/* Left: Logo & App Title */}
            <View style={{ flex: 6, justifyContent: 'center', alignItems: 'flex-start' }}>
              {/* Motion Dashes + Q */}
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <View style={{ alignItems: 'flex-end' }}>
                  {dash(12)}
                  <View style={{ height: h(2.5) }} />
                  {dash(16)}
                  <View style={{ height: h(2.5) }} />
                  {dash(10)}
                </View>
                <View style={{ width: w(6) }} />
                <Text style={{ fontSize: sp(42), fontWeight: '900', color: tealPrimary, lineHeight: sp(42) * 1.0 }}>
                  Q
                </Text>
              </View>
              <View style={{ height: h(2) }} />

              {/* QuickSpicy */}
              <Text style={{ fontSize: sp(28), fontWeight: '900', color: darkText, letterSpacing: -0.5 }}>
                Quick
                <Text style={{ fontSize: sp(28), color: tealPrimary, fontWeight: '900', letterSpacing: -0.5 }}>Spicy</Text>
              </Text>
              <View style={{ height: h(6) }} />

              {/* Badge: — RIDER — */}
              <View
                style={{
                  paddingHorizontal: w(18),
                  paddingVertical: h(4),
                  backgroundColor: tealPrimary,
                  borderRadius: r(16),
                }}
              >
                <Text style={{ color: Colors.white, fontSize: sp(11), fontWeight: '900', letterSpacing: 2.0 }}>
                  — RIDER —
                </Text>
              </View>
              <View style={{ height: h(4) }} />

              <Text style={{ fontSize: sp(12), fontWeight: '500', color: subtitleColor }}>Delivery Partner App</Text>
            </View>

            {/* Right: app logo (same artwork as the launcher icon) */}
            <View style={{ flex: 4, alignItems: 'flex-end', justifyContent: 'center' }}>
              <Image
                source={require('../../../../../assets/images/logo_small.webp')}
                style={{ width: w(120), height: w(120), borderRadius: r(24) }}
                resizeMode="cover"
                accessibilityLabel="Quick Spicy Delivery Partner logo"
              />
            </View>
          </View>

          <View style={{ height: h(20) }} />

          {/* 3. WELCOME TEXT */}
          <Text style={{ fontSize: sp(22), fontWeight: '900', color: darkText }}>Welcome Partner! 👋</Text>
          <View style={{ height: h(4) }} />
          <Text style={{ fontSize: sp(14), fontWeight: '500', color: subtitleColor, lineHeight: sp(14) * 1.3 }}>
            {'Login to start delivering happiness\nand earn better.'}
          </Text>
          <View style={{ height: h(8) }} />
          <View style={{ flexDirection: 'row' }}>
            <View style={{ width: w(24), height: h(3.5), backgroundColor: tealPrimary, borderRadius: r(2) }} />
            <View style={{ width: w(4) }} />
            <View style={{ width: w(4), height: h(3.5), backgroundColor: tealPrimary, borderRadius: 999 }} />
          </View>

          <View style={{ height: h(20) }} />

          {/* 4. LOGIN FORM FLOATING CARD */}
          <View
            style={{
              padding: r(18),
              backgroundColor: Colors.white,
              borderRadius: r(20),
              borderWidth: 1,
              borderColor,
              shadowColor: '#000000',
              shadowOpacity: 0.04,
              shadowRadius: 8,
              shadowOffset: { width: 0, height: 4 },
              elevation: 2,
            }}
          >
            <Text style={{ fontSize: sp(15), fontWeight: '700', color: darkText }}>Login with Mobile Number</Text>
            <View style={{ height: h(14) }} />

            {/* Mobile Number Input Field */}
            <View
              style={{
                height: h(50),
                flexDirection: 'row',
                alignItems: 'center',
                backgroundColor: Colors.white,
                borderRadius: r(12),
                ...inputBorder,
              }}
            >
              <View style={{ width: 48, alignItems: 'center' }}>
                <Icon name="smartphone_rounded" size={sp(20)} color={tealPrimary} />
              </View>
              <TextInput
                value={phoneText}
                // The phone keyboard offers +, *, #, spaces and brackets.
                // Whatever is typed here becomes the exact key the OTP is
                // stored under (otp.service.js does a raw `findOne({phone})`)
                // and the number the SMS is sent to, so only digits may reach
                // it — and maxLength must not spend its 10 characters on
                // punctuation.
                onChangeText={(v) => setPhoneText(v.replace(/\D/g, '').slice(0, 10))}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                keyboardType="phone-pad"
                maxLength={10}
                placeholder="Enter your mobile number"
                placeholderTextColor={AppColors.lightTextSecondary}
                style={{
                  flex: 1,
                  height: '100%',
                  paddingVertical: 0,
                  paddingRight: w(12),
                  fontSize: sp(15),
                  fontWeight: phoneText.length > 0 ? '600' : '400',
                  color: darkText,
                }}
              />
            </View>
            {fieldError != null && (
              <Text style={{ color: Colors.redAccent, fontSize: sp(12), marginTop: 4, marginLeft: w(12) }}>
                {fieldError}
              </Text>
            )}

            {errorText != null && (
              <>
                <View style={{ height: h(8) }} />
                <Text style={{ color: Colors.redAccent, fontSize: sp(12) }}>{errorText}</Text>
              </>
            )}

            <View style={{ height: h(16) }} />

            {/* Send OTP Primary Button */}
            <Pressable
              onPress={isSubmitting ? undefined : () => void submit()}
              disabled={isSubmitting}
              style={{
                width: '100%',
                height: h(48),
                backgroundColor: isSubmitting ? withAlpha(Colors.black, 0.12) : tealPrimary,
                borderRadius: r(12),
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {isSubmitting ? (
                <ActivityIndicator color={Colors.white} style={{ width: w(22), height: h(22) }} />
              ) : (
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ fontSize: sp(15), fontWeight: '700', color: Colors.white }}>Send OTP</Text>
                  <View style={{ width: w(8) }} />
                  <Icon name="arrow_forward_rounded" size={sp(18)} color={Colors.white} />
                </View>
              )}
            </Pressable>
          </View>

          <View style={{ height: h(24) }} />

          {/* 5. BOTTOM 3 FEATURE ITEMS */}
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <LoginFeatureItem icon="shield_outlined" title="Safe & Secure" subtitle={'Your safety is\nour priority'} />
            <View style={{ width: w(1), height: h(48), backgroundColor: borderColor }} />
            <LoginFeatureItem icon="offline_bolt_outlined" title="Quick Access" subtitle={'Login in seconds\nand go online'} />
            <View style={{ width: w(1), height: h(48), backgroundColor: borderColor }} />
            <LoginFeatureItem
              icon="account_balance_wallet_outlined"
              title="Better Earnings"
              subtitle={'More orders,\nmore incentives'}
            />
          </View>

          <View style={{ height: h(24) }} />

          {/* 6. TERMS & PRIVACY FOOTER */}
          <View style={{ alignItems: 'center' }}>
            <Text style={{ fontSize: sp(12), fontWeight: '400', color: subtitleColor }}>
              By continuing, you agree to our
            </Text>
            <View style={{ height: h(2) }} />
            <View style={{ flexDirection: 'row', justifyContent: 'center' }}>
              <Pressable onPress={() => void LegalPageSheet.show({ pageKey: 'terms', title: 'Terms & Conditions' })}>
                <Text
                  style={{
                    fontSize: sp(12),
                    fontWeight: '700',
                    color: tealPrimary,
                    textDecorationLine: 'underline',
                    textDecorationColor: tealPrimary,
                  }}
                >
                  Terms & Conditions
                </Text>
              </Pressable>
              <Text style={{ fontSize: sp(12), fontWeight: '400', color: subtitleColor }}>{'  and  '}</Text>
              <Pressable onPress={() => void LegalPageSheet.show({ pageKey: 'privacy', title: 'Privacy Policy' })}>
                <Text
                  style={{
                    fontSize: sp(12),
                    fontWeight: '700',
                    color: tealPrimary,
                    textDecorationLine: 'underline',
                    textDecorationColor: tealPrimary,
                  }}
                >
                  Privacy Policy
                </Text>
              </Pressable>
            </View>
          </View>

          <View style={{ height: h(20) }} />
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

function LoginFeatureItem({ icon, title, subtitle }: { icon: string; title: string; subtitle: string }) {
  const tealPrimary = AppColors.primary;
  const tealBgLight = AppColors.primaryLight;
  const darkText = AppColors.lightTextPrimary;
  const subtitleColor = AppColors.lightTextSecondary;

  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <View style={{ padding: r(8), backgroundColor: tealBgLight, borderRadius: 999 }}>
        <Icon name={icon} size={sp(18)} color={tealPrimary} />
      </View>
      <View style={{ height: h(6) }} />
      <Text style={{ textAlign: 'center', fontSize: sp(12), fontWeight: '700', color: darkText }}>{title}</Text>
      <View style={{ height: h(2) }} />
      <Text
        style={{
          textAlign: 'center',
          fontSize: sp(9.5),
          fontWeight: '500',
          color: subtitleColor,
          lineHeight: sp(9.5) * 1.2,
        }}
      >
        {subtitle}
      </Text>
    </View>
  );
}
