/** Port of core/widgets/confirm_go_offline.dart. */
import React from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '../../ui/Text';
import { showDialog } from '../../ui/overlay';
import { Colors } from '../../presentation/branding/app_colors';
import { AppColors } from '../theme/app_colors';

/**
 * "Are you sure you want to go offline?" — the switch sits where a stray tap
 * hits it, and an accidental offline stops new orders until noticed.
 * True when the rider confirms.
 */
export async function confirmGoOffline(): Promise<boolean> {
  const ok = await showDialog<boolean>({
    useDefaultContainer: false,
    builder: (close) => (
      // AlertDialog (dialogTheme: radius 28, elevation 8) on a white background.
      <View
        style={{
          marginHorizontal: 40,
          backgroundColor: Colors.white,
          borderRadius: 28,
          paddingTop: 24,
          paddingHorizontal: 24,
          paddingBottom: 24,
          elevation: 8,
          shadowColor: '#000',
          shadowOpacity: 0.2,
          shadowRadius: 8,
          shadowOffset: { width: 0, height: 4 },
        }}
      >
        <Text style={{ color: Colors.black87, fontSize: 20, fontWeight: '800', marginBottom: 16 }}>Go offline?</Text>
        <Text style={{ color: Colors.black87, fontSize: 14, lineHeight: 14 * 1.4 }}>
          Are you sure you want to go offline? You will not get new orders until you go online again.
        </Text>
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginTop: 24 }}>
          <Pressable onPress={() => close(false)} style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
            <Text style={{ color: AppColors.primaryDark, fontWeight: '700' }}>Stay online</Text>
          </Pressable>
          <Pressable onPress={() => close(true)} style={{ paddingHorizontal: 12, paddingVertical: 10, marginLeft: 8 }}>
            <Text style={{ color: '#F44336', fontWeight: '700' }}>Go offline</Text>
          </Pressable>
        </View>
      </View>
    ),
  });
  return ok === true;
}
