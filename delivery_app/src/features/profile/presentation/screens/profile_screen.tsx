import React, { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text, TextInput } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { w, h, sp, r } from '../../../../ui/screen_util';
import { router } from '../../../../ui/router';
import { showDialog, showModalBottomSheet, showSnackBar } from '../../../../ui/overlay';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { useListen, useWatch, useProviderRef } from '../../../../core/state/riverpod';
import { AppConstants } from '../../../../core/constants/app_constants';
import { HapticService } from '../../../../core/services/haptic_service';
import { AppColors, useAppPalette } from '../../../../core/theme/app_colors';
import { themeModeProvider, type ThemeMode } from '../../../../core/theme/theme_mode_provider';
import { authControllerProvider } from '../../../auth/application/auth_controller';
import { AuthAuthenticated } from '../../../auth/application/auth_state';
import { displayPartnerId } from '../../../auth/data/models/delivery_partner';
import { unreadNotificationsProvider } from '../../../notifications/application/unread_notifications_controller';
import { availabilityControllerProvider } from '../../application/availability_controller';
import { profileRepositoryProvider } from '../../data/profile_repository';
import { walletRepositoryProvider } from '../../../wallet/data/wallet_repository';
import { showEmergencyHelpSheet } from '../../../support/presentation/widgets/emergency_help_sheet';
import { mainTabIndexProvider } from '../../../main/presentation/screens/main_screen';

type Json = Record<string, any>;

const isMap = (v: unknown): v is Json => v != null && typeof v === 'object' && !Array.isArray(v);

function themeLabel(mode: ThemeMode): string {
  switch (mode) {
    case 'light':
      return 'Light';
    case 'dark':
      return 'Dark';
    default:
      return 'Match device';
  }
}

/** Flutter BoxShadow → iOS shadow + Android elevation. */
function shadow(alpha: number, blur: number, dy: number) {
  return Platform.select({
    ios: { shadowColor: '#000', shadowOpacity: alpha, shadowRadius: blur / 2, shadowOffset: { width: 0, height: dy } },
    default: { elevation: blur / 2 },
  });
}

export function ProfileScreen() {
  const ref = useProviderRef();
  const insets = useSafeAreaInsets();
  const mountedRef = useRef(true);

  /**
   * The stat strip used to read ₹1,248.00 wallet / ₹1,248.00 today over 28
   * orders / ₹7,856.00 this week over 182 orders — none of it fetched.
   */
  const [wallet, setWallet] = useState<Json>({});
  const [today, setToday] = useState<Json>({});
  const [week, setWeek] = useState<Json>({});
  const [loadingStats, setLoadingStats] = useState(true);

  const loadStats = async () => {
    const repo = ref.read(walletRepositoryProvider);
    // Wallet balance = GET /food/delivery/wallet → data.wallet.pocketBalance,
    // the same field Home and the Wallet tab show.
    const [walletRes, todayRes, weekRes] = await Promise.all([
      repo.getWallet(),
      repo.getEarnings({ period: 'today' }),
      repo.getEarnings({ period: 'week' }),
    ]);
    if (!mountedRef.current) return;
    walletRes.when({ success: (d) => setWallet(isMap(d['wallet']) ? d['wallet'] : d), failure: () => {} });
    todayRes.when({ success: (d) => setToday(isMap(d['summary']) ? d['summary'] : d), failure: () => {} });
    weekRes.when({ success: (d) => setWeek(isMap(d['summary']) ? d['summary'] : d), failure: () => {} });
    setLoadingStats(false);
  };

  useEffect(() => {
    mountedRef.current = true;
    void loadStats();
    return () => {
      mountedRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref]);

  // Tabs stay mounted, so the mount load alone left the balance stale after
  // a delivery or withdrawal. Reload whenever Profile (nav slot 4) is opened.
  useListen(mainTabIndexProvider, (previous, next) => {
    if (next === 4 && previous !== 4) void loadStats();
  });

  const num = (src: Json, key: string) => (typeof src[key] === 'number' ? (src[key] as number) : 0);
  const int = (src: Json, key: string) => (typeof src[key] === 'number' ? Math.trunc(src[key] as number) : 0);

  /** Em dash until the backend has answered — never a placeholder amount. */
  const money = (v: number) => (loadingStats ? '—' : `₹${v.toFixed(2)}`);

  const showSnack = (message: string) => {
    if (!mountedRef.current) return;
    showSnackBar({ message, durationMs: 2000, floating: true });
  };

  /**
   * Deletes the rider account after the rider types DELETE. The server keeps
   * past deliveries and earnings but the account can never sign in again.
   */
  const confirmDeleteAccount = async () => {
    const confirmed = await showDialog<boolean>({
      useDefaultContainer: false,
      builder: (close) => <DeleteAccountDialog close={close} />,
    });
    if (confirmed !== true || !mountedRef.current) return;

    const result = await ref.read(profileRepositoryProvider).deleteAccount();
    if (!mountedRef.current) return;
    await result.when<Promise<void>>({
      success: async () => {
        showSnackBar({ message: 'Your account has been deleted' });
        // The account is gone; this only clears the device.
        await ref.read(authControllerProvider.notifier).logout();
      },
      failure: async (error) => {
        showSnackBar({ message: error.message });
      },
    });
  };

  const confirmLogout = async () => {
    const confirmed = await showDialog<boolean>({
      useDefaultContainer: false,
      builder: (close) => (
        <AlertDialog
          title="Logout"
          content={<Text>Are you sure you want to log out from your account?</Text>}
          cancel={() => close(false)}
          confirmLabel="Logout"
          confirmColor={Colors.redAccent}
          onConfirm={() => close(true)}
        />
      ),
    });

    if (confirmed === true) {
      await ref.read(authControllerProvider.notifier).logout();
    }
  };

  /**
   * App Theme picker.
   *
   * `themeModeProvider` and both theme variants already existed — there was
   * simply no control anywhere in the app to change the value.
   */
  const showThemeSheet = () => {
    void showModalBottomSheet({
      backgroundColor: paletteNow().surface,
      borderRadius: r(20),
      builder: (close) => <ThemeSheet close={close} />,
    });
  };

  const showSettingsSheet = () => {
    void showModalBottomSheet({
      backgroundColor: paletteNow().surface,
      borderRadius: r(20),
      builder: (close) => (
        <SheetBody>
          <View style={{ height: h(12) }} />
          <SheetTile
            icon="person_outline"
            iconColor={AppColors.primaryDark}
            title="Driver Details"
            onTap={() => {
              close();
              void router.push('/driver-details');
            }}
          />
          <SheetTile
            icon="badge_outlined"
            iconColor={AppColors.primaryDark}
            title="Driver ID Card"
            onTap={() => {
              close();
              void router.push('/driver-id-card');
            }}
          />
          <SheetTile
            icon="brightness_6_outlined"
            iconColor={AppColors.primaryDark}
            title="App Theme"
            subtitle={themeLabel(ref.read(themeModeProvider))}
            onTap={() => {
              close();
              showThemeSheet();
            }}
          />
          <SheetTile
            icon="logout"
            iconColor={AppColors.error}
            title="Log Out"
            titleColor={AppColors.error}
            onTap={() => {
              close();
              void confirmLogout();
            }}
          />
          <View style={{ height: h(8) }} />
        </SheetBody>
      ),
    });
  };

  const authState = useWatch(authControllerProvider);
  const partner = authState instanceof AuthAuthenticated ? authState.user : null;
  const isOnline = useWatch(availabilityControllerProvider);
  const unreadCount = useWatch(unreadNotificationsProvider);

  // No stand-in identity. These were 'Ali Khan', 4.9 stars from 512 ratings
  // and driver id DP78562 for anyone whose profile hadn't loaded.
  const driverName = partner != null && partner.name.length > 0 ? partner.name : 'Partner';
  const rating = (partner?.rating ?? 0) > 0 ? partner!.rating!.toFixed(1) : '—';
  const totalRatings = partner?.totalRatings ?? 0;
  const driverId = displayPartnerId(partner);
  const profilePhoto = partner?.profilePhoto ?? null;
  const [photoFailed, setPhotoFailed] = useState(false);
  useEffect(() => setPhotoFailed(false), [profilePhoto]);

  const c = useAppPalette();
  const cardBg = c.surface;

  const menuItem = ({
    icon,
    iconBg = AppColors.primaryLight,
    iconColor = AppColors.primaryDark,
    title,
    subtitle,
    onTap,
  }: {
    icon: string;
    iconBg?: string;
    iconColor?: string;
    title: string;
    subtitle: string;
    onTap: () => void;
  }) => (
    <Pressable
      onPress={() => {
        HapticService.light();
        onTap();
      }}
      style={({ pressed }) => [
        styles.menuItem,
        { paddingHorizontal: w(14), paddingVertical: h(4) + 8 },
        pressed && { backgroundColor: withAlpha(c.textPrimary, 0.08) },
      ]}
    >
      <View style={{ padding: r(10), backgroundColor: iconBg, borderRadius: 999 }}>
        <Icon name={icon} color={iconColor} size={sp(20)} />
      </View>
      <View style={{ flex: 1, marginLeft: 16 }}>
        <Text numberOfLines={1} style={{ fontWeight: '800', fontSize: sp(14), color: c.textPrimary }}>{title}</Text>
        <Text numberOfLines={2} style={{ fontSize: sp(11.5), color: c.textSecondary }}>{subtitle}</Text>
      </View>
      <Icon name="chevron_right_rounded" color={c.textSecondary} size={sp(20)} />
    </Pressable>
  );

  const divider = () => (
    <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.border, marginLeft: w(60) }} />
  );

  const avatarPlaceholder = () => (
    <View style={{ flex: 1, backgroundColor: c.surfaceVariant, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name="person" color={AppColors.primaryDark} size={sp(40)} />
    </View>
  );

  const toggleAvailability = async () => {
    // Was a local bool that flipped a colour and told the rider they were
    // online without telling the backend anything.
    HapticService.light();
    const result = await ref.read(availabilityControllerProvider.notifier).toggle();
    if (!mountedRef.current) return;
    result.when({
      success: () =>
        showSnack(ref.read(availabilityControllerProvider) ? 'You are now Online' : 'You are now Offline'),
      failure: (e) => showSnack(e.message),
    });
  };

  const circleBtn = { width: r(38), height: r(38), borderRadius: r(19), backgroundColor: withAlpha(Colors.white, 0.18) };

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <ScrollView
        // Clears MainScreen's bottom navigation bar; without it the last menu
        // row sat underneath it.
        contentContainerStyle={{ paddingBottom: h(24) }}
      >
        {/* 1. Header & Hero Area (brand background) */}
        <View style={{ zIndex: 1 }}>
          <View
            style={{
              width: '100%',
              backgroundColor: AppColors.primaryDark,
              borderBottomLeftRadius: r(28),
              borderBottomRightRadius: r(28),
              paddingTop: insets.top,
            }}
          >
            <View style={{ paddingLeft: w(16), paddingRight: w(16), paddingTop: h(10), paddingBottom: h(55) }}>
              {/* Top Right Settings & Notification Buttons Row */}
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                {/* Edit lives up here, in the slot that used to be an empty
                    spacer: beside the name it crowded the photo row. */}
                <Pressable
                  onPress={() => {
                    HapticService.light();
                    void router.push('/edit-profile');
                  }}
                  style={{
                    height: r(38),
                    paddingHorizontal: w(14),
                    backgroundColor: withAlpha(Colors.white, 0.18),
                    borderRadius: r(19),
                    flexDirection: 'row',
                    alignItems: 'center',
                  }}
                >
                  <Icon name="edit_outlined" color={Colors.white} size={sp(16)} />
                  <View style={{ width: w(6) }} />
                  <Text style={{ color: Colors.white, fontSize: sp(12.5), fontWeight: '700' }}>Edit Profile</Text>
                </Pressable>
                <View style={{ flexDirection: 'row' }}>
                  <Pressable onPress={showSettingsSheet} style={[circleBtn, styles.center]}>
                    <Icon name="settings_outlined" color={Colors.white} size={sp(20)} />
                  </Pressable>
                  <View style={{ width: w(10) }} />
                  <Pressable
                    onPress={() => {
                      HapticService.light();
                      void router.push('/notifications');
                    }}
                  >
                    <View style={[circleBtn, styles.center]}>
                      <Icon name="notifications_none_rounded" color={Colors.white} size={sp(20)} />
                    </View>
                    {/* Real unread count, and no badge at all when there is nothing to read. */}
                    {unreadCount > 0 && (
                      <View
                        style={[
                          styles.center,
                          {
                            position: 'absolute',
                            top: -2,
                            right: -2,
                            padding: r(4),
                            minWidth: r(16),
                            minHeight: r(16),
                            backgroundColor: AppColors.error,
                            borderRadius: 999,
                          },
                        ]}
                      >
                        <Text style={{ color: Colors.white, fontSize: sp(9), fontWeight: '900' }}>
                          {unreadCount > 99 ? '99+' : `${unreadCount}`}
                        </Text>
                      </View>
                    )}
                  </Pressable>
                </View>
              </View>
              <View style={{ height: h(10) }} />

              {/* Driver Photo & Info Row */}
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                {/* Circular Avatar with Camera Overlay — opens the editor,
                    which is what the camera badge implies. */}
                <Pressable onPress={() => void router.push('/edit-profile')}>
                  <View
                    style={{
                      width: r(72),
                      height: r(72),
                      borderRadius: r(36),
                      borderWidth: 2,
                      borderColor: Colors.white,
                      overflow: 'hidden',
                    }}
                  >
                    {profilePhoto != null && profilePhoto.length > 0 && !photoFailed ? (
                      <Image
                        source={{ uri: AppConstants.resolveMediaUrl(profilePhoto) }}
                        contentFit="cover"
                        cachePolicy="memory-disk"
                        style={{ flex: 1 }}
                        onError={() => setPhotoFailed(true)}
                      />
                    ) : (
                      avatarPlaceholder()
                    )}
                  </View>
                  <View
                    style={[
                      {
                        position: 'absolute',
                        bottom: 0,
                        right: 0,
                        padding: r(4),
                        backgroundColor: Colors.white,
                        borderRadius: 999,
                      },
                      shadow(0.15, 4, 0),
                    ]}
                  >
                    <Icon name="camera_alt_outlined" color={AppColors.primaryDark} size={sp(14)} />
                  </View>
                </Pressable>
                <View style={{ width: w(14) }} />

                {/* Name & Rating Column */}
                <View style={{ flex: 1, alignItems: 'flex-start' }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <Text
                      numberOfLines={1}
                      style={{
                        flexShrink: 1,
                        fontWeight: '900',
                        fontSize: sp(20),
                        color: Colors.white,
                        lineHeight: sp(20) * 1.1,
                      }}
                    >
                      {driverName}
                    </Text>
                    <View style={{ width: w(6) }} />
                    <Icon name="verified_rounded" color={Colors.white} size={sp(18)} />
                  </View>
                  <View style={{ height: h(3) }} />
                  <Text style={{ fontSize: sp(12.5), color: withAlpha(Colors.white, 0.85) }}>Delivery Partner</Text>
                  <View style={{ height: h(6) }} />

                  {/* Rating Pill */}
                  <View
                    style={{
                      paddingHorizontal: w(10),
                      paddingVertical: h(4),
                      backgroundColor: withAlpha(Colors.white, 0.2),
                      borderRadius: r(16),
                      flexDirection: 'row',
                      alignItems: 'center',
                      maxWidth: '100%',
                    }}
                  >
                    <Icon name="star_rounded" color={Colors.amber} size={sp(14)} />
                    <View style={{ width: w(4) }} />
                    <Text numberOfLines={1} style={{ flexShrink: 1, color: Colors.white, fontWeight: '700', fontSize: sp(11) }}>
                      {totalRatings > 0 ? `${rating} (${totalRatings} Ratings)` : 'New'}
                    </Text>
                  </View>
                </View>

                {/* Online Status & Driver ID */}
                <View style={{ alignItems: 'flex-end', flexShrink: 0, marginLeft: w(8) }}>
                  <Pressable
                    onPress={() => void toggleAvailability()}
                    style={{
                      paddingHorizontal: w(10),
                      paddingVertical: h(5),
                      backgroundColor: withAlpha(Colors.white, 0.2),
                      borderRadius: r(16),
                      borderWidth: 1,
                      borderColor: withAlpha(Colors.white, 0.3),
                      flexDirection: 'row',
                      alignItems: 'center',
                    }}
                  >
                    <View
                      style={{
                        width: r(8),
                        height: r(8),
                        borderRadius: r(4),
                        backgroundColor: isOnline ? AppColors.online : Colors.grey400,
                      }}
                    />
                    <View style={{ width: w(5) }} />
                    <Text style={{ color: Colors.white, fontWeight: '700', fontSize: sp(11.5) }}>
                      {isOnline ? 'Online' : 'Offline'}
                    </Text>
                  </Pressable>
                  <View style={{ height: h(12) }} />
                  <Text numberOfLines={1} style={{ color: withAlpha(Colors.white, 0.9), fontSize: sp(11), fontWeight: '600' }}>
                    {`ID: ${driverId}`}
                  </Text>
                </View>
              </View>
            </View>
          </View>

          {/* 2. Floating Financial Overview Card Overlay */}
          <View
            style={[
              {
                position: 'absolute',
                left: w(16),
                right: w(16),
                bottom: -h(45),
                paddingHorizontal: w(14),
                paddingVertical: h(14),
                backgroundColor: cardBg,
                borderRadius: r(20),
                flexDirection: 'row',
                alignItems: 'center',
              },
              shadow(0.08, 16, 6),
            ]}
          >
            {/* Column 1: Wallet Balance */}
            <Pressable
              style={{ flex: 1, alignItems: 'flex-start' }}
              onPress={() => {
                HapticService.light();
                ref.read(mainTabIndexProvider.notifier).setIndex(3);
              }}
            >
              <Text numberOfLines={1} style={{ fontSize: sp(10.5), color: c.textSecondary }}>Wallet Balance</Text>
              <View style={{ height: h(3) }} />
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Text numberOfLines={1} adjustsFontSizeToFit style={{ flexShrink: 1, fontWeight: '900', fontSize: sp(15), color: c.textPrimary }}>
                  {money(num(wallet, 'pocketBalance'))}
                </Text>
                <Icon name="chevron_right_rounded" color={c.textSecondary} size={sp(16)} />
              </View>
              <View style={{ height: h(3) }} />
              <Text style={{ color: AppColors.primaryDark, fontWeight: '700', fontSize: sp(10.5) }}>View Wallet</Text>
            </Pressable>
            <View style={{ width: w(1), height: h(38), backgroundColor: c.border }} />

            {/* Column 2: Today's Earnings */}
            <View style={{ flex: 1, paddingLeft: w(8), alignItems: 'flex-start' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Icon name="local_mall_outlined" color={AppColors.primaryDark} size={sp(12)} />
                <View style={{ width: w(3) }} />
                <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: sp(10), color: c.textSecondary }}>
                  Today's Earnings
                </Text>
              </View>
              <View style={{ height: h(3) }} />
              <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontWeight: '900', fontSize: sp(15), color: c.textPrimary }}>
                {money(num(today, 'totalEarnings'))}
              </Text>
              <View style={{ height: h(3) }} />
              <Text numberOfLines={1} style={{ fontSize: sp(10.5), color: c.textSecondary }}>{`${int(today, 'totalOrders')} Orders`}</Text>
            </View>
            <View style={{ width: w(1), height: h(38), backgroundColor: c.border }} />

            {/* Column 3: This Week */}
            <View style={{ flex: 1, paddingLeft: w(8) }}>
              <View style={{ alignItems: 'flex-start' }}>
                <Text numberOfLines={1} style={{ fontSize: sp(10.5), color: c.textSecondary }}>This Week</Text>
                <View style={{ height: h(3) }} />
                <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontWeight: '900', fontSize: sp(15), color: c.textPrimary }}>
                  {money(num(week, 'totalEarnings'))}
                </Text>
                <View style={{ height: h(3) }} />
                <Text numberOfLines={1} style={{ fontSize: sp(10.5), color: c.textSecondary }}>{`${int(week, 'totalOrders')} Orders`}</Text>
              </View>
              {/* 3D Wallet Graphic Icon (was a teal tile; brand colour now) */}
              <View
                style={[
                  styles.center,
                  {
                    position: 'absolute',
                    right: -w(4),
                    top: -h(6),
                    width: r(24),
                    height: r(24),
                    backgroundColor: withAlpha(AppColors.primary, 0.6),
                    borderRadius: r(6),
                  },
                ]}
              >
                <Icon name="account_balance_wallet_rounded" color={Colors.white} size={sp(14)} />
              </View>
            </View>
          </View>
        </View>

        <View style={{ height: h(58) }} />

        {/* Main List Content Body */}
        <View style={{ paddingHorizontal: w(16) }}>
          {/* 4. Profile Menu Options List Card */}
          <View style={[{ backgroundColor: cardBg, borderRadius: r(20) }, shadow(0.04, 10, 3)]}>
            <View style={{ borderRadius: r(20), overflow: 'hidden' }}>
              {menuItem({
                icon: 'person_outline_rounded',
                title: 'Personal Information',
                subtitle: 'Update your personal details',
                onTap: () => void router.push('/driver-details'),
              })}
              {divider()}
              {menuItem({
                icon: 'two_wheeler_rounded',
                title: 'Vehicle Information',
                subtitle:
                  [partner?.vehicleName, partner?.vehicleNumber].filter((v) => (v ?? '').length > 0).join(' · ') ||
                  'Update your vehicle details',
                onTap: () => void router.push('/driver-details', 'vehicle'),
              })}
              {divider()}
              {menuItem({
                icon: 'badge_outlined',
                title: 'Partner ID Card',
                subtitle: 'View your digital partner ID',
                onTap: () => void router.push('/driver-id-card'),
              })}
              {divider()}
              {menuItem({
                icon: 'account_balance_outlined',
                title: 'Bank Details',
                subtitle: 'Manage bank account & payouts',
                // Was a snackbar naming the feature; the real bank card and its
                // edit dialog live on /driver-details.
                onTap: () => void router.push('/driver-details', 'bank'),
              })}
              {divider()}
              {menuItem({
                icon: 'qr_code_2_rounded',
                title: 'UPI QR Code',
                subtitle:
                  partner?.upiQrCode != null && partner.upiQrCode.length > 0
                    ? 'View or replace your payment QR'
                    : 'Add your UPI payment QR',
                // The QR card sits under the bank card on the same screen, so
                // both payout details live in one place.
                onTap: () => void router.push('/driver-details', 'bank'),
              })}
              {divider()}
              {menuItem({
                icon: 'shield_outlined',
                title: 'Insurance',
                subtitle: 'View your insurance details',
                // The insurance line is an admin-configured emergency contact,
                // already fetched by this sheet.
                onTap: () => void showEmergencyHelpSheet(),
              })}
              {divider()}
              {menuItem({
                icon: 'percent_rounded',
                title: 'Incentives',
                subtitle: 'View ongoing offers and incentives',
                onTap: () => void router.push('/incentives'),
              })}
              {divider()}
              {menuItem({
                icon: 'military_tech_outlined',
                title: 'Ratings & Feedback',
                subtitle: 'See your ratings and feedback',
                onTap: () => void router.push('/ratings'),
              })}
            </View>
          </View>

          <View style={{ height: h(14) }} />

          {/* 5. Support Card ("Need Help?") */}
          <View
            style={{
              padding: r(14),
              backgroundColor: c.isDark ? withAlpha(AppColors.primary, 0.12) : '#FFF5ED',
              borderRadius: r(18),
              borderWidth: 1,
              borderColor: c.isDark ? withAlpha(AppColors.primary, 0.3) : Colors.orange100,
              flexDirection: 'row',
              alignItems: 'center',
            }}
          >
            <View style={{ padding: r(10), backgroundColor: c.isDark ? withAlpha(AppColors.primary, 0.2) : '#FFF0E5', borderRadius: 999 }}>
              <Icon name="headset_mic_outlined" color={AppColors.primary} size={sp(22)} />
            </View>
            <View style={{ width: w(12) }} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ fontWeight: '800', fontSize: sp(14), color: c.textPrimary }}>Need Help?</Text>
              <View style={{ height: h(2) }} />
              <Text style={{ fontSize: sp(11), color: c.textSecondary }}>Our support team is here to help you</Text>
            </View>
            <View style={{ width: w(8) }} />
            <Pressable
              onPress={() => {
                HapticService.light();
                void router.push('/help');
              }}
              style={({ pressed }) => ({
                borderWidth: 1.2,
                borderColor: AppColors.primary,
                borderRadius: r(10),
                paddingHorizontal: w(12),
                paddingVertical: h(8),
                backgroundColor: pressed ? withAlpha(AppColors.primary, 0.08) : cardBg,
              })}
            >
              <Text style={{ color: AppColors.primary, fontWeight: '800', fontSize: sp(11.5) }}>Contact Support</Text>
            </Pressable>
          </View>

          <View style={{ height: h(14) }} />

          {/* 6. Logout Option Card */}
          <View style={[{ backgroundColor: cardBg, borderRadius: r(18) }, shadow(0.04, 10, 3)]}>
            <View style={{ borderRadius: r(18), overflow: 'hidden' }}>
              {menuItem({
                icon: 'logout_rounded',
                iconBg: '#FFEBEE',
                iconColor: Colors.redAccent,
                title: 'Logout',
                subtitle: 'Logout from your account',
                onTap: () => void confirmLogout(),
              })}
            </View>
          </View>

          <View style={{ height: h(14) }} />

          {/* 7. Delete account */}
          <View
            style={{
              backgroundColor: cardBg,
              borderRadius: r(18),
              borderWidth: 1,
              borderColor: c.isDark ? withAlpha(Colors.red, 0.4) : '#FFCDD2',
              overflow: 'hidden',
            }}
          >
            {menuItem({
              icon: 'delete_forever_rounded',
              iconBg: '#FFEBEE',
              iconColor: Colors.red,
              title: 'Delete Account',
              subtitle: 'Permanently close your rider account',
              onTap: () => void confirmDeleteAccount(),
            })}
          </View>

          <View style={{ height: h(24) }} />
        </View>
      </ScrollView>
    </View>
  );
}

/** Palette at the moment a sheet is opened (Dart `AppColors.of(context)` in a callback). */
function paletteNow() {
  return AppColors.of();
}

/** SafeArea + Column(mainAxisSize: min) for the bottom sheets. */
function SheetBody({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  return <View style={{ paddingBottom: insets.bottom }}>{children}</View>;
}

/** Material ListTile as used in the settings / theme sheets. */
function SheetTile({
  icon,
  iconColor,
  title,
  titleColor,
  titleWeight,
  subtitle,
  trailing,
  onTap,
}: {
  icon: string;
  iconColor: string;
  title: string;
  titleColor?: string;
  titleWeight?: '500' | '800';
  subtitle?: string;
  trailing?: React.ReactNode;
  onTap: () => void;
}) {
  const c = useAppPalette();
  return (
    <Pressable
      onPress={onTap}
      style={({ pressed }) => ({
        minHeight: subtitle != null ? 64 : 56,
        paddingHorizontal: 16,
        paddingVertical: 8,
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: pressed ? withAlpha(c.textPrimary, 0.08) : 'transparent',
      })}
    >
      <Icon name={icon} color={iconColor} size={24} />
      <View style={{ flex: 1, marginLeft: 16 }}>
        <Text style={{ fontSize: 16, color: titleColor ?? c.textPrimary, fontWeight: titleWeight }}>{title}</Text>
        {subtitle != null && (
          <Text style={{ fontSize: sp(11.5), color: c.textSecondary }}>{subtitle}</Text>
        )}
      </View>
      {trailing}
    </Pressable>
  );
}

const THEME_ENTRIES: [ThemeMode, string][] = [
  ['light', 'light_mode_outlined'],
  ['dark', 'dark_mode_outlined'],
  ['system', 'phone_android_rounded'],
];

function ThemeSheet({ close }: { close: (v?: unknown) => void }) {
  const ref = useProviderRef();
  const current = useWatch(themeModeProvider);
  const c = useAppPalette();
  return (
    <SheetBody>
      <View style={{ height: h(16) }} />
      <Text style={{ fontSize: sp(16), fontWeight: '800', color: c.textPrimary, textAlign: 'center' }}>App Theme</Text>
      <View style={{ height: h(8) }} />
      {THEME_ENTRIES.map(([mode, icon]) => {
        const selected = current === mode;
        return (
          <SheetTile
            key={mode}
            icon={icon}
            iconColor={selected ? AppColors.primaryDark : c.textSecondary}
            title={themeLabel(mode)}
            titleWeight={selected ? '800' : '500'}
            trailing={selected ? <Icon name="check_rounded" color={AppColors.primaryDark} size={24} /> : undefined}
            onTap={() => {
              HapticService.light();
              void ref.read(themeModeProvider.notifier).setThemeMode(mode);
              close();
            }}
          />
        );
      })}
      <View style={{ height: h(8) }} />
    </SheetBody>
  );
}

/** Material AlertDialog: rounded 16 card, title, content, end-aligned actions. */
function AlertDialog({
  title,
  content,
  cancel,
  confirmLabel,
  confirmColor,
  onConfirm,
  scrollable = false,
}: {
  title: string;
  content: React.ReactNode;
  cancel: () => void;
  confirmLabel: string;
  confirmColor: string;
  onConfirm: (() => void) | null;
  scrollable?: boolean;
}) {
  const c = useAppPalette();
  const { width: screenW, height: screenH } = useWindowDimensions();
  const body = (
    <>
      <Text style={{ fontWeight: '800', fontSize: sp(16), color: c.textPrimary }}>{title}</Text>
      <View style={{ height: 16 }} />
      {content}
    </>
  );
  return (
    <View
      style={{
        // A fixed width: shrink-wrapped inside the centred dialog frame, the
        // text was measured wider than the card and spilled out of it on
        // 360dp (1080x2340) phones.
        width: Math.min(560, screenW - 48),
        alignSelf: 'center',
        backgroundColor: c.surface,
        borderRadius: r(16),
        paddingTop: 24,
        paddingHorizontal: 24,
        paddingBottom: 24,
        // Only the scrolling (keyboard) dialog needs a cap; a percentage cap
        // inside the unsized dialog frame clipped Logout's card above its buttons.
        ...(scrollable ? { maxHeight: screenH * 0.85 } : null),
      }}
    >
      {/* The autofocused field opens the keyboard, which leaves the dialog
          shorter than its own content — it scrolls rather than overflowing. */}
      {scrollable ? <ScrollView keyboardShouldPersistTaps="handled">{body}</ScrollView> : body}
      <View style={{ height: 24 }} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center' }}>
        <Pressable onPress={cancel} style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
          <Text style={{ color: Colors.grey600, fontWeight: '500' }}>Cancel</Text>
        </Pressable>
        <View style={{ width: 8 }} />
        <Pressable
          onPress={onConfirm ?? undefined}
          disabled={onConfirm == null}
          style={{
            backgroundColor: onConfirm == null ? withAlpha(c.textPrimary, 0.12) : confirmColor,
            borderRadius: r(8),
            paddingHorizontal: 24,
            minHeight: 40,
            paddingVertical: 8,
            justifyContent: 'center',
          }}
        >
          <Text numberOfLines={1} style={{ color: Colors.white, fontWeight: '500' }}>{confirmLabel}</Text>
        </Pressable>
      </View>
    </View>
  );
}

/**
 * The type-DELETE confirmation, as its own component so the typed text lives
 * and dies with the dialog.
 */
function DeleteAccountDialog({ close }: { close: (v?: unknown) => void }) {
  const [typed, setTyped] = useState('');
  const c = useAppPalette();
  const canDelete = typed.trim().toUpperCase() === 'DELETE';

  return (
    <AlertDialog
      title="Delete account?"
      scrollable
      content={
        <View>
          <Text>
            {'You will be taken offline, signed out on every device and will not be able to sign in again. ' +
              'Past deliveries and earnings stay in our records.'}
          </Text>
          <View style={{ height: h(12) }} />
          <Text>Type DELETE to confirm</Text>
          <View style={{ height: h(6) }} />
          <TextInput
            value={typed}
            onChangeText={setTyped}
            autoFocus
            autoCapitalize="characters"
            placeholder="DELETE"
            placeholderTextColor={c.textSecondary}
            style={{
              borderWidth: 1,
              borderColor: c.textSecondary,
              borderRadius: 4,
              paddingHorizontal: 12,
              paddingVertical: 14,
              fontSize: 16,
              color: c.textPrimary,
            }}
          />
        </View>
      }
      cancel={() => close(false)}
      confirmLabel="Delete"
      confirmColor={Colors.red}
      onConfirm={canDelete ? () => close(true) : null}
    />
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  menuItem: { flexDirection: 'row', alignItems: 'center' },
});
