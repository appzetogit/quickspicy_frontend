import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type TextInput as RNTextInput,
} from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text, TextInput } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';
import { router, useGoRouterState } from '../../../ui/router';
import { useProviderRef } from '../../../core/state/riverpod';
import { Haptics } from '../../../core/utils/haptics';
import { AppColors, Colors, withAlpha } from '../../branding/app_colors';
import { AppSnackbar } from '../../common_widgets/app_snackbar';
import { RouteNames } from '../../navigation/route_names';
import { NO_OTP_CODE } from '../../../domain/repository/auth_repository';
import { authViewModelProvider } from '../viewmodels/auth_viewmodel';

export interface LoginScreenProps {
  fromPath?: string | null;
  initialTabIndex?: number;
}

export function LoginScreen({ fromPath }: LoginScreenProps) {
  const ref = useProviderRef();
  const insets = useSafeAreaInsets();
  const routeState = useGoRouterState();
  const [phone, setPhone] = useState('');
  const phoneFocusNode = useRef<RNTextInput>(null);
  const [isLoading, setIsLoading] = useState(false);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const getRedirectTarget = (): string => {
    const queryFrom = routeState.uri.queryParameters['from'];
    return fromPath ?? queryFrom ?? RouteNames.home;
  };

  const showErrorSnackBar = (message: string) => {
    if (!mountedRef.current) return;
    AppSnackbar.error(message);
  };

  const handleContinue = async () => {
    Haptics.light();
    const digits = phone.trim().replace(/\D/g, '');

    if (digits.length < 10) {
      showErrorSnackBar('Please enter a valid 10-digit mobile number');
      return;
    }

    setIsLoading(true);

    if (__DEV__) console.log(`[AUTH] Requesting OTP for +91 ${digits}`);
    const result = await ref.read(authViewModelProvider.notifier).requestOtp(digits);

    if (!mountedRef.current) return;

    // OTPs are off in the admin: log in from here, without the OTP screen.
    if (result.ok && !result.otpRequired) {
      const session = await ref
        .read(authViewModelProvider.notifier)
        .verifyOtp({ phone: digits, otp: NO_OTP_CODE });
      if (!mountedRef.current) return;
      setIsLoading(false);
      if (session == null) {
        showErrorSnackBar(
          ref.read(authViewModelProvider.notifier).lastError ?? 'Could not log in. Please try again.',
        );
        return;
      }
      Haptics.success();
      const target = getRedirectTarget();
      if (session.needsProfileSetup) router.go(RouteNames.profileSetup, { from: target });
      else router.go(target);
      return;
    }
    setIsLoading(false);

    if (!result.ok) {
      showErrorSnackBar(
        ref.read(authViewModelProvider.notifier).lastError ?? 'Could not send OTP. Please try again.',
      );
      return;
    }

    Haptics.medium();
    // Dart pushed OtpScreen with a MaterialPageRoute; the router's /otp route
    // builds the same screen from these extras.
    void router.push(RouteNames.otp, {
      phone: digits,
      devOtp: result.devOtp,
      from: getRedirectTarget(),
    });
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#FAFDFF', overflow: 'hidden' }}>
      {/* 1. Decorative Curved Wave Shapes in Corners */}
      <View
        style={{
          position: 'absolute',
          top: -60,
          left: -60,
          width: 220,
          height: 220,
          borderRadius: 110,
          backgroundColor: withAlpha(AppColors.primary, 0.07),
        }}
      />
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

      {/* 2. Main Content (scrollable to eliminate keyboard overflow) */}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          bounces={false}
          overScrollMode="never"
          keyboardShouldPersistTaps="handled"
          style={{ flex: 1, marginTop: insets.top, marginBottom: insets.bottom }}
          contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 24 }}
        >
          <View style={{ height: 12 }} />

          {/* Exact Minto Brand Logo Header */}
          <MintoLogoHeader />

          <View style={{ height: 36 }} />

          {/* Welcome Text */}
          <View style={{ alignSelf: 'stretch', alignItems: 'flex-start' }}>
            <Text style={{ fontSize: 26, fontWeight: '900', color: '#0F172A', letterSpacing: -0.5 }}>Welcome!</Text>
            <View style={{ height: 6 }} />
            <Text style={{ fontSize: 14, color: '#64748B', lineHeight: 14 * 1.45 }}>
              {'Login or Sign up to continue\nto your favorite food '}
              {/* 🩵 is Emoji 15 and renders as a box before Android 13. */}
              <Text style={{ color: AppColors.primary }}>💚</Text>
            </Text>
          </View>

          <View style={{ height: 28 }} />

          {/* Mobile Input Field */}
          <View
            style={{
              height: 58,
              backgroundColor: Colors.white,
              borderRadius: 29,
              borderWidth: 1.4,
              borderColor: '#EFDCD5',
              shadowColor: AppColors.primary,
              shadowOpacity: 0.05,
              shadowRadius: 5,
              shadowOffset: { width: 0, height: 4 },
              elevation: 1,
              paddingHorizontal: 8,
              flexDirection: 'row',
              alignItems: 'center',
            }}
          >
            {/* Left Mint Square Box for Phone Handset Icon */}
            <View
              style={{
                width: 42,
                height: 42,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: '#F9F2EF',
                borderRadius: 10,
              }}
            >
              <Icon name="phone_outlined" color={AppColors.primary} size={20} />
            </View>
            <View style={{ width: 8 }} />

            {/* Faint Vertical Line */}
            <View style={{ width: 1, height: 20, backgroundColor: '#E5E7EB' }} />
            <View style={{ width: 12 }} />

            {/* Mobile Number Input Field */}
            <TextInput
              ref={phoneFocusNode}
              value={phone}
              onChangeText={(v) => setPhone(v.replace(/\D/g, '').slice(0, 10))}
              keyboardType="phone-pad"
              maxLength={10}
              placeholder="Enter your mobile number"
              placeholderTextColor="#94A3B8"
              style={[
                { flex: 1, padding: 0, margin: 0, fontSize: 15, fontWeight: '700', color: '#0F172A' },
                phone.length === 0 && { fontSize: 14.5, fontWeight: '400' },
              ]}
            />
          </View>

          <View style={{ height: 22 }} />

          {/* Continue Pill Button */}
          <PillButton label="Continue" loading={isLoading} onPress={() => void handleContinue()} />

          <View style={{ height: 28 }} />

          {/* Security Footer Badge */}
          <SecurityFooter />

          <View style={{ height: 16 }} />
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

/// Builds Exact Minto Brand Logo Header using asset image
function MintoLogoHeader() {
  return (
    <View style={{ alignItems: 'center' }}>
      <Image
        source={require('../../../../assets/images/logo_small.webp')}
        style={{ height: 72, width: 72, borderRadius: 16 }}
        contentFit="contain"
      />
      <View style={{ height: 8 }} />
      <Text style={{ fontSize: 36, fontWeight: '900', letterSpacing: -0.5 }}>
        <Text style={{ color: AppColors.primary }}>Quick </Text>
        <Text style={{ color: '#1E293B' }}>Spicy</Text>
      </Text>
      <View style={{ height: 6 }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: 24, height: 1.5, backgroundColor: AppColors.primary }} />
        <View style={{ width: 6 }} />
        <Text style={{ fontSize: 13.5, fontWeight: '600', color: '#475569' }}>
          {'Food Delivered in '}
          <Text style={{ color: AppColors.primary, fontWeight: '800' }}>Minutes</Text>
        </Text>
        <View style={{ width: 6 }} />
        <View style={{ width: 24, height: 1.5, backgroundColor: AppColors.primary }} />
      </View>
    </View>
  );
}

/// ElevatedButton(height 52, radius 26, primary, elevation 4) with the
/// spinner swap; disabled while loading (Material's disabled colors).
function PillButton({ label, loading, onPress }: { label: string; loading: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={loading ? undefined : onPress}
      disabled={loading}
      style={({ pressed }) => [
        styles.pill,
        loading
          ? { backgroundColor: withAlpha(AppColors.textPrimaryLight, 0.12), elevation: 0, shadowOpacity: 0 }
          : { backgroundColor: AppColors.primary, shadowColor: AppColors.primary, opacity: pressed ? 0.9 : 1 },
      ]}
    >
      {loading ? (
        <View style={{ width: 22, height: 22, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={Colors.white} size="small" />
        </View>
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontSize: 16, fontWeight: '800', letterSpacing: 0.2, color: Colors.white }}>{label}</Text>
          <View style={{ width: 8 }} />
          <Icon name="arrow_forward_rounded" size={20} color={Colors.white} />
        </View>
      )}
    </Pressable>
  );
}

function SecurityFooter() {
  return (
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
      {/* The admin's own privacy policy (CMS), not a promise written into the app. */}
      <Pressable onPress={() => void router.push(RouteNames.privacyPolicy)} hitSlop={6}>
        <Text style={{ fontSize: 12, fontWeight: '600', color: '#64748B', lineHeight: 12 * 1.35 }}>
          {'How we use your data:\n'}
          <Text style={{ fontSize: 12, fontWeight: '700', color: AppColors.primary }}>Privacy Policy</Text>
        </Text>
      </Pressable>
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
