import React from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { Text } from '../../ui/Text';
import { Icon } from '../../ui/Icon';
import { useOverlayClose } from '../../ui/overlay';
import { AppColors } from '../../config/theme/app_colors';
import { Colors } from '../../presentation/branding/app_colors';
import { BatteryOptimizationService } from '../services/battery_optimization_service';

/// One-time prompt asking the restaurant to whitelist the app from battery
/// optimization, so new-order alerts keep arriving after the app is killed or
/// backgrounded for a while — some OEMs (Xiaomi, Vivo, Oppo, ...) otherwise
/// block the app from starting up at all to show them.
/// Show with `showDialog({ useDefaultContainer: false, builder: () => <BatteryOptimizationDialog /> })`.
export function BatteryOptimizationDialog() {
  const pop = useOverlayClose();
  const { width } = useWindowDimensions();

  return (
    <View
      style={{
        width: Math.min(width - 56, 560),
        backgroundColor: Colors.white,
        borderRadius: 28,
        paddingTop: 24,
        paddingHorizontal: 20,
        paddingBottom: 24,
        alignItems: 'center',
      }}
    >
      <View
        style={{
          width: 64,
          height: 64,
          borderRadius: 32,
          backgroundColor: AppColors.primarySurfaceSoft,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name="notifications_active_rounded" size={32} color={AppColors.primary} />
      </View>
      <View style={{ height: 20 }} />
      <Text style={{ fontSize: 20, fontWeight: '800', color: Colors.black87, textAlign: 'center' }}>
        Don't miss new orders
      </Text>
      <View style={{ height: 8 }} />
      <Text
        style={{ fontSize: 14, color: Colors.black54, fontWeight: '500', lineHeight: 14 * 1.3, textAlign: 'center' }}
      >
        {'Some phones stop apps running in the background to save ' +
          'battery. Allow QuickSpicy Restaurant Partner to run in the background so ' +
          "you always get the new-order alert, even when the app isn't " +
          'open.'}
      </Text>
      <View style={{ height: 24 }} />
      <View style={{ flexDirection: 'row', alignSelf: 'stretch' }}>
        <Pressable
          onPress={() => pop()}
          style={{
            flex: 1,
            height: 50,
            borderRadius: 16,
            borderWidth: 1.5,
            borderColor: Colors.grey300,
            backgroundColor: Colors.white,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ color: Colors.black87, fontWeight: '700', fontSize: 15 }}>Not now</Text>
        </Pressable>
        <View style={{ width: 12 }} />
        <Pressable
          onPress={async () => {
            pop();
            await BatteryOptimizationService.requestIgnoreBatteryOptimizations();
            await BatteryOptimizationService.openAutostartSettings();
          }}
          style={{
            flex: 1,
            height: 50,
            borderRadius: 16,
            backgroundColor: AppColors.primary,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ color: Colors.white, fontWeight: '700', fontSize: 15 }}>Allow</Text>
        </Pressable>
      </View>
    </View>
  );
}
