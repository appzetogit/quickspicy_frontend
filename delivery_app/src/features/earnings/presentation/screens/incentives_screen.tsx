import React, { useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { h, sp, w } from '../../../../ui/screen_util';
import { router } from '../../../../ui/router';
import { useProviderRef, useWatch } from '../../../../core/state/riverpod';
import { AppColors, useAppPalette } from '../../../../core/theme/app_colors';
import { earningAddonsProvider } from '../../../wallet/application/earning_addons_controller';
import { IncentiveCard } from './earnings_screen';

/**
 * Profile → Incentives. Used to open the whole Earnings page, where the
 * offers sit at the very bottom (and vanish when there are none). Lists every
 * live offer from GET /food/delivery/earning-addons/active.
 */
export function IncentivesScreen() {
  const insets = useSafeAreaInsets();
  const ref = useProviderRef();
  const c = useAppPalette();
  const addons = useWatch(earningAddonsProvider);
  const [refreshing, setRefreshing] = useState(false);
  const list = addons.value ?? [];

  const refresh = async () => {
    setRefreshing(true);
    await ref.read(earningAddonsProvider.notifier).refresh();
    setRefreshing(false);
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <View style={{ paddingTop: insets.top, backgroundColor: c.background }}>
        <View style={{ height: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4 }}>
          <Pressable
            onPress={() => router.pop()}
            hitSlop={8}
            style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name="arrow_back" size={24} color={c.textPrimary} />
          </Pressable>
          <Text style={{ marginLeft: 12, color: c.textPrimary, fontSize: 18, fontWeight: '800' }}>Incentives</Text>
        </View>
      </View>
      {addons.isLoading && addons.value == null ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={AppColors.primary} size="large" />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: w(16), paddingBottom: w(16) + insets.bottom, flexGrow: 1 }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void refresh()}
              colors={[AppColors.primary]}
              tintColor={AppColors.primary}
            />
          }
        >
          {list.length === 0 ? (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: w(24) }}>
              <Icon name="percent_rounded" color={c.textSecondary} size={sp(40)} />
              <View style={{ height: h(10) }} />
              <Text style={{ fontWeight: '800', fontSize: sp(15), color: c.textPrimary }}>No active incentives</Text>
              <View style={{ height: h(4) }} />
              <Text style={{ fontSize: sp(12), color: c.textSecondary, textAlign: 'center' }}>
                New offers and their progress appear here as soon as they go live.
              </Text>
            </View>
          ) : (
            list.map((a, i) => (
              <React.Fragment key={a.id || i}>
                <IncentiveCard a={a} />
                <View style={{ height: h(10) }} />
              </React.Fragment>
            ))
          )}
        </ScrollView>
      )}
    </View>
  );
}
