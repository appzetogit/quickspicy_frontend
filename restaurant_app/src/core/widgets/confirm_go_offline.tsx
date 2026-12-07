import React from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '../../ui/Text';
import { showDialog } from '../../ui/overlay';
import { AppColors } from '../../config/theme/app_colors';
import { Colors } from '../../presentation/branding/app_colors';

/// "Are you sure you want to go offline?" — the switch sits where a stray tap
/// hits it, and an accidental offline stops every new order until noticed.
/// True when the owner confirms.
export async function confirmGoOffline(): Promise<boolean> {
  const ok = await showDialog<boolean>({
    useDefaultContainer: false,
    builder: (close) => (
      <View style={{ backgroundColor: Colors.white, borderRadius: 28, marginHorizontal: 40, padding: 24, minWidth: 280 }}>
        <Text style={{ fontSize: 24, color: Colors.black87, fontWeight: '800' }}>Go offline?</Text>
        <View style={{ height: 16 }} />
        <Text style={{ color: Colors.black87 }}>
          Are you sure you want to go offline? Customers will not be able to order from your restaurant until you go
          online again.
        </Text>
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginTop: 24, gap: 8 }}>
          <Pressable onPress={() => close(false)} style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
            <Text style={{ color: AppColors.primary, fontWeight: '500' }}>Stay online</Text>
          </Pressable>
          <Pressable onPress={() => close(true)} style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
            <Text style={{ color: Colors.red, fontWeight: '700' }}>Go offline</Text>
          </Pressable>
        </View>
      </View>
    ),
  });
  return ok === true;
}
