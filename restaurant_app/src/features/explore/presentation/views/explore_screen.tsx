import React from 'react';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppColors } from '../../../../config/theme/app_colors';
import { themeModeProvider } from '../../../../config/theme/theme_mode_provider';
import { useProviderRef, useWatch } from '../../../../core/state/riverpod';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { useAppTheme, type AppThemeData } from '../../../../presentation/branding/app_theme';
import type { ThemeMode } from '../../../../presentation/branding/theme_provider';
import { Icon } from '../../../../ui/Icon';
import { showDialog, showModalBottomSheet } from '../../../../ui/overlay';
import { router } from '../../../../ui/router';
import { Text } from '../../../../ui/Text';
import { authControllerProvider } from '../../../auth/presentation/controllers/auth_controller';
import { restaurantProfileControllerProvider } from '../../../restaurant_profile/presentation/controllers/restaurant_profile_controller';
import { useFloatingNavClearance } from '../../../../core/widgets/floating_nav_clearance';

const IMAGES: Record<string, number> = {
  'assets/images/menu.webp': require('../../../../../assets/images/menu.webp'),
  'assets/images/offer.webp': require('../../../../../assets/images/offer.webp'),
  'assets/images/delivery_setting.webp': require('../../../../../assets/images/delivery_setting.webp'),
};
const SHOPMAN = require('../../../../../assets/images/shop_man.webp');

// Material shades used by the Flutter screen.
const GREEN_50 = '#E8F5E9';
const GREEN_600 = '#43A047';
const GREEN_700 = '#388E3C';
const BLUE_50 = '#E3F2FD';
const BLUE_600 = '#1E88E5';
const PINK_50 = '#FCE4EC';
const PINK_400 = '#EC407A';

export function ExploreScreen() {
  // The floating nav overlays this screen; keeps the last row reachable.
  const navClearance = useFloatingNavClearance();
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const cardWidth = (count: number) => (screenWidth - 32 - 16 * (count - 1)) / count;
  const w3 = cardWidth(3);

  return (
    <View style={{ flex: 1, backgroundColor: theme.scaffoldBackgroundColor }}>
      <AppBar theme={theme} topInset={insets.top} />
      <View style={{ flex: 1 }}>
        <BackgroundDecoration />
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: navClearance }}>
          <HeaderCard />
          <View style={{ height: 32 }} />
          <SectionTitle theme={theme} title="MANAGE OUTLET" />
          <View style={{ height: 16 }} />
          <View style={wrap}>
            <VerticalCard
              theme={theme}
              title="Outlet info"
              subtitle={'View and edit outlet\ninformation'}
              icon="info"
              width={w3}
              onTap={() => void router.push('/outlet-info')}
            />
            <VerticalCard
              theme={theme}
              title="Outlet timings"
              subtitle={'Manage your outlet\nopening hours'}
              icon="access_time_filled"
              width={w3}
              onTap={() => void router.push('/outlet-timings')}
            />
            <VerticalCard
              theme={theme}
              title="Menu categories"
              subtitle={'Add & manage\nmenu categories'}
              imageAsset="assets/images/menu.webp"
              width={w3}
              onTap={() => void router.push('/menu-categories')}
            />
            <VerticalCard
              theme={theme}
              title="Offers & Coupons"
              subtitle={'Create & manage offers\nand coupons'}
              imageAsset="assets/images/offer.webp"
              iconBgColor={AppColors.primarySurface}
              width={w3 * 1.6}
              onTap={() => void router.push('/offers')}
            />
          </View>
          <View style={{ height: 32 }} />
          <SectionTitle theme={theme} title="SETTINGS" />
          <View style={{ height: 16 }} />
          <View style={wrap}>
            <VerticalCard
              theme={theme}
              title="Delivery settings"
              subtitle={'Manage delivery\npreferences'}
              imageAsset="assets/images/delivery_setting.webp"
              iconBgColor={GREEN_50}
              iconColor={GREEN_600}
              width={w3}
              onTap={() => void router.push('/delivery-settings')}
            />
            <VerticalCard
              theme={theme}
              title="Appearance"
              subtitle={'Theme settings\nLight & Dark'}
              icon="palette_outlined"
              // RN: Flutter used Colors.teal (the old brand hue); brand tint per the guide.
              iconBgColor={AppColors.primarySurface}
              iconColor={AppColors.primary}
              width={w3}
              onTap={() => showAppearanceSheet(theme)}
            />
          </View>
          <View style={{ height: 32 }} />
          <SectionTitle theme={theme} title="ORDERS" />
          <View style={{ height: 16 }} />
          <View style={wrap}>
            <VerticalCard
              theme={theme}
              title="Order history"
              subtitle="View past orders"
              icon="assignment"
              iconColor={AppColors.primary}
              iconBgColor={AppColors.primarySurface}
              width={w3}
              onTap={() => void router.push('/order-history')}
            />
            <VerticalCard
              theme={theme}
              title="Complaints"
              subtitle="Manage issues"
              icon="chat_bubble"
              iconColor={BLUE_600}
              iconBgColor={BLUE_50}
              width={w3}
              onTap={() => void router.push('/complaints')}
            />
            <VerticalCard
              theme={theme}
              title="Reviews"
              subtitle="Customer reviews"
              icon="star"
              iconColor={PINK_400}
              iconBgColor={PINK_50}
              width={w3}
              onTap={() => void router.push('/complaints', 'reviews')}
            />
          </View>
          <View style={{ height: 32 }} />
          <SectionTitle theme={theme} title="HELP" />
          <View style={{ height: 16 }} />
          <View style={wrap}>
            <VerticalCard
              theme={theme}
              title="Support"
              subtitle="Get help and support"
              icon="support"
              width={w3}
              onTap={() => void router.push('/support')}
            />
            <VerticalCard
              theme={theme}
              title="Feedback"
              subtitle="Share your feedback"
              icon="edit_note"
              width={w3}
              onTap={() => void router.push('/feedback')}
            />
          </View>
          <View style={{ height: 32 }} />
          <SectionTitle theme={theme} title="FINANCE" />
          <View style={{ height: 16 }} />
          <View style={wrap}>
            <VerticalCard
              theme={theme}
              title="Payout"
              subtitle="View payout details"
              icon="currency_rupee"
              width={w3}
              onTap={() => void router.push('/payouts', 'payouts')}
            />
            <VerticalCard
              theme={theme}
              title="Invoices"
              subtitle="View your invoices"
              icon="receipt_long"
              width={w3}
              onTap={() => void router.push('/payouts', 'invoices')}
            />
            <VerticalCard
              theme={theme}
              title="Bank details"
              subtitle="Manage bank details"
              icon="account_balance"
              width={w3}
              onTap={() => void router.push('/bank-details')}
            />
            <VerticalCard
              theme={theme}
              title="Subscription"
              subtitle="Plan, dues & bills"
              icon="workspace_premium_outlined"
              width={w3}
              onTap={() => void router.push('/subscription')}
            />
          </View>
          <View style={{ height: 32 }} />
          <LogoutCard theme={theme} />
          <View style={{ height: 100 }} />
          {/* padding for bottom nav */}
        </ScrollView>
      </View>
    </View>
  );
}

const wrap = { flexDirection: 'row', flexWrap: 'wrap', gap: 16 } as const;

function showAppearanceSheet(theme: AppThemeData) {
  void showModalBottomSheet({
    backgroundColor: theme.colorScheme.surface,
    borderRadius: 20,
    builder: (close) => <AppearanceSheet close={() => close()} />,
  });
}

function AppearanceSheet({ close }: { close: () => void }) {
  const currentMode = useWatch(themeModeProvider);
  const insets = useSafeAreaInsets();
  return (
    <View style={{ paddingVertical: 20, paddingHorizontal: 16, paddingBottom: 20 + insets.bottom }}>
      <Text style={{ fontSize: 18, fontWeight: '700' }}>Appearance</Text>
      <View style={{ height: 16 }} />
      <AppearanceOption close={close} title="System Default" icon="brightness_auto" value="system" groupValue={currentMode} />
      <AppearanceOption close={close} title="Light" icon="light_mode" value="light" groupValue={currentMode} />
      <AppearanceOption close={close} title="Dark" icon="dark_mode" value="dark" groupValue={currentMode} />
    </View>
  );
}

function AppearanceOption({
  close,
  title,
  icon,
  value,
  groupValue,
}: {
  close: () => void;
  title: string;
  icon: string;
  value: ThemeMode;
  groupValue: ThemeMode;
}) {
  const ref = useProviderRef();
  const isSelected = value === groupValue;
  return (
    <Pressable
      onPress={() => {
        void ref.read(themeModeProvider.notifier).setThemeMode(value);
        close();
      }}
      style={{ flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: 16 }}
    >
      <Icon name={icon} color={isSelected ? AppColors.primary : Colors.grey} />
      <View style={{ width: 16 }} />
      <Text
        style={{
          flex: 1,
          fontSize: 16,
          fontWeight: isSelected ? '700' : '400',
          ...(isSelected ? { color: AppColors.primary } : {}),
        }}
      >
        {title}
      </Text>
      {isSelected ? (
        <Icon name="check_circle" color={AppColors.primary} />
      ) : (
        <Icon name="circle_outlined" color={Colors.grey} />
      )}
    </Pressable>
  );
}

function SquareAction({ theme, icon, onPress }: { theme: AppThemeData; icon: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        width: 44,
        height: 44,
        backgroundColor: theme.cardColor,
        borderRadius: 16,
        alignItems: 'center',
        justifyContent: 'center',
        shadowColor: theme.colorScheme.onSurface,
        shadowOpacity: 0.05,
        shadowRadius: 5,
        shadowOffset: { width: 0, height: 2 },
        elevation: 2,
      }}
    >
      <Icon name={icon} color={theme.colorScheme.onSurface} size={20} />
    </Pressable>
  );
}

function AppBar({ theme, topInset }: { theme: AppThemeData; topInset: number }) {
  return (
    <View style={{ paddingTop: topInset, backgroundColor: theme.scaffoldBackgroundColor }}>
      <View style={{ height: 56, flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ width: 70, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ marginLeft: 16 }}>
            <SquareAction
              theme={theme}
              icon="arrow_back"
              onPress={() => {
                if (router.canPop()) {
                  router.pop();
                } else {
                  router.go('/orders');
                }
              }}
            />
          </View>
        </View>
        <View style={{ flex: 1, paddingLeft: 16 }}>
          <Text numberOfLines={1} style={{ color: theme.colorScheme.onSurface, fontWeight: '700', fontSize: 22 }}>
            Explore
          </Text>
          <Text numberOfLines={1} style={{ color: withAlpha(theme.colorScheme.onSurface, 0.5), fontSize: 12 }}>
            Manage your outlet & grow your business
          </Text>
        </View>
        <SquareAction theme={theme} icon="search" onPress={() => void router.push('/order-history')} />
        <View style={{ width: 12 }} />
        <View style={{ paddingRight: 16 }}>
          <Pressable
            onPress={() => void router.push('/outlet-info')}
            style={{
              width: 44,
              height: 44,
              borderRadius: 22,
              backgroundColor: AppColors.primary,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="person" size={24} color={Colors.white} />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

function HeaderCard() {
  const restaurantAsync = useWatch(restaurantProfileControllerProvider);
  const restaurant = restaurantAsync.value;
  const [imageFailed, setImageFailed] = React.useState(false);
  const hasImage = restaurant != null && restaurant.profileImage.length > 0 && !imageFailed;

  return (
    <Pressable onPress={() => void router.push('/outlet-info')}>
      <LinearGradient
        colors={[AppColors.primarySurfaceStrong, AppColors.primarySurface]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ padding: 20, borderRadius: 24 }}
      >
        <View style={{ overflow: 'visible' }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
            <View
              style={{
                width: 60,
                height: 60,
                backgroundColor: AppColors.primary,
                borderRadius: 16,
                overflow: 'hidden',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {hasImage ? (
                <Image
                  source={{ uri: restaurant.profileImage }}
                  contentFit="cover"
                  cachePolicy="memory-disk"
                  style={{ width: 60, height: 60 }}
                  onError={() => setImageFailed(true)}
                />
              ) : (
                <Icon name="storefront" color={Colors.white} size={32} />
              )}
            </View>
            <View style={{ width: 16 }} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '700', fontSize: 20, color: Colors.black87 }}>
                {restaurant?.restaurantName ?? '—'}
              </Text>
              <View style={{ height: 6 }} />
              <View style={{ flexDirection: 'row' }}>
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingHorizontal: 8,
                    paddingVertical: 4,
                    backgroundColor: GREEN_50,
                    borderRadius: 12,
                  }}
                >
                  <Icon name="check_circle" color={GREEN_600} size={14} />
                  <View style={{ width: 4 }} />
                  <Text style={{ color: GREEN_700, fontSize: 12, fontWeight: '700' }}>Active</Text>
                </View>
                {restaurant != null && restaurant.rating > 0 ? (
                  <>
                    <View style={{ width: 8 }} />
                    <View
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        paddingHorizontal: 8,
                        paddingVertical: 4,
                        backgroundColor: AppColors.primarySurface,
                        borderRadius: 12,
                      }}
                    >
                      <Icon name="star" color={AppColors.primary} size={14} />
                      <View style={{ width: 4 }} />
                      <Text style={{ color: AppColors.primary, fontSize: 12, fontWeight: '700' }}>
                        {`${restaurant.rating.toFixed(1)} (${restaurant.totalRatings})`}
                      </Text>
                    </View>
                  </>
                ) : null}
              </View>
              <View style={{ height: 16 }} />
              <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
                <Icon name="location_on" color={AppColors.primary} size={16} />
                <View style={{ width: 4 }} />
                <Text style={{ flex: 1, flexShrink: 1, color: withAlpha(Colors.black, 0.7), fontSize: 12, lineHeight: 17 }}>
                  {restaurant != null && restaurant.fullAddress.length > 0 ? restaurant.fullAddress : 'Address not set yet'}
                </Text>
              </View>
            </View>
            <View style={{ width: 80 }} />
            {/* Space for image */}
          </View>
          <Image
            source={SHOPMAN}
            contentFit="contain"
            style={{ position: 'absolute', right: -20, bottom: -20, width: 130, height: 130 }}
          />
          <View
            style={{
              position: 'absolute',
              right: 0,
              top: 20,
              padding: 6,
              backgroundColor: Colors.white,
              borderRadius: 16,
            }}
          >
            <Icon name="chevron_right" size={20} color={Colors.black54} />
          </View>
          <View
            style={{
              position: 'absolute',
              right: 10,
              bottom: -50,
              width: 32, // 3 columns of dots
              flexDirection: 'row',
              flexWrap: 'wrap',
              gap: 8,
            }}
          >
            {Array.from({ length: 12 }, (_, i) => (
              <View
                key={i}
                style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: withAlpha(AppColors.primaryBorder, 0.5) }}
              />
            ))}
          </View>
        </View>
      </LinearGradient>
    </Pressable>
  );
}

function SectionTitle({ theme, title }: { theme: AppThemeData; title: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <View style={{ width: 4, height: 16, backgroundColor: AppColors.primary, borderRadius: 2 }} />
      <View style={{ width: 8 }} />
      <Text
        style={{
          color: theme.isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight,
          fontWeight: '700',
          fontSize: 13,
          letterSpacing: 0.5,
        }}
      >
        {title}
      </Text>
    </View>
  );
}

function VerticalCard({
  theme,
  title,
  subtitle,
  icon,
  imageAsset,
  width,
  iconBgColor,
  iconColor,
  onTap,
}: {
  theme: AppThemeData;
  title: string;
  subtitle: string;
  icon?: string;
  imageAsset?: string;
  width: number;
  iconBgColor?: string;
  iconColor?: string;
  onTap?: () => void;
}) {
  const onSurface = theme.colorScheme.onSurface;
  return (
    <Pressable
      onPress={onTap}
      style={{
        width,
        paddingHorizontal: 8,
        paddingVertical: 16,
        backgroundColor: theme.cardColor,
        borderRadius: 20,
        alignItems: 'center',
        shadowColor: onSurface,
        shadowOpacity: 0.03,
        shadowRadius: 5,
        shadowOffset: { width: 0, height: 4 },
        elevation: 1,
      }}
    >
      <View
        style={{
          width: 44,
          height: 44,
          borderRadius: 22,
          backgroundColor: iconBgColor ?? AppColors.primarySurface,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {imageAsset != null ? (
          <Image source={IMAGES[imageAsset]} contentFit="contain" style={{ width: 24, height: 24 }} />
        ) : (
          <Icon name={icon ?? 'help_outline'} color={iconColor ?? AppColors.primary} size={24} />
        )}
      </View>
      <View style={{ height: 12 }} />
      <Text style={{ textAlign: 'center', color: onSurface, fontWeight: '700', fontSize: 12, lineHeight: 14.4 }}>
        {title}
      </Text>
      <View style={{ height: 4 }} />
      <Text style={{ textAlign: 'center', color: withAlpha(onSurface, 0.5), fontSize: 9, lineHeight: 11.7 }}>
        {subtitle}
      </Text>
      <View style={{ height: 12 }} />
      <View
        style={{
          padding: 4,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: withAlpha(iconColor ?? AppColors.primary, 0.3),
        }}
      >
        <Icon name="chevron_right" size={14} color={iconColor ?? AppColors.primary} />
      </View>
    </Pressable>
  );
}

function LogoutCard({ theme }: { theme: AppThemeData }) {
  const ref = useProviderRef();
  return (
    <Pressable
      onPress={async () => {
        const confirmed = await showDialog<boolean>({
          builder: (close) => (
            <View>
              <Text style={{ fontSize: 24, fontWeight: '400', color: theme.colorScheme.onSurface }}>Logout?</Text>
              <View style={{ height: 16 }} />
              <Text style={{ fontSize: 14, color: theme.colorScheme.onSurface }}>
                You will need to verify your phone number again to log back in.
              </Text>
              <View style={{ height: 24 }} />
              <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8 }}>
                <Pressable onPress={() => close(false)} style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
                  <Text style={{ color: AppColors.primary, fontWeight: '500' }}>Cancel</Text>
                </Pressable>
                <Pressable onPress={() => close(true)} style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
                  <Text style={{ color: Colors.red, fontWeight: '500' }}>Logout</Text>
                </Pressable>
              </View>
            </View>
          ),
        });
        if (confirmed === true) {
          await ref.read(authControllerProvider.notifier).logout();
        }
      }}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 16,
        paddingVertical: 20,
        backgroundColor: theme.cardColor,
        borderRadius: 24,
        shadowColor: theme.colorScheme.onSurface,
        shadowOpacity: 0.02,
        shadowRadius: 4,
        shadowOffset: { width: 0, height: 2 },
        elevation: 1,
      }}
    >
      <View style={{ padding: 12, backgroundColor: withAlpha(Colors.red, 0.1), borderRadius: 16 }}>
        <Icon name="logout" color={Colors.red} />
      </View>
      <View style={{ width: 16 }} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: Colors.red, fontWeight: '700', fontSize: 16 }}>Logout</Text>
        <View style={{ height: 4 }} />
        <Text style={{ color: withAlpha(Colors.red, 0.7), fontSize: 13 }}>Tap to sign out from this device</Text>
      </View>
      <Icon name="arrow_forward_ios" color={withAlpha(Colors.red, 0.5)} size={16} />
    </Pressable>
  );
}

function BackgroundDecoration() {
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
      <View
        style={{
          position: 'absolute',
          top: 350,
          right: -100,
          width: 300,
          height: 300,
          borderRadius: 150,
          borderWidth: 1.5,
          borderColor: withAlpha(AppColors.primarySurfaceStrong, 0.4),
        }}
      />
      <View
        style={{
          position: 'absolute',
          top: 400,
          right: 20,
          width: 50,
          flexDirection: 'row',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        {Array.from({ length: 16 }, (_, i) => (
          <View
            key={i}
            style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: withAlpha(AppColors.primaryBorder, 0.4) }}
          />
        ))}
      </View>
    </View>
  );
}
