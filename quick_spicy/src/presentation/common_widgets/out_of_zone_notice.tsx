import React from 'react';
import { View } from 'react-native';
import { Text } from '../../ui/Text';
import { Icon } from '../../ui/Icon';
import { Colors } from '../branding/app_colors';
import { useAppTheme } from '../branding/app_theme';

export interface OutOfZoneNoticeProps {
  zoneName?: string | null;
}

/**
 * The highlighted "out of our zones" message card — used on the address
 * screen and embedded contexts when a pin is outside serviceable coverage.
 */
export function OutOfZoneNotice({ zoneName }: OutOfZoneNoticeProps) {
  const isDark = useAppTheme().isDark;
  // No invented city: name the zone only when one was given.
  const zone = zoneName != null && zoneName.trim().length > 0 ? zoneName.trim() : null;

  return (
    <View
      style={{
        width: '100%',
        paddingHorizontal: 14,
        paddingVertical: 12,
        backgroundColor: isDark ? '#281414' : '#FFF5F5',
        borderRadius: 16,
        borderWidth: 1.3,
        borderColor: isDark ? '#7F1D1D' : '#FECACA',
        flexDirection: 'row',
        alignItems: 'center',
      }}
    >
      <View
        style={{
          width: 44,
          height: 44,
          borderRadius: 22,
          backgroundColor: isDark ? '#451A1A' : '#FFE4E6',
          borderWidth: 1.2,
          borderColor: isDark ? '#991B1B' : '#FDA4AF',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name="location_on_rounded" size={24} color="#DC2626" />
        <View style={{ position: 'absolute', top: 11, left: 0, right: 0, alignItems: 'center' }}>
          <Icon name="close_rounded" size={10} color={Colors.white} />
        </View>
      </View>
      <View style={{ width: 12 }} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 14, fontWeight: '800', color: '#DC2626' }}>Service not available</Text>
        <View style={{ height: 2 }} />
        <Text
          style={{
            fontSize: 12.5,
            lineHeight: 12.5 * 1.32,
            fontWeight: '500',
            color: isDark ? '#CBD5E1' : '#475569',
          }}
        >
          {zone == null ? "We don't deliver to this location yet." : `We currently serve only in ${zone} and nearby areas.`}
        </Text>
      </View>
    </View>
  );
}

OutOfZoneNotice.message = "Sorry, we don't deliver to this location yet.";
