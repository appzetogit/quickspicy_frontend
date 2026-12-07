import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../../ui/Text';
import { Icon } from '../../ui/Icon';
import { router } from '../../ui/router';
import { useOverlayClose } from '../../ui/overlay';
import { useProviderRef, useWatch } from '../state/riverpod';
import { useAppTheme } from '../../presentation/branding/app_theme';
import { Colors } from '../../presentation/branding/app_colors';
import { AppColors } from '../../config/theme/app_colors';
import { authControllerProvider } from '../../features/auth/presentation/controllers/auth_controller';
import { restaurantProfileControllerProvider } from '../../features/restaurant_profile/presentation/controllers/restaurant_profile_controller';

/**
 * Drawer body (304 wide, like Material's Drawer). RN: no drawer navigator is
 * installed — open it with `showDialog`/`insertOverlay`; `Navigator.pop`
 * (close the drawer) maps to the overlay's close.
 */
export function AppDrawer() {
  const ref = useProviderRef();
  const restaurant = useWatch(restaurantProfileControllerProvider).value;
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const pop = useOverlayClose();

  const hasImage = (restaurant?.profileImage.length ?? 0) > 0;

  return (
    <View style={{ width: 304, height: '100%', backgroundColor: theme.canvasColor }}>
      {/* UserAccountsDrawerHeader */}
      <View
        style={{
          backgroundColor: AppColors.primary, // was 0xFF5B3B68 (old brand accent)
          paddingTop: insets.top + 16,
          paddingHorizontal: 16,
          paddingBottom: 8,
          marginBottom: 8,
        }}
      >
        <View
          style={{
            width: 72,
            height: 72,
            borderRadius: 36,
            backgroundColor: Colors.white,
            overflow: 'hidden',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {hasImage ? (
            <Image
              source={{ uri: restaurant!.profileImage }}
              style={{ width: 72, height: 72 }}
              contentFit="cover"
              cachePolicy="memory-disk"
            />
          ) : restaurant?.profileImage.length === 0 ? (
            <Icon name="storefront" size={40} color={Colors.grey} />
          ) : null}
        </View>
        <View style={{ height: 16 }} />
        <Text style={{ color: Colors.white, fontWeight: '700', fontSize: 16 }}>
          {restaurant?.restaurantName ?? 'Restaurant Name'}
        </Text>
        <Text style={{ color: Colors.white }}>
          {restaurant?.primaryContactNumber ?? restaurant?.ownerPhone ?? ''}
        </Text>
      </View>
      <ScrollView style={{ flex: 1 }}>
        <DrawerItem
          icon="receipt_long"
          title="Orders"
          onTap={() => {
            pop();
            router.go('/orders');
          }}
        />
        <DrawerItem
          icon="inventory_2"
          title="Inventory"
          onTap={() => {
            pop();
            router.go('/inventory');
          }}
        />
        <DrawerItem
          icon="account_balance_wallet"
          title="Payouts"
          onTap={() => {
            pop();
            router.go('/payouts');
          }}
        />
        <DrawerItem
          icon="explore"
          title="Explore"
          onTap={() => {
            pop();
            router.go('/explore');
          }}
        />
        {/* Divider(height: 32) */}
        <View style={{ height: 32, justifyContent: 'center' }}>
          <View style={{ height: 1, backgroundColor: theme.dividerColor }} />
        </View>
        <DrawerItem
          icon="person"
          title="Profile Settings"
          onTap={() => {
            pop();
            void router.push('/restaurant-status');
          }}
        />
      </ScrollView>
      <View style={{ height: 1, backgroundColor: theme.dividerColor }} />
      <View style={{ paddingBottom: 16 + insets.bottom, paddingTop: 8 }}>
        <DrawerItem
          icon="logout"
          title="Logout"
          iconColor={Colors.red}
          textColor={Colors.red}
          onTap={() => {
            pop();
            void ref.read(authControllerProvider.notifier).logout();
          }}
        />
      </View>
    </View>
  );
}

function DrawerItem({
  icon,
  title,
  onTap,
  iconColor,
  textColor,
}: {
  icon: string;
  title: string;
  onTap: () => void;
  iconColor?: string;
  textColor?: string;
}) {
  const theme = useAppTheme();
  return (
    <Pressable
      onPress={onTap}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        minHeight: 56,
        paddingHorizontal: 16,
        backgroundColor: pressed ? theme.dividerColor : 'transparent',
      })}
    >
      <Icon name={icon} color={iconColor ?? theme.colorScheme.onSurface} />
      <View style={{ width: 16 }} />
      <Text style={{ color: textColor ?? theme.textTheme.bodyLarge.color, fontWeight: '500', fontSize: 16 }}>
        {title}
      </Text>
    </Pressable>
  );
}
