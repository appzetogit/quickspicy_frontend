import { showConfirmDialog } from '../common_widgets/exit_confirmation_dialog';
import { businessSettingsProvider } from '../cms/viewmodels/business_settings_provider';
import { AppRefreshIndicator } from '../common_widgets/app_refresh_indicator';
import { themeProvider, type ThemeMode } from '../branding/theme_provider';
import { hiddenRestaurantsProvider } from '../restaurant/viewmodels/hidden_restaurants';
import { HiddenRestaurantsSheet } from '../restaurant/widgets/hidden_restaurants_sheet';
import React, { useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  Pressable,
  Share,
  Switch,
  ScrollView,
  View,
  useWindowDimensions,
  type TextInput as RNTextInput,
  type ViewStyle,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Haptics } from '../../core/utils/haptics';
import { authViewModelProvider } from '../auth/viewmodels/auth_viewmodel';
import { AppColors, Colors, usePalette, withAlpha } from '../branding/app_colors';
import { useAppTheme } from '../branding/app_theme';
import type { UserModel } from '../../data/models/user_model';
import { AppSnackbar } from '../common_widgets/app_snackbar';
import { ImageCategory, SmartImage } from '../common_widgets/smart_image';
import { ordersViewModelProvider } from '../orders/viewmodels/orders_viewmodel';
import { favoritesViewModelProvider } from '../favorites/viewmodels/favorites_viewmodel';
import { referralDetailsProvider } from '../referral/viewmodels/referral_viewmodel';
import { addressViewModelProvider } from '../address/viewmodels/address_viewmodel';
import { WalletStatus } from '../wallet/viewmodels/wallet_state';
import { walletViewModelProvider } from '../wallet/viewmodels/wallet_viewmodel';
import { RouteNames } from '../navigation/route_names';
import { Text, TextInput } from '../../ui/Text';
import { Icon } from '../../ui/Icon';
import { router } from '../../ui/router';
import { showDialog, showModalBottomSheet } from '../../ui/overlay';
import { useProviderRef, useWatch } from '../../core/state/riverpod';
import { vegFilterProvider } from '../home/viewmodels/veg_filter_provider';
import { offersProvider } from '../offers/viewmodels/offers_viewmodel';

/** Flutter BoxShadow(black @ opacity, blurRadius, offset(0, dy)). */
function boxShadow(opacity: number, blur: number, dy: number, color = '#000000'): ViewStyle {
  return {
    shadowColor: color,
    shadowOpacity: opacity,
    shadowRadius: blur / 2,
    shadowOffset: { width: 0, height: dy },
    elevation: Math.max(1, Math.round(blur / 4)),
  };
}

function themeLabel(mode: ThemeMode): string {
  switch (mode) {
    case 'light':
      return 'Light';
    case 'dark':
      return 'Dark';
    case 'system':
    default:
      return 'Match device';
  }
}

/// Real wallet balance, or an em dash until it loads.
function useWalletBalanceLabel(): string {
  const w = useWatch(walletViewModelProvider);
  if (w.status !== WalletStatus.success) return '—';
  return `₹${w.wallet.balance.toFixed(0)}`;
}

interface AccountItem {
  icon: string;
  title: string;
  badge: string | null;
  route?: string;
  onTap?: () => void;
}

export function ProfileScreen() {
  const theme = useAppTheme();
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const ref = useProviderRef();
  const isDark = theme.isDark;
  const primary = AppColors.primary;

  /// Signed-in customer, or null when the session has gone.
  const user: UserModel | null = useWatch(authViewModelProvider).value ?? null;
  const walletBalanceLabel = useWalletBalanceLabel();
  const orders = useWatch(ordersViewModelProvider);
  const referral = useWatch(referralDetailsProvider).value;
  const addresses = useWatch(addressViewModelProvider);
  const hidden = useWatch(hiddenRestaurantsProvider);
  const themeMode = useWatch(themeProvider);
  const vegOnly = useWatch(vegFilterProvider);
  const coupons = useWatch(offersProvider).valueOrNull;

  const ink = isDark ? Colors.white : palette.fg('#0F172A');
  const slate = isDark ? AppColors.textSecondaryDark : palette.fg('#64748B');
  const cardBg = isDark ? AppColors.surfaceDark : palette.bg(Colors.white);
  const line = isDark ? AppColors.borderDark : palette.line('#EEF0F3');
  const tint = withAlpha(primary, 0.1);

  const card: ViewStyle = {
    backgroundColor: cardBg,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: line,
    ...boxShadow(0.04, 10, 2),
  };

  const go = (route: string) => () => {
    Haptics.light();
    void router.push(route);
  };

  // ---- Header ----------------------------------------------------------------
  const header = (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 8, paddingBottom: 12 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 24, lineHeight: 30, fontWeight: '700', color: ink }}>My Profile</Text>
        <Text style={{ fontSize: 13, lineHeight: 18, color: slate, marginTop: 2 }}>Manage your account, orders & preferences</Text>
      </View>
      <Pressable
        onPress={go(RouteNames.notifications)}
        accessibilityLabel="Notifications"
        style={[{ width: 44, height: 44, borderRadius: 14, backgroundColor: cardBg, alignItems: 'center', justifyContent: 'center' }, boxShadow(0.06, 8, 2)]}
      >
        <Icon name="notifications_none_rounded" size={22} color={ink} />
      </Pressable>
    </View>
  );

  // ---- Profile card ------------------------------------------------------------
  const phone = (user?.phone ?? '').trim();
  const profileCard = (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 16,
        paddingHorizontal: 16,
        borderRadius: 20,
        backgroundColor: isDark ? withAlpha(primary, 0.14) : palette.bg(AppColors.primaryTint),
        borderWidth: 1,
        borderColor: withAlpha(primary, 0.25),
      }}
    >
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={{ fontSize: 17, lineHeight: 22, fontWeight: '600', color: ink }}>
          {user?.displayName ?? 'Guest'}
        </Text>
        {phone.length > 0 && (
          <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4 }}>
            <Icon name="call_outlined" size={13} color={slate} />
            <View style={{ width: 5 }} />
            <Text style={{ fontSize: 13, lineHeight: 17, color: slate }}>{phone}</Text>
          </View>
        )}
      </View>
      <Pressable
        onPress={go(RouteNames.editProfile)}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          paddingHorizontal: 12,
          paddingVertical: 7,
          borderRadius: 18,
          borderWidth: 1.2,
          borderColor: withAlpha(primary, 0.5),
          backgroundColor: pressed ? tint : cardBg,
        })}
      >
        <Icon name="edit_outlined" size={14} color={primary} />
        <View style={{ width: 5 }} />
        <Text style={{ fontSize: 12.5, lineHeight: 16, fontWeight: '600', color: primary }}>Edit Profile</Text>
      </Pressable>
    </View>
  );

  // ---- Wallet + Coupons ----------------------------------------------------------
  const tile = (o: { icon: string; color: string; label: string; value: string; onTap: () => void }) => (
    <Pressable onPress={o.onTap} style={[card, { flex: 1, flexDirection: 'row', alignItems: 'center', padding: 12 }]}>
      <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: withAlpha(o.color, 0.12), alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={o.icon} size={20} color={o.color} />
      </View>
      <View style={{ width: 10 }} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 12, lineHeight: 16, color: slate }}>{o.label}</Text>
        <Text numberOfLines={1} style={{ fontSize: 16, lineHeight: 21, fontWeight: '700', color: ink }}>
          {o.value}
        </Text>
      </View>
      <Icon name="chevron_right_rounded" size={18} color={slate} />
    </Pressable>
  );
  const couponCount = coupons?.length ?? null;
  const tiles = (
    <View style={{ flexDirection: 'row', columnGap: 12 }}>
      {tile({ icon: 'account_balance_wallet_outlined', color: primary, label: 'Wallet', value: walletBalanceLabel, onTap: go(RouteNames.wallet) })}
      {tile({
        icon: 'confirmation_number_outlined',
        color: '#D97706',
        label: 'Coupons',
        value: couponCount == null ? '—' : `${couponCount} Active`,
        onTap: () => {
          Haptics.light();
          router.go(RouteNames.allOffers);
        },
      })}
    </View>
  );

  // ---- My Orders -------------------------------------------------------------------
  const list = orders.orders;
  const upcoming = orders.serverActiveCount ?? list.filter((o) => o.isActive).length;
  const completed = list.filter((o) => o.isDelivered).length;
  const cancelled = list.filter((o) => o.isCancelled).length;
  const refunds = list.filter((o) => o.hasRefund).length;
  const orderStat = (icon: string, color: string, value: number, label: string) => (
    <Pressable
      onPress={() => {
        Haptics.light();
        router.go(RouteNames.orders);
      }}
      style={{ flex: 1, alignItems: 'center' }}
    >
      <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: withAlpha(color, 0.12), alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icon} size={20} color={color} />
      </View>
      <Text style={{ fontSize: 17, lineHeight: 22, fontWeight: '700', color: ink, marginTop: 8 }}>{`${value}`}</Text>
      <Text style={{ fontSize: 12, lineHeight: 16, color: slate }}>{label}</Text>
    </Pressable>
  );
  const myOrders = (
    <View style={[card, { padding: 14 }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 14 }}>
        <Text style={{ flex: 1, fontSize: 16, lineHeight: 21, fontWeight: '600', color: ink }}>My Orders</Text>
        <Pressable
          onPress={() => {
            Haptics.light();
            router.go(RouteNames.orders);
          }}
          hitSlop={8}
          style={{ flexDirection: 'row', alignItems: 'center' }}
        >
          <Text style={{ fontSize: 13, lineHeight: 17, fontWeight: '600', color: primary }}>View All Orders</Text>
          <Icon name="chevron_right_rounded" size={16} color={primary} />
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row' }}>
        {orderStat('shopping_bag_rounded', '#0EA5E9', upcoming, 'Upcoming')}
        {orderStat('check_circle_rounded', '#16A34A', completed, 'Completed')}
        {orderStat('cancel_rounded', '#EF4444', cancelled, 'Cancelled')}
        {orderStat('replay_circle_filled_rounded', '#8B5CF6', refunds, 'Refunds')}
      </View>
    </View>
  );

  // ---- Settings list ---------------------------------------------------------------
  const showThemeSheet = () => {
    Haptics.light();
    void showModalBottomSheet({ borderRadius: 24, builder: (close) => <ThemeSheet close={() => close()} /> });
  };
  const showPaymentMethodsModal = () => {
    Haptics.light();
    void showModalBottomSheet({ borderRadius: 24, builder: (close) => <PaymentMethodsSheet close={() => close()} /> });
  };
  const showSavedAddressesModal = () => {
    Haptics.light();
    void showModalBottomSheet({
      isScrollControlled: true,
      backgroundColor: 'transparent',
      borderRadius: 0,
      builder: (close) => <SavedAddressesSheet close={() => close()} />,
    });
  };

  const hiddenCount = Object.keys(hidden).length;
  const rows: Array<{ icon: string; title: string; subtitle: string; onTap?: () => void; right?: React.ReactNode }> = [
    { icon: 'notifications_none_rounded', title: 'Notifications & Alerts', subtitle: 'Order updates & offers', onTap: go(RouteNames.notifications) },
    {
      icon: 'eco_rounded',
      title: 'Veg Mode',
      subtitle: 'Show only vegetarian food items',
      onTap: () => {
        Haptics.light();
        ref.read(vegFilterProvider.notifier).toggle();
      },
      right: (
        <Switch
          value={vegOnly}
          onValueChange={(v) => ref.read(vegFilterProvider.notifier).set(v)}
          trackColor={{ false: palette.bg('#D1D5DB'), true: withAlpha('#16A34A', 0.6) }}
          thumbColor={vegOnly ? '#16A34A' : Colors.white}
        />
      ),
    },
    { icon: 'dark_mode_outlined', title: 'App Theme', subtitle: themeLabel(themeMode), onTap: showThemeSheet },
    { icon: 'favorite_border_rounded', title: 'Favourites', subtitle: 'Your favourite restaurants & dishes', onTap: go(RouteNames.favorites) },
    {
      icon: 'location_on_outlined',
      title: 'Saved Addresses',
      subtitle: addresses.length === 0 ? 'Add a delivery address' : `${addresses.length} saved`,
      onTap: showSavedAddressesModal,
    },
    { icon: 'credit_card_outlined', title: 'Payment Methods', subtitle: 'How you can pay', onTap: showPaymentMethodsModal },
    { icon: 'replay_rounded', title: 'Reorder', subtitle: 'Order your favourites again', onTap: go(RouteNames.reorder) },
    ...(hiddenCount > 0
      ? [{ icon: 'visibility_off_outlined', title: 'Hidden Restaurants', subtitle: `${hiddenCount} hidden`, onTap: () => void HiddenRestaurantsSheet.show() }]
      : []),
    { icon: 'info_outline_rounded', title: 'About Quick Spicy', subtitle: 'Terms, privacy & app info', onTap: go(RouteNames.about) },
  ];
  const settings = (
    <View style={[card, { paddingHorizontal: 12 }]}>
      {rows.map((r, i) => (
        <View key={r.title}>
          <Pressable
            onPress={r.onTap}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', paddingVertical: 12, opacity: pressed ? 0.7 : 1 })}
          >
            <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: tint, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={r.icon} size={20} color={primary} />
            </View>
            <View style={{ width: 12 }} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 15, lineHeight: 20, fontWeight: '500', color: ink }}>{r.title}</Text>
              <Text numberOfLines={1} style={{ fontSize: 12.5, lineHeight: 17, color: slate }}>
                {r.subtitle}
              </Text>
            </View>
            {r.right ?? <Icon name="chevron_right_rounded" size={20} color={slate} />}
          </Pressable>
          {i < rows.length - 1 && <View style={{ height: 1, backgroundColor: line }} />}
        </View>
      ))}
    </View>
  );

  // ---- Refer / Rate / Share ----------------------------------------------------------
  const quick = (icon: string, color: string, label: string, onTap: () => void) => (
    <Pressable onPress={onTap} style={{ flex: 1, alignItems: 'center', paddingVertical: 14 }}>
      <View style={{ width: 44, height: 44, borderRadius: 13, backgroundColor: withAlpha(color, 0.14), alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icon} size={21} color={color} />
      </View>
      <Text style={{ fontSize: 13, lineHeight: 17, fontWeight: '500', color: ink, marginTop: 8 }}>{label}</Text>
    </Pressable>
  );
  const quickDivider = <View style={{ width: 1, height: 36, alignSelf: 'center', backgroundColor: line }} />;
  const referAmount = referral?.rewardAmount ?? 0;
  const quickActions = (
    <View style={[card, { flexDirection: 'row' }]}>
      {quick('card_giftcard_rounded', primary, referAmount > 0 ? `Refer · ₹${referAmount.toFixed(0)}` : 'Refer & Earn', go(RouteNames.referral))}
      {quickDivider}
      {quick('share_rounded', '#8B5CF6', 'Share App', () => {
        Haptics.light();
        // The server's invite text/link (admin template); no store link is published yet.
        const msg =
          referral?.shareText ||
          (referral?.referralLink ? `Join me on Quick Spicy! ${referral.referralLink}` : '') ||
          (referral?.referralCode ? `Join me on Quick Spicy! Use my code ${referral.referralCode}` : '');
        if (msg.length === 0) {
          AppSnackbar.info('Sharing is not available right now.');
          return;
        }
        void Share.share({ message: msg });
      })}
    </View>
  );

  const help = (
    <Pressable onPress={go(RouteNames.helpSupport)} style={[card, { flexDirection: 'row', alignItems: 'center', padding: 12 }]}>
      <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: tint, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="headset_mic_outlined" size={20} color={primary} />
      </View>
      <View style={{ width: 12 }} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 15, lineHeight: 20, fontWeight: '500', color: ink }}>Help & Support</Text>
        <Text numberOfLines={1} style={{ fontSize: 12.5, lineHeight: 17, color: slate }}>
          FAQs, refunds & help with orders
        </Text>
      </View>
      <Icon name="chevron_right_rounded" size={20} color={slate} />
    </Pressable>
  );

  // ---- Delete / Log out ----------------------------------------------------------------
  /// The server keeps past orders for billing but the account can never sign
  /// in again; the number can be used to sign up fresh.
  const confirmDeleteAccount = async () => {
    Haptics.medium();
    const confirmed = await showDialog<boolean>({
      useDefaultContainer: false,
      builder: (close) => <DeleteAccountDialog close={close} />,
    });
    if (confirmed !== true) return;
    Keyboard.dismiss();
    const vm = ref.read(authViewModelProvider.notifier);
    const ok = await vm.deleteAccount();
    if (ok) AppSnackbar.info('Your account has been deleted');
    else AppSnackbar.error(vm.lastError ?? 'Could not delete the account. Please try again.');
  };
  const logout = async () => {
    Keyboard.dismiss();
    const confirmed = await showConfirmDialog({
      icon: 'logout_rounded',
      title: 'Log out?',
      message: 'You will need to sign in again with your phone number to order.',
      confirmLabel: 'Log out',
    });
    if (confirmed !== true) return;
    Haptics.medium();
    await ref.read(authViewModelProvider.notifier).logout();
    AppSnackbar.info('Logged out successfully');
  };
  const bottomButton = (icon: string, label: string, color: string, onTap: () => void) => (
    <Pressable
      onPress={onTap}
      style={({ pressed }) => ({
        flex: 1,
        height: 48,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: withAlpha(color, 0.25),
        backgroundColor: withAlpha(color, pressed ? 0.14 : 0.07),
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
      })}
    >
      <Icon name={icon} size={18} color={color} />
      <View style={{ width: 8 }} />
      <Text style={{ fontSize: 14, lineHeight: 18, fontWeight: '600', color }}>{label}</Text>
    </Pressable>
  );

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: isDark ? AppColors.backgroundDark : palette.bg('#F7F8FA'),
        paddingTop: insets.top,
      }}
    >
      <StatusBar style={isDark ? 'light' : 'dark'} translucent backgroundColor="transparent" />
      {header}
      <View style={{ flex: 1 }}>
        <AppRefreshIndicator
          onRefresh={async () => {
            await Promise.all([
              ref.read(walletViewModelProvider.notifier).loadWallet({ isRefresh: true }),
              ref.read(ordersViewModelProvider.notifier).refresh({ isRefresh: true }),
            ]);
            ref.invalidate(favoritesViewModelProvider);
            ref.invalidate(offersProvider);
          }}
        >
          <ScrollView alwaysBounceVertical contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 28 + insets.bottom, rowGap: 14 }}>
            {profileCard}
            {tiles}
            {myOrders}
            {settings}
            {quickActions}
            {help}
            <View style={{ flexDirection: 'row', columnGap: 12 }}>
              {bottomButton('delete_outline_rounded', 'Delete Account', '#EF4444', () => void confirmDeleteAccount())}
              {bottomButton('logout_rounded', 'Log Out', primary, () => void logout())}
            </View>
          </ScrollView>
        </AppRefreshIndicator>
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Appearance sheet
// ---------------------------------------------------------------------------

const THEME_OPTIONS: Array<[ThemeMode, string, string]> = [
  ['light', 'light_mode_outlined', 'Light'],
  ['dark', 'dark_mode_outlined', 'Dark'],
  ['system', 'phone_android_rounded', 'System'],
];

function ThemeSheet({ close }: { close: () => void }) {
  const theme = useAppTheme();
  const ref = useProviderRef();
  const current = useWatch(themeProvider);
  const defaultIconColor = theme.isDark ? '#CAC4D0' : '#49454F';
  return (
    <View style={{ alignItems: 'stretch' }}>
      <View style={{ height: 18 }} />
      <Text style={[theme.textTheme.titleMedium, { fontWeight: '900', textAlign: 'center' }]}>Appearance</Text>
      <View style={{ height: 8 }} />
      {THEME_OPTIONS.map(([mode, icon, key]) => (
        <Pressable
          key={mode}
          onPress={() => {
            Haptics.light();
            void ref.read(themeProvider.notifier).setTheme(key);
            close();
          }}
          style={({ pressed }) => ({
            minHeight: 56,
            paddingHorizontal: 16,
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: pressed ? withAlpha(theme.colorScheme.onSurface, 0.08) : 'transparent',
          })}
        >
          <Icon name={icon} size={24} color={current === mode ? AppColors.primary : defaultIconColor} />
          <View style={{ width: 16 }} />
          <Text
            style={{
              flex: 1,
              fontSize: 16,
              color: theme.colorScheme.onSurface,
              fontWeight: current === mode ? '800' : '500',
            }}
          >
            {themeLabel(mode)}
          </Text>
          {current === mode && <Icon name="check_rounded" size={24} color={AppColors.primary} />}
        </Pressable>
      ))}
      <View style={{ height: 8 }} />
    </View>
  );
}

// ---------------------------------------------------------------------------
// Payment methods sheet
// ---------------------------------------------------------------------------

function PaymentMethodsSheet({ close }: { close: () => void }) {
  // COD only when the admin has it switched on (Business settings → codEnabled).
  const codEnabled = useWatch(businessSettingsProvider).value?.['codEnabled'] === true;
  const palette = usePalette();
  const walletBalanceLabel = useWalletBalanceLabel();
  const ink = palette.fg('#0F172A');
  const slate = palette.fg('#64748B');
  const tile = {
    padding: 12,
    backgroundColor: palette.bg('#F8FAFC'),
    borderRadius: 14,
    borderWidth: 1,
    borderColor: palette.line('#E2E8F0'),
    flexDirection: 'row',
    alignItems: 'center',
  } as const;

  return (
    <View style={{ padding: 20 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View
          style={{
            width: 36,
            height: 36,
            borderRadius: 18,
            backgroundColor: palette.bg('#F7EBE6'),
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="credit_card_rounded" color={AppColors.primary} size={20} />
        </View>
        <View style={{ width: 12 }} />
        <Text style={{ flex: 1, fontSize: 16, fontWeight: '900', color: ink }}>Payment Methods</Text>
        <Pressable onPress={close} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="close_rounded" color={palette.fg('#94A3B8')} size={20} />
        </Pressable>
      </View>
      <View style={{ height: 16 }} />

      {/* Minto Wallet Option Tile */}
      <Pressable
        onPress={() => {
          close();
          void router.push(RouteNames.wallet);
        }}
      >
        <View style={tile}>
          <Icon name="account_balance_wallet_rounded" color={AppColors.primary} size={22} />
          <View style={{ width: 12 }} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 13.5, fontWeight: '800', color: ink }}>Quick Spicy Wallet</Text>
            <View style={{ height: 2 }} />
            <Text style={{ fontSize: 11, color: slate, fontWeight: '600' }}>{`Balance: ${walletBalanceLabel}`}</Text>
          </View>
          <Text style={{ fontSize: 12, fontWeight: '800', color: AppColors.primary }}>Top Up</Text>
          <View style={{ width: 4 }} />
          <Icon name="chevron_right_rounded" color={AppColors.primary} size={16} />
        </View>
      </Pressable>

      <View style={{ height: 10 }} />

      {/* Online Payments via Razorpay */}
      <View style={tile}>
        <Icon name="qr_code_scanner_rounded" color={palette.fg('#16A34A')} size={22} />
        <View style={{ width: 12 }} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 13.5, fontWeight: '800', color: ink }}>UPI / Credit & Debit Cards</Text>
          <View style={{ height: 2 }} />
          <Text style={{ fontSize: 11, color: slate, fontWeight: '500' }}>
            UPI, cards & net banking, where available in your area
          </Text>
        </View>
      </View>

      <View style={{ height: 10 }} />

      {/* Cash on Delivery — only when enabled */}
      {codEnabled && (
        <>
      <View style={tile}>
        <Icon name="payments_outlined" color={palette.fg('#D97706')} size={22} />
        <View style={{ width: 12 }} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 13.5, fontWeight: '800', color: ink }}>Cash on Delivery (COD)</Text>
          <View style={{ height: 2 }} />
          <Text style={{ fontSize: 11, color: slate, fontWeight: '500' }}>Pay cash at your doorstep upon delivery</Text>
        </View>
      </View>

        </>
      )}

      <View style={{ height: 18 }} />

      <Pressable
        onPress={() => {
          close();
          void router.push(RouteNames.wallet);
        }}
        style={{
          alignSelf: 'stretch',
          height: 44,
          borderRadius: 12,
          backgroundColor: AppColors.primary,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={{ color: Colors.white, fontWeight: '800', fontSize: 13.5 }}>Manage Wallet & Top Up</Text>
      </Pressable>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Saved addresses sheet
// ---------------------------------------------------------------------------

function SavedAddressesSheet({ close }: { close: () => void }) {
  const theme = useAppTheme();
  const palette = usePalette();
  const ref = useProviderRef();
  const { height } = useWindowDimensions();
  const addresses = useWatch(addressViewModelProvider);
  const isDark = theme.isDark;
  const cardBg = isDark ? '#1E293B' : Colors.white;
  const textColor = isDark ? Colors.white : '#0F172A';
  const secondaryColor = isDark ? '#94A3B8' : '#64748B';
  const maxHeight = height * 0.75;

  return (
    <View
      style={{
        maxHeight,
        backgroundColor: isDark ? palette.bg('#0F172A') : palette.bg(Colors.white),
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
        paddingTop: 12,
        paddingHorizontal: 20,
        paddingBottom: 20,
      }}
    >
      {/* Top Drag Handle */}
      <View style={{ alignItems: 'center' }}>
        <View
          style={{
            width: 40,
            height: 4.5,
            backgroundColor: isDark ? palette.bg('#334155') : palette.bg('#CBD5E1'),
            borderRadius: 3,
          }}
        />
      </View>
      <View style={{ height: 16 }} />

      {/* Header Row: Title & Subtitle + Close Button */}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <View>
          <Text style={{ fontSize: 18, fontWeight: '900', color: textColor }}>Saved Addresses</Text>
          <View style={{ height: 2 }} />
          <Text style={{ fontSize: 12, color: secondaryColor, fontWeight: '600' }}>
            {addresses.length === 0
              ? 'No saved addresses'
              : `${addresses.length} saved ${addresses.length === 1 ? 'address' : 'addresses'}`}
          </Text>
        </View>
        <Pressable onPress={close} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="close_rounded" color={secondaryColor} size={24} />
        </Pressable>
      </View>
      <View style={{ height: 16 }} />

      {/* Saved Addresses List or Empty State */}
      {addresses.length === 0 ? (
        <View style={{ paddingVertical: 32, alignItems: 'center' }}>
          <View style={{ padding: 16, borderRadius: 999, backgroundColor: withAlpha(AppColors.primary, 0.1) }}>
            <Icon name="location_off_outlined" size={36} color={AppColors.primary} />
          </View>
          <View style={{ height: 12 }} />
          <Text style={{ fontSize: 15, fontWeight: '800', color: textColor }}>No Saved Addresses Yet</Text>
          <View style={{ height: 4 }} />
          <Text style={{ textAlign: 'center', fontSize: 12, color: secondaryColor }}>
            Add an address for faster checkout & easy delivery.
          </Text>
        </View>
      ) : (
        <ScrollView style={{ flexShrink: 1 }}>
          {addresses.map((address, index) => {
            const isDefault = address.isDefault;

            let iconData = 'location_on_outlined';
            const typeLower = (address.title.length > 0 ? address.title : address.type).toLowerCase();
            if (typeLower.includes('home')) {
              iconData = 'home_outlined';
            } else if (typeLower.includes('office') || typeLower.includes('work')) {
              iconData = 'business_outlined';
            }

            return (
              <React.Fragment key={address.id || index}>
                {index > 0 && <View style={{ height: 10 }} />}
                <Pressable
                  onPress={() => {
                    Haptics.light();
                    void ref.read(addressViewModelProvider.notifier).setDefaultAddress(address.id);
                  }}
                >
                  <View
                    style={{
                      padding: 14,
                      backgroundColor: cardBg,
                      borderRadius: 16,
                      borderWidth: isDefault ? 1.8 : 1.0,
                      borderColor: isDefault ? AppColors.primary : isDark ? '#334155' : '#E2E8F0',
                      flexDirection: 'row',
                      alignItems: 'flex-start',
                    }}
                  >
                    <View
                      style={{
                        padding: 8,
                        backgroundColor: isDefault
                          ? withAlpha(AppColors.primary, 0.12)
                          : isDark
                            ? '#334155'
                            : '#F1F5F9',
                        borderRadius: 12,
                      }}
                    >
                      <Icon name={iconData} size={20} color={isDefault ? AppColors.primary : secondaryColor} />
                    </View>
                    <View style={{ width: 12 }} />
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                        <Text style={{ flexShrink: 1, fontSize: 14, fontWeight: '800', color: textColor }}>
                          {address.title.length > 0 ? address.title : address.type}
                        </Text>
                        {isDefault && (
                          <>
                            <View style={{ width: 8 }} />
                            <View
                              style={{
                                paddingHorizontal: 6,
                                paddingVertical: 2,
                                backgroundColor: palette.bg('#DCFCE7'),
                                borderRadius: 6,
                              }}
                            >
                              <Text style={{ fontSize: 9.5, fontWeight: '900', color: palette.fg('#16A34A') }}>
                                DEFAULT
                              </Text>
                            </View>
                          </>
                        )}
                      </View>
                      <View style={{ height: 4 }} />
                      <Text
                        numberOfLines={2}
                        style={{ fontSize: 12, color: secondaryColor, lineHeight: 12 * 1.3, fontWeight: '500' }}
                      >
                        {address.fullAddress}
                      </Text>
                    </View>
                    <View style={{ width: 8 }} />
                    <Pressable
                      hitSlop={8}
                      onPress={() => {
                        Haptics.light();
                        void ref.read(addressViewModelProvider.notifier).deleteAddress(address.id);
                      }}
                    >
                      <Icon name="delete_outline_rounded" size={20} color={palette.fg('#EF4444')} />
                    </Pressable>
                  </View>
                </Pressable>
              </React.Fragment>
            );
          })}
        </ScrollView>
      )}

      <View style={{ height: 16 }} />

      {/* Bottom Button: Add New Address */}
      <Pressable
        onPress={() => {
          Haptics.medium();
          close();
          void router.push(RouteNames.addAddress);
        }}
        style={{
          alignSelf: 'stretch',
          height: 48,
          borderRadius: 14,
          backgroundColor: AppColors.primary,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name="add_location_alt_rounded" color={Colors.white} size={20} />
        <View style={{ width: 8 }} />
        <Text style={{ color: Colors.white, fontWeight: '800', fontSize: 14 }}>Add New Address</Text>
      </Pressable>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Delete confirmation
// ---------------------------------------------------------------------------

/// The type-DELETE confirmation, as its own component so the field's state
/// lives and dies with the dialog.
function DeleteAccountDialog({ close }: { close: (result?: any) => void }) {
  const theme = useAppTheme();
  const palette = usePalette();
  const { height } = useWindowDimensions();
  const [typed, setTyped] = useState('');
  const inputRef = useRef<RNTextInput>(null);
  const [focused, setFocused] = useState(false);
  const canDelete = typed.trim().toUpperCase() === 'DELETE';

  useEffect(() => {
    const t = setTimeout(() => inputRef.current?.focus(), 50);
    return () => clearTimeout(t);
  }, []);

  const onSurface = theme.colorScheme.onSurface;
  const bodyColor = theme.isDark ? '#CAC4D0' : '#49454F';

  return (
    <View
      style={{
        backgroundColor: theme.isDark ? '#2B2930' : '#FFFFFF',
        borderRadius: 16,
        marginHorizontal: 40,
        minWidth: 280,
        maxHeight: height * 0.8,
        elevation: 6,
        overflow: 'hidden',
      }}
    >
      {/* The autofocused field opens the keyboard, which leaves the dialog
          shorter than its own content — so it scrolls. */}
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 24 }}>
        <Text style={{ fontSize: 24, fontWeight: '800', color: onSurface }}>Delete your account?</Text>
        <View style={{ height: 16 }} />
        <Text style={{ fontSize: 14, color: bodyColor }}>
          Your profile, addresses and saved details will be removed and you will be signed out everywhere. Past orders
          stay in our records for billing. You can sign up again later with the same number.
        </Text>
        <View style={{ height: 12 }} />
        <Text style={{ fontSize: 14, color: bodyColor }}>Type DELETE to confirm</Text>
        <View style={{ height: 6 }} />
        <TextInput
          ref={inputRef}
          value={typed}
          onChangeText={setTyped}
          autoCapitalize="characters"
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder="DELETE"
          style={{
            fontSize: 16,
            color: onSurface,
            paddingHorizontal: 12,
            paddingVertical: 16,
            borderRadius: 4,
            borderWidth: focused ? 2 : 1,
            borderColor: focused ? theme.colorScheme.primary : theme.colorScheme.outline,
          }}
        />
        <View style={{ height: 24 }} />
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center' }}>
          <Pressable onPress={() => close(false)} style={{ paddingHorizontal: 12, height: 40, justifyContent: 'center' }}>
            <Text style={{ fontSize: 14, fontWeight: '500', color: theme.colorScheme.primary }}>Cancel</Text>
          </Pressable>
          <View style={{ width: 8 }} />
          <Pressable
            onPress={canDelete ? () => close(true) : undefined}
            disabled={!canDelete}
            style={{
              backgroundColor: canDelete ? palette.bg('#EF4444') : withAlpha(onSurface, 0.12),
              borderRadius: 20,
              paddingHorizontal: 24,
              height: 40,
              justifyContent: 'center',
              elevation: canDelete ? 1 : 0,
            }}
          >
            <Text style={{ fontSize: 14, fontWeight: '500', color: Colors.white }}>Delete</Text>
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}
