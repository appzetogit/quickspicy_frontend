import React from 'react';
import { Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useProviderRef, useWatch } from '../../../core/state/riverpod';
import { Icon } from '../../../ui/Icon';
import { Text } from '../../../ui/Text';
import { showModalBottomSheet } from '../../../ui/overlay';
import { AppColors, Colors, usePalette } from '../../branding/app_colors';
import { hiddenRestaurantsProvider } from '../viewmodels/hidden_restaurants';

/**
 * Account › Hidden restaurants: the only way back for a restaurant hidden
 * from its info page, since it no longer appears anywhere to unhide it from.
 */
export function HiddenRestaurantsSheet() {
  const palette = usePalette();
  const ref = useProviderRef();
  const hidden = useWatch(hiddenRestaurantsProvider);
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const entries = Object.entries(hidden);

  return (
    // Sheet surface: context.bg(Colors.white), top radius 24, SafeArea.
    <View
      style={{
        backgroundColor: palette.bg(Colors.white),
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
        paddingBottom: insets.bottom,
      }}
    >
      <View style={{ maxHeight: height * 0.7 }}>
        <View style={{ paddingLeft: 20, paddingRight: 20, paddingTop: 20, paddingBottom: 12, flexShrink: 1 }}>
          <Text style={{ fontSize: 18, fontWeight: '900', color: palette.fg('#0F172A') }}>Hidden restaurants</Text>
          <View style={{ height: 4 }} />
          <Text style={{ fontSize: 13, color: palette.fg('#64748B') }}>
            {"These don't appear on Home, in search or in restaurant lists."}
          </Text>
          <View style={{ height: 12 }} />
          {entries.length === 0 ? (
            <View style={{ paddingVertical: 24, alignItems: 'center' }}>
              <Text style={{ color: palette.fg('#64748B') }}>No hidden restaurants</Text>
            </View>
          ) : (
            <ScrollView style={{ flexShrink: 1 }}>
              {entries.map(([key, value]) => (
                // ListTile(contentPadding: zero)
                <View key={key} style={{ flexDirection: 'row', alignItems: 'center', minHeight: 56 }}>
                  <Icon name="visibility_off_outlined" color={palette.fg('#64748B')} size={24} />
                  <View style={{ width: 16 }} />
                  <Text style={{ flex: 1, fontSize: 16, fontWeight: '700' }} numberOfLines={1}>
                    {value.length === 0 ? 'Restaurant' : value}
                  </Text>
                  <Pressable
                    onPress={() => void ref.read(hiddenRestaurantsProvider.notifier).unhide(key)}
                    style={{ paddingHorizontal: 12, minHeight: 40, justifyContent: 'center' }}
                  >
                    <Text style={{ color: AppColors.primary, fontWeight: '800' }}>Unhide</Text>
                  </Pressable>
                </View>
              ))}
            </ScrollView>
          )}
        </View>
      </View>
    </View>
  );
}

HiddenRestaurantsSheet.show = (): Promise<void> =>
  showModalBottomSheet<void>({
    isScrollControlled: true,
    // The surface is painted by the sheet itself so it follows the theme.
    backgroundColor: 'transparent',
    borderRadius: 24,
    builder: () => <HiddenRestaurantsSheet />,
  }).then(() => undefined);
