import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import NetInfo from '@react-native-community/netinfo';

import { Text } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';
import { useProviderRef } from '../../state/riverpod';
import { Colors, withAlpha } from '../../../presentation/branding/app_colors';
import { AppColors } from '../../theme/app_colors';
import { ordersControllerProvider } from '../../../features/orders/application/orders_controller';

export function NoNetworkOverlay() {
  const ref = useProviderRef();
  const [dismissedTemporarily, setDismissedTemporarily] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const mountedRef = useRef(true);
  useEffect(
    () => () => {
      mountedRef.current = false;
    },
    [],
  );

  const handleTryAgain = async () => {
    setIsChecking(true);
    await NetInfo.fetch();
    try {
      await ref.read(ordersControllerProvider.notifier).refreshCurrent();
      await ref.read(ordersControllerProvider.notifier).refreshAvailable();
    } catch {
      // ignore
    }
    await new Promise((res) => setTimeout(res, 600));
    if (mountedRef.current) {
      setIsChecking(false);
    }
  };

  if (dismissedTemporarily) {
    return null;
  }

  return (
    <View style={StyleSheet.absoluteFill}>
      {/* Soft background dim. RN: no backdrop blur (expo-blur not installed); dim only. */}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: withAlpha(Colors.black, 0.4) }]} />

      {/* Center Dialog Card */}
      <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 28 }}>
        <View
          style={{
            paddingTop: 28,
            paddingBottom: 28,
            paddingHorizontal: 24,
            backgroundColor: Colors.white,
            borderRadius: 28,
            alignItems: 'center',
            shadowColor: Colors.black,
            shadowOpacity: 0.2,
            shadowRadius: 10,
            shadowOffset: { width: 0, height: 10 },
            elevation: 10,
          }}
        >
          {/* Wifi Illustration Graphic */}
          <Illustration />

          <View style={{ height: 20 }} />

          {/* Title: No Internet Connection */}
          <Text style={{ textAlign: 'center', fontSize: 22, fontWeight: '900' }}>
            <Text style={{ fontSize: 22, fontWeight: '900', color: AppColors.error }}>No Internet </Text>
            <Text style={{ fontSize: 22, fontWeight: '900', color: Colors.black87 }}>Connection</Text>
          </Text>

          <View style={{ height: 8 }} />

          {/* Red Accent Line/Dash */}
          <View style={{ flexDirection: 'row', justifyContent: 'center' }}>
            <View style={{ width: 24, height: 3, backgroundColor: AppColors.error, borderRadius: 2 }} />
            <View style={{ width: 4 }} />
            <View style={{ width: 4, height: 3, backgroundColor: AppColors.error, borderRadius: 2 }} />
          </View>

          <View style={{ height: 16 }} />

          {/* Message Text */}
          <Text
            style={{
              textAlign: 'center',
              fontSize: 14,
              color: Colors.black54,
              fontWeight: '500',
              lineHeight: 14 * 1.4,
            }}
          >
            {'It looks like you are offline.\nPlease check your Wi-Fi or mobile data\nand try again.'}
          </Text>

          <View style={{ height: 24 }} />

          {/* Try Again Button */}
          <Pressable
            disabled={isChecking}
            onPress={() => void handleTryAgain()}
            style={{
              alignSelf: 'stretch',
              height: 50,
              borderRadius: 16,
              // ElevatedButton disabled state: onSurface @ 12%
              backgroundColor: isChecking ? withAlpha(Colors.black, 0.12) : AppColors.error,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {isChecking ? (
              <View style={{ width: 20, height: 20, alignItems: 'center', justifyContent: 'center' }}>
                <ActivityIndicator color={Colors.white} size="small" />
              </View>
            ) : (
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="wifi_off_rounded" size={20} color={Colors.white} />
                <View style={{ width: 8 }} />
                <Text style={{ fontWeight: 'bold', fontSize: 16, color: Colors.white }}>Try Again</Text>
              </View>
            )}
          </Pressable>

          <View style={{ height: 12 }} />

          {/* Work Offline Button */}
          <Pressable
            onPress={() => setDismissedTemporarily(true)}
            style={{
              alignSelf: 'stretch',
              height: 50,
              borderRadius: 16,
              borderWidth: 1.5,
              borderColor: Colors.grey300,
              backgroundColor: Colors.white,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="airplanemode_active_rounded" size={20} color={Colors.black54} />
            <View style={{ width: 8 }} />
            <Text style={{ color: Colors.black87, fontWeight: 'bold', fontSize: 16 }}>Work Offline</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

function Illustration() {
  return (
    <View style={{ width: 180, height: 120, alignItems: 'center', justifyContent: 'center' }}>
      {/* Background soft circle */}
      <View style={{ width: 110, height: 110, borderRadius: 55, backgroundColor: AppColors.errorBg }} />

      {/* Soft cloud shapes on sides */}
      <View
        style={{
          position: 'absolute',
          left: 10,
          bottom: 30,
          width: 45,
          height: 25,
          backgroundColor: withAlpha(AppColors.errorBg, 0.8),
          borderRadius: 15,
        }}
      />
      <View
        style={{
          position: 'absolute',
          right: 15,
          top: 35,
          width: 40,
          height: 22,
          backgroundColor: withAlpha(AppColors.errorBg, 0.8),
          borderRadius: 12,
        }}
      />

      {/* Sparkle accents */}
      <View style={{ position: 'absolute', left: 28, top: 25 }}>
        <Icon name="close_rounded" size={10} color={AppColors.errorText} />
      </View>
      <View style={{ position: 'absolute', right: 35, bottom: 25 }}>
        <Icon name="close_rounded" size={10} color={AppColors.errorText} />
      </View>
      <View style={{ position: 'absolute', left: 50, top: 15 }}>
        <Icon name="star_rate_rounded" size={12} color={AppColors.errorText} />
      </View>

      {/* Central White Circle with Wifi-Off icon */}
      <View
        style={{
          position: 'absolute',
          width: 76,
          height: 76,
          borderRadius: 38,
          backgroundColor: Colors.white,
          borderWidth: 3,
          borderColor: AppColors.errorBg,
          alignItems: 'center',
          justifyContent: 'center',
          shadowColor: AppColors.error,
          shadowOpacity: 0.12,
          shadowRadius: 7.5,
          shadowOffset: { width: 0, height: 0 },
          elevation: 4,
        }}
      >
        <Icon name="wifi_off_rounded" size={38} color={AppColors.error} />
      </View>
    </View>
  );
}
