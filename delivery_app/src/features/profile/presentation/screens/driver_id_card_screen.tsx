import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppConstants } from '../../../../core/constants/app_constants';
import { AppColors } from '../../../../core/theme/app_colors';
import { useWatch } from '../../../../core/state/riverpod';
import { authControllerProvider } from '../../../auth/application/auth_controller';
import { AuthAuthenticated } from '../../../auth/application/auth_state';
import { displayPartnerId, type DeliveryPartner } from '../../../auth/data/models/delivery_partner';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { useAppTheme } from '../../../../presentation/branding/app_theme';
import { Icon } from '../../../../ui/Icon';
import { router } from '../../../../ui/router';
import { h, r, sp, w } from '../../../../ui/screen_util';
import { Text } from '../../../../ui/Text';

const _partnerId = displayPartnerId;

export function DriverIdCardScreen() {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const isDarkMode = theme.isDark;
  const textColor = isDarkMode ? AppColors.darkTextPrimary : AppColors.lightTextPrimary;
  const bgColor = isDarkMode ? AppColors.darkSurface : Colors.white;
  const authState = useWatch(authControllerProvider);
  const user = authState instanceof AuthAuthenticated ? authState.user : null;
  const vehicleLabel = [
    ...(user?.vehicleType != null && user.vehicleType.length > 0 ? [user.vehicleType.toUpperCase()] : []),
    ...(user?.vehicleNumber != null && user.vehicleNumber.length > 0 ? [user.vehicleNumber] : []),
  ].join(' – ');
  const hasPhoto = user?.profilePhoto != null && user.profilePhoto.length > 0;
  const approved = user?.isApproved === true;
  const badgeColor = approved ? AppColors.success : AppColors.warning;

  return (
    <View style={{ flex: 1, backgroundColor: bgColor }}>
      {/* Orange Header Background */}
      <LinearGradient
        colors={[theme.primaryColor, AppColors.primaryLight]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={{ position: 'absolute', top: 0, left: 0, right: 0, height: h(360) }}
      />

      {/* White Fade Overlay */}
      <LinearGradient
        colors={[withAlpha(bgColor, 0), bgColor]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={{ position: 'absolute', top: h(250), left: 0, right: 0, height: h(110) }}
      />

      <View style={{ flex: 1, paddingTop: insets.top, alignItems: 'center' }}>
        {/* Close Button */}
        <View style={{ alignSelf: 'stretch', alignItems: 'flex-end' }}>
          <View style={{ paddingRight: w(20), paddingTop: h(10) }}>
            <Pressable
              onPress={() => router.pop()}
              style={{ padding: r(8), backgroundColor: Colors.white, borderRadius: 999 }}
            >
              <Icon name="close" color={Colors.black} size={24} />
            </Pressable>
          </View>
        </View>

        <View style={{ height: h(20) }} />

        {/* Profile Avatar / Graphic */}
        <View
          style={{
            width: r(140),
            height: r(140),
            borderRadius: r(70),
            backgroundColor: Colors.white,
            shadowColor: '#000',
            shadowOpacity: 0.1,
            shadowRadius: 10,
            shadowOffset: { width: 0, height: 0 },
            elevation: 10,
          }}
        >
          <View
            style={{
              width: r(140),
              height: r(140),
              borderRadius: r(70),
              overflow: 'hidden',
              backgroundColor: Colors.white,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {hasPhoto ? (
              <Image
                source={{ uri: AppConstants.resolveMediaUrl(user!.profilePhoto) }}
                style={{ width: '100%', height: '100%' }}
                contentFit="cover"
                cachePolicy="memory-disk"
              />
            ) : (
              <Icon name="person" color={theme.primaryColor} size={sp(60)} />
            )}
          </View>
        </View>

        <View style={{ height: h(30) }} />

        {/* Typography */}
        <Text style={{ color: Colors.white, fontSize: sp(14), fontWeight: '800', letterSpacing: 2 }}>
          {AppConstants.brandName.toUpperCase()}
        </Text>
        <Text style={{ color: textColor, fontSize: sp(32), fontWeight: '900', letterSpacing: 1.5 }}>PARTNER</Text>
        <Text style={{ color: Colors.grey400, fontSize: sp(16), fontWeight: '800', letterSpacing: 4 }}>ID CARD</Text>

        <View style={{ height: h(16) }} />

        {/* Approved Badge */}
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: w(16),
            paddingVertical: h(8),
            backgroundColor: withAlpha(badgeColor, 0.1),
            borderRadius: r(20),
            borderWidth: 1,
            borderColor: withAlpha(badgeColor, 0.5),
          }}
        >
          <Icon name={approved ? 'check_circle_outline' : 'access_time'} color={badgeColor} size={sp(16)} />
          <View style={{ width: w(6) }} />
          <Text style={{ color: badgeColor, fontSize: sp(12), fontWeight: 'bold' }}>
            {(user?.status ?? 'PENDING').toUpperCase()}
          </Text>
        </View>

        <View style={{ height: h(30) }} />

        {/* Details Cards */}
        <ScrollView
          style={{ flex: 1, alignSelf: 'stretch' }}
          contentContainerStyle={{ paddingHorizontal: w(20), paddingBottom: insets.bottom }}
        >
          <DataCard title={user?.name ?? 'Delivery Partner'} subtitle="FULL NAME" textColor={textColor} />
          <View style={{ height: h(12) }} />
          <View style={{ flexDirection: 'row' }}>
            <View style={{ flex: 1 }}>
              <DataCard title={_partnerId(user)} subtitle="PARTNER ID" textColor={textColor} />
            </View>
            <View style={{ width: w(12) }} />
            <View style={{ flex: 1 }}>
              <DataCard title={user?.phone ?? '—'} subtitle="MOBILE" textColor={textColor} />
            </View>
          </View>
          <View style={{ height: h(12) }} />
          <DataCard
            title={vehicleLabel.length > 0 ? vehicleLabel : 'Not set'}
            subtitle="REGISTERED VEHICLE"
            textColor={textColor}
          />

          <View style={{ height: h(40) }} />

          {/* Footer Text */}
          <Text
            style={{
              textAlign: 'center',
              color: Colors.grey500,
              fontSize: sp(10),
              fontWeight: '700',
              lineHeight: sp(10) * 1.5,
            }}
          >
            {'THIS ID CARD IS ISSUED FOR ESSENTIAL DELIVERY\nSERVICES ONLY.'}
          </Text>
          <View style={{ height: h(40) }} />
        </ScrollView>
      </View>
    </View>
  );
}

function DataCard({ title, subtitle, textColor }: { title: string; subtitle: string; textColor: string }) {
  return (
    <View
      style={{
        width: '100%',
        paddingVertical: h(16),
        paddingHorizontal: w(16),
        backgroundColor: withAlpha(Colors.grey, 0.05),
        borderRadius: r(16),
        alignItems: 'center',
      }}
    >
      <Text style={{ fontSize: sp(16), fontWeight: '800', color: textColor, textAlign: 'center' }}>{title}</Text>
      <View style={{ height: h(4) }} />
      <Text
        style={{ fontSize: sp(10), fontWeight: '700', color: Colors.grey500, letterSpacing: 1, textAlign: 'center' }}
      >
        {subtitle}
      </Text>
    </View>
  );
}
