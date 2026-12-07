import React from 'react';
import { ActivityIndicator, Pressable, ScrollView, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { router } from '../../../../ui/router';
import { showSnackBar } from '../../../../ui/overlay';
import { useProviderRef, useWatch } from '../../../../core/state/riverpod';
import { useAppTheme } from '../../../../presentation/branding/app_theme';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { AppColors } from '../../../../config/theme/app_colors';
import { ApiException } from '../../../../core/network/api_exception';
import { confirmGoOffline } from '../../../../core/widgets/confirm_go_offline';
import { restaurantProfileControllerProvider } from '../../../restaurant_profile/presentation/controllers/restaurant_profile_controller';

export function RestaurantStatusScreen() {
  const ref = useProviderRef();
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const restaurantAsync = useWatch(restaurantProfileControllerProvider);
  const onSurface = theme.colorScheme.onSurface;
  const muted = withAlpha(onSurface, 0.6);

  return (
    <View style={{ flex: 1, backgroundColor: theme.scaffoldBackgroundColor }}>
      {/* AppBar */}
      <View style={{ paddingTop: insets.top, backgroundColor: theme.scaffoldBackgroundColor }}>
        <View style={{ height: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4 }}>
          <Pressable
            onPress={() => router.pop()}
            style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name="arrow_back" color={onSurface} />
          </Pressable>
          <View style={{ width: 12 }} />
          <View>
            <Text style={{ ...theme.textTheme.titleLarge, fontWeight: '700', fontSize: 18 }}>Restaurant status</Text>
            <Text style={{ ...theme.textTheme.bodyMedium, color: muted, fontSize: 13 }}>
              You are mapped to 1 restaurant
            </Text>
          </View>
        </View>
      </View>
      {restaurantAsync.when({
        loading: () => (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <ActivityIndicator color={theme.colorScheme.primary} />
          </View>
        ),
        error: (error) => (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <Text>{error instanceof ApiException ? error.message : 'Failed to load restaurant status.'}</Text>
          </View>
        ),
        data: (restaurant) => (
          <ScrollView style={{ flex: 1 }}>
            <View style={{ padding: 16 }}>
              <View
                style={{
                  backgroundColor: theme.cardColor,
                  borderRadius: 16,
                  padding: 20,
                  shadowColor: Colors.black,
                  shadowOpacity: 0.05,
                  shadowRadius: 5,
                  shadowOffset: { width: 0, height: 4 },
                  elevation: 2,
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ ...theme.textTheme.titleMedium, fontWeight: '700', fontSize: 18 }}>
                      {restaurant.restaurantName}
                    </Text>
                    <View style={{ height: 4 }} />
                    <Text style={{ ...theme.textTheme.bodySmall, color: muted, fontSize: 13 }}>
                      {`ID: ${restaurant.displayCode} • ${restaurant.city}`}
                    </Text>
                  </View>
                </View>
                <View style={{ height: 24 }} />
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <View>
                    <Text style={{ ...theme.textTheme.titleMedium, fontWeight: '700', fontSize: 16 }}>
                      Delivery status
                    </Text>
                    <View style={{ height: 4 }} />
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                      <View
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: 4,
                          backgroundColor: restaurant.isAcceptingOrders ? Colors.green : Colors.red,
                        }}
                      />
                      <View style={{ width: 6 }} />
                      <Text style={{ ...theme.textTheme.bodySmall, color: muted, fontSize: 13 }}>
                        {restaurant.isAcceptingOrders ? 'Receiving orders' : 'Not receiving orders'}
                      </Text>
                    </View>
                  </View>
                  <Switch
                    value={restaurant.isAcceptingOrders}
                    thumbColor={restaurant.isAcceptingOrders ? theme.colorScheme.surface : undefined}
                    trackColor={{ true: theme.colorScheme.primary }}
                    onValueChange={async (value) => {
                      if (!value && !(await confirmGoOffline())) return;
                      try {
                        await ref.read(restaurantProfileControllerProvider.notifier).updateAvailability(value);
                      } catch (e) {
                        const message = e instanceof ApiException ? e.message : 'Failed to update. Please try again.';
                        showSnackBar({ message, backgroundColor: AppColors.error });
                      }
                    }}
                  />
                </View>
                <View style={{ height: 24 }} />
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ ...theme.textTheme.bodyMedium, fontWeight: '700', fontSize: 14 }}>Weekly schedule</Text>
                  <Pressable onPress={() => void router.push('/outlet-timings')}>
                    <Text
                      style={{
                        ...theme.textTheme.bodyMedium,
                        color: theme.colorScheme.primary,
                        fontWeight: '700',
                        fontSize: 14,
                      }}
                    >
                      Details {'>'}
                    </Text>
                  </Pressable>
                </View>
              </View>
            </View>
          </ScrollView>
        ),
      })}
    </View>
  );
}
