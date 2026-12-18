/**
 * Port of out_of_zone_view.dart — full-screen "Out of our zones" presentation:
 * - 3D radar map illustration with "out of coverage" pin
 * - Two-tone bold headline and subtitle
 * - Red-bordered "Service not available" warning card
 * - App brand teal "Change delivery address" primary action button
 * - Secondary storefront guidance card
 * - Bottom city skyline & curved road decoration
 */
import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Image } from 'expo-image';
import { Haptics } from '../../../core/utils/haptics';
import { AddressPickerSheet } from '../../address/widgets/address_picker_sheet';
import { AppColors, Colors, withAlpha } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import { zoneViewModelProvider } from '../viewmodels/zone_viewmodel';
import { useWatch } from '../../../core/state/riverpod';
import { Text } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';

export function OutOfZoneView() {
  const isDark = useAppTheme().isDark;
  const zone = useWatch(zoneViewModelProvider).value;
  // No invented city: name the zone only when the server gave one.
  const zoneName = zone?.name != null && zone.name.trim().length > 0 ? zone.name.trim() : null;

  return (
    // ClampingScrollPhysics: no overscroll bounce.
    <ScrollView bounces={false} overScrollMode="never" contentContainerStyle={{ flexGrow: 1 }}>
      <View style={{ flexGrow: 1, alignItems: 'center' }}>
        <View style={{ height: 8 }} />

        {/* 1. Top 3D Map Illustration */}
        <View style={{ paddingHorizontal: 16, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' }}>
          {isDark && (
            <View
              style={{
                position: 'absolute',
                width: 170,
                height: 170,
                borderRadius: 85,
                backgroundColor: withAlpha('#DC2626', 0.08),
              }}
            />
          )}
          <Image
            source={require('../../../../assets/images/out_of_zone_map.webp')}
            style={{ height: 215, width: '100%' }}
            contentFit="contain"
          />
        </View>

        <View style={{ height: 12 }} />

        {/* 2. Headline: "Sorry, you are out of our zones." */}
        <View style={{ paddingHorizontal: 24 }}>
          <Text
            style={{
              textAlign: 'center',
              fontSize: 27,
              fontWeight: '900',
              lineHeight: 27 * 1.2,
              letterSpacing: -0.4,
              color: isDark ? Colors.white : '#1E293B',
            }}
          >
            {'Sorry, you are\n'}
            <Text style={{ fontSize: 27, letterSpacing: -0.4, color: '#DC2626', fontWeight: '900' }}>
              out of our zones.
            </Text>
          </Text>
        </View>

        <View style={{ height: 8 }} />

        {/* 3. Subtitle: the served zone when known, else a plain "not here yet". */}
        <View style={{ paddingHorizontal: 24 }}>
          <Text
            style={{
              textAlign: 'center',
              fontSize: 14.5,
              lineHeight: 14.5 * 1.35,
              fontWeight: '500',
              color: isDark ? '#94A3B8' : '#64748B',
            }}
          >
            {zoneName == null ? (
              "We don't deliver to this location yet."
            ) : (
              <>
                {'We currently serve only in\n'}
                <Text style={{ fontSize: 14.5, fontWeight: '800', color: isDark ? Colors.white : '#1E293B' }}>
                  {`${zoneName} and nearby.`}
                </Text>
              </>
            )}
          </Text>
        </View>

        <View style={{ height: 22 }} />

        {/* 4. Card 1: "Service not available" Warning Box */}
        <View
          style={{
            alignSelf: 'stretch',
            marginHorizontal: 20,
            paddingHorizontal: 16,
            paddingVertical: 14,
            backgroundColor: isDark ? '#281414' : '#FFF5F5',
            borderRadius: 18,
            borderWidth: 1.3,
            borderColor: isDark ? '#7F1D1D' : '#FECACA',
            flexDirection: 'row',
            alignItems: 'center',
          }}
        >
          <View
            style={{
              width: 48,
              height: 48,
              borderRadius: 24,
              backgroundColor: isDark ? '#451A1A' : '#FFE4E6',
              borderWidth: 1.2,
              borderColor: isDark ? '#991B1B' : '#FDA4AF',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="location_on_rounded" size={26} color="#DC2626" />
            <View style={{ position: 'absolute', top: 12, left: 0, right: 0, alignItems: 'center' }}>
              <Icon name="close_rounded" size={11} color={Colors.white} />
            </View>
          </View>
          <View style={{ width: 14 }} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 15, fontWeight: '800', color: '#DC2626' }}>Service not available</Text>
            <View style={{ height: 3 }} />
            <Text
              style={{
                fontSize: 12.5,
                lineHeight: 12.5 * 1.32,
                fontWeight: '500',
                color: isDark ? '#CBD5E1' : '#475569',
              }}
            >
              {zoneName == null ? 'No restaurant delivers to this address right now.' : `We currently serve only in\n${zoneName} and nearby areas.`}
            </Text>
          </View>
        </View>

        <View style={{ height: 14 }} />

        {/* 5. Primary Button: "Change delivery address >" (App Brand Teal) */}
        <Pressable
          onPress={() => {
            Haptics.light();
            void AddressPickerSheet.show();
          }}
          style={{
            alignSelf: 'stretch',
            marginHorizontal: 20,
            height: 52,
            backgroundColor: AppColors.primary,
            borderRadius: 16,
            paddingHorizontal: 18,
            flexDirection: 'row',
            alignItems: 'center',
          }}
        >
          <Icon name="edit_location_alt_rounded" color={Colors.white} size={22} />
          <View style={{ width: 10 }} />
          <Text style={{ flex: 1, color: Colors.white, fontSize: 15.5, fontWeight: '800', letterSpacing: 0.1 }}>
            Change delivery address
          </Text>
          <Icon name="chevron_right_rounded" color={Colors.white} size={24} />
        </Pressable>

        <View style={{ height: 14 }} />

        {/* 6. Card 2: Guidance info box with storefront icon */}
        <View
          style={{
            alignSelf: 'stretch',
            marginHorizontal: 20,
            paddingHorizontal: 16,
            paddingVertical: 14,
            backgroundColor: isDark ? '#1E293B' : '#F8FAFC',
            borderRadius: 16,
            borderWidth: 1.2,
            borderColor: isDark ? '#334155' : '#E2E8F0',
            flexDirection: 'row',
            alignItems: 'center',
          }}
        >
          <Icon name="storefront_rounded" size={24} color={isDark ? '#94A3B8' : '#475569'} />
          <View
            style={{
              width: 1.2,
              height: 28,
              marginHorizontal: 14,
              backgroundColor: isDark ? '#334155' : '#CBD5E1',
            }}
          />
          <Text
            style={{
              flex: 1,
              fontSize: 12.5,
              fontWeight: '600',
              lineHeight: 12.5 * 1.35,
              color: isDark ? '#94A3B8' : '#475569',
            }}
          >
            {zoneName == null ? 'Pick another address to see restaurants.' : `Pick an address in ${zoneName} or nearby to see restaurants.`}
          </Text>
        </View>

        {/* Flexible spacer to pin bottom decoration on tall screens */}
        <View style={{ flex: 1 }} />
        <View style={{ height: 16 }} />

        {/* 7. Bottom City Skyline & Curved Road Decoration */}
        <Image
          source={require('../../../../assets/images/out_of_zone_bottom.webp')}
          style={{ width: '100%', height: 115, opacity: isDark ? 0.65 : 1.0 }}
          contentFit="cover"
        />
      </View>
    </ScrollView>
  );
}
