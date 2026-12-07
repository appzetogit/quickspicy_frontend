import React from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { router } from '../../../../ui/router';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { AppColors } from '../../../../config/theme/app_colors';

export function RegistrationSuccessScreen() {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: AppColors.primarySurfaceSoft,
        paddingTop: insets.top,
        paddingBottom: insets.bottom,
        paddingHorizontal: 24,
        justifyContent: 'center',
        alignItems: 'center',
      }}
    >
      <View
        style={{
          width: 96,
          height: 96,
          borderRadius: 48,
          backgroundColor: withAlpha(AppColors.success, 0.12),
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name="check_circle_rounded" color={AppColors.success} size={56} />
      </View>
      <View style={{ height: 28 }} />
      <Text style={{ textAlign: 'center', fontSize: 24, fontWeight: '900', color: Colors.black87 }}>
        Application Submitted!
      </Text>
      <View style={{ height: 12 }} />
      <Text style={{ textAlign: 'center', fontSize: 14, color: Colors.black54, lineHeight: 14 * 1.5 }}>
        {"Thanks for signing up. Our team will review your details and documents — you'll be able to log in as soon as your restaurant is approved."}
      </Text>
      <View style={{ height: 40 }} />
      <Pressable
        onPress={() => router.go('/login')}
        style={({ pressed }) => ({
          width: '100%',
          height: 56,
          borderRadius: 16,
          backgroundColor: AppColors.primary,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: pressed ? 0.85 : 1,
        })}
      >
        <Text style={{ fontSize: 16, fontWeight: '700', color: Colors.white }}>Back to Login</Text>
      </Pressable>
    </View>
  );
}
