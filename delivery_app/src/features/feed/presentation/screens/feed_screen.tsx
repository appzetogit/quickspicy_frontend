import React, { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';

import { Text } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { h, r, sp, w } from '../../../../ui/screen_util';
import { router } from '../../../../ui/router';
import { showEmergencyHelpSheet } from '../../../support/presentation/widgets/emergency_help_sheet';
import { showSnackBar } from '../../../../ui/overlay';
import { useListen, useProviderRef, useWatch, type StreamSubscription } from '../../../../core/state/riverpod';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { confirmGoOffline } from '../../../../core/widgets/confirm_go_offline';
import { AppConstants } from '../../../../core/constants/app_constants';
import { fcmServiceProvider } from '../../../../core/services/fcm_service';
import { HapticService } from '../../../../core/services/haptic_service';
import { authControllerProvider } from '../../../auth/application/auth_controller';
import { AuthAuthenticated } from '../../../auth/application/auth_state';
import { mainTabIndexProvider } from '../../../main/presentation/screens/main_screen';
import { availabilityControllerProvider } from '../../../profile/application/availability_controller';
import { offerDeliveryReadiness } from '../../../profile/presentation/screens/delivery_readiness_screen';
import { referralControllerProvider } from '../../../refer_earn/application/referral_controller';
import { walletRepositoryProvider } from '../../../wallet/data/wallet_repository';
import { AppColors, useAppPalette } from '../../../../core/theme/app_colors';
import { unreadNotificationsProvider } from '../../../notifications/application/unread_notifications_controller';
import { earningAddonsProvider, walletRefreshTickProvider } from '../../../wallet/application/earning_addons_controller';
import { AddonStatus, EarningAddon } from '../../../wallet/data/models/earning_addon_model';
import { rupees } from '../../../../core/utils/money';
import { ServiceAreaMap } from '../widgets/service_area_map';

type Json = Record<string, any>;

/** The offer to feature: the first one still in progress, else the first.
 *
 * Progress comes from the offer itself (`currentOrders` / online minutes
 * inside its own window). This used to read `requiredOrders` /
 * `earningAmount`, which the server never sends, and measure against
 * today's order count, which a multi-day offer does not match. */
function primaryOf(addons: EarningAddon[]): EarningAddon | null {
  return addons.find((a) => a.status === AddonStatus.inProgress) ?? addons[0] ?? null;
}

/** What an offer's card says beneath its progress, by status. */
function statusLine(a: EarningAddon): string {
  switch (a.status) {
    case AddonStatus.inProgress:
      return a.ctaLabel;
    case AddonStatus.pendingApproval:
      return 'Target reached! Reward is awaiting approval.';
    case AddonStatus.credited:
      return `${rupees(a.targetAmount)} added to your pocket`;
    case AddonStatus.rejected:
      return a.rejectedReason.length === 0 ? 'Not approved' : `Not approved: ${a.rejectedReason}`;
  }
  return '';
}

function _num(src: Json, key: string): number {
  const v = src[key];
  return typeof v === 'number' ? v : 0;
}

const tealPrimary = AppColors.primary;

/** Theme-resolved colours for this screen and its tiles. */
function useFeedColors() {
  const c = useAppPalette();
  return {
    bg: c.background,
    surface: c.surface,
    text: c.textPrimary,
    sub: c.textSecondary,
    border: c.border,
    tint: c.isDark ? withAlpha(AppColors.primary, 0.18) : AppColors.primaryLight,
  };
}

export function FeedScreen() {
  const ref = useProviderRef();
  const insets = useSafeAreaInsets();

  const fc = useFeedColors();
  const { width: screenWidth } = useWindowDimensions();
  const [page, setPage] = useState(0);

  /// Dashboard figures. Every card on this screen used to be a literal
  /// (₹1,245.60 today, ₹856.30 wallet, 12 orders, 98% acceptance, 4.9 stars,
  /// "Andheri East, Mumbai"), while `_loadEarnings` fetched the real numbers
  /// and dropped them on the floor with `success: (data) {}`.
  const [loadingStats, setLoadingStats] = useState(true);
  const [todaySummary, setTodaySummary] = useState<Json>({});
  const [wallet, setWallet] = useState<Json>({});

  const mounted = useRef(true);

  const loadUnreadCount = async (): Promise<void> => {
    await ref.read(unreadNotificationsProvider.notifier).refresh();
  };

  const loadStats = async (): Promise<void> => {
    const repo = ref.read(walletRepositoryProvider);
    const [earnings, walletRes] = await Promise.all([repo.getEarnings({ period: 'today' }), repo.getWallet()]);
    if (!mounted.current) return;

    earnings.when({
      success: (data: Json) => setTodaySummary((data['summary'] as Json | null | undefined) ?? data),
      failure: () => {},
    });
    walletRes.when({
      success: (data: Json) => setWallet((data['wallet'] as Json | null | undefined) ?? data),
      failure: () => {},
    });
    setLoadingStats(false);
  };

  // Latest loaders for long-lived listeners.
  const loadersRef = useRef({ loadStats, loadUnreadCount });
  loadersRef.current = { loadStats, loadUnreadCount };

  useEffect(() => {
    mounted.current = true;
    loadStats();
    loadUnreadCount();

    // Was never cancelled — the subscription outlived the screen.
    const fcmService = ref.read(fcmServiceProvider);
    const fcmSub: StreamSubscription = fcmService.onNotificationReceived.listen((data: Json) => {
      loadersRef.current.loadUnreadCount();
      // A delivered order changes today's totals, so refresh on any
      // order-completion push too, not only on referral bonuses.
      const type = data['type'] == null ? undefined : String(data['type']);
      if (type === 'referral_bonus') {
        ref.read(referralControllerProvider.notifier).refreshStats();
      }
      if (type === 'referral_bonus' || type === 'order_delivered' || type === 'order_completed') {
        loadersRef.current.loadStats();
      }
    });

    return () => {
      mounted.current = false;
      fcmSub.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /// Currency for a figure the backend has answered for, and an em dash while
  /// the first load is still in flight — never a stand-in amount.
  const money = (value: number) => (loadingStats ? '—' : `₹${value.toFixed(2)}`);

  const todayOrders = typeof todaySummary['totalOrders'] === 'number' ? Math.trunc(todaySummary['totalOrders']) : 0;

  // Home stays mounted under the tab bar, so refresh its figures each time
  // the rider comes back to it (a delivery or withdrawal elsewhere changed them).
  useListen(mainTabIndexProvider, (_prev, next) => {
    if (next === 0 || next === 2) {
      void loadersRef.current.loadStats();
      void loadersRef.current.loadUnreadCount();
    }
  });

  const addons: EarningAddon[] = useWatch(earningAddonsProvider).value ?? [];
  // An incentive was just paid: the wallet and bonus totals changed.
  useListen(walletRefreshTickProvider, () => loadersRef.current.loadStats());
  const primary = primaryOf(addons);

  const isOnline: boolean = useWatch(availabilityControllerProvider);

  // Going online is the moment a missing permission starts costing orders,
  // so it is where the fixes get offered. A listener rather than a one-shot
  // check on mount: availability is loaded asynchronously, so at mount it
  // still reads false even for a rider who is already online.
  // Once per change to online (and on first build if already online). It
  // used to run on every render while online, re-checking device readiness
  // over and over.
  useEffect(() => {
    if (isOnline && mounted.current) void offerDeliveryReadiness();
  }, [isOnline]);

  const authState = useWatch(authControllerProvider);
  const partner = authState instanceof AuthAuthenticated ? authState.user : null;
  // No invented name. 'Armaan' used to greet every partner whose profile
  // had not loaded yet.
  const photoUrl = AppConstants.resolveMediaUrl(partner?.profilePhoto);

  const goTab = (i: number) => ref.read(mainTabIndexProvider.notifier).setIndex(i);

  const onToggle = async (val: boolean) => {
    if (val === isOnline) return;
    HapticService.light();
    if (!val && !(await confirmGoOffline())) return;
    if (!mounted.current) return;
    const result = await ref.read(availabilityControllerProvider.notifier).toggle();
    if (!mounted.current) return;
    // The server can refuse, e.g. "Finish your current delivery before going
    // offline". The switch stays as it was; say why.
    result.when({
      success: () => {},
      failure: (e: { message: string }) => showSnackBar({ message: e.message }),
    });
  };

  /// Swipeable cards above the map: real figures only, each opening its tab.
  const cards: BannerCard[] = [
    {
      icon: 'account_balance_wallet_outlined',
      title: `Today's earnings ${money(_num(todaySummary, 'totalEarnings'))}`,
      subtitle: loadingStats ? 'Loading…' : `${todayOrders} ${todayOrders === 1 ? 'order' : 'orders'} delivered today`,
      onTap: () => goTab(1),
    },
    {
      icon: 'monetization_on_outlined',
      title: `Pocket balance ${money(_num(wallet, 'pocketBalance'))}`,
      subtitle: `Cash in hand ${money(_num(wallet, 'cashInHand'))} · deposits and settlements`,
      // The wallet, not the Earnings tab — cash in hand and depositing it live there.
      onTap: () => goTab(3),
    },
    // Only while an admin has an incentive running — never a stand-in target.
    ...(primary == null
      ? []
      : [
          {
            icon: 'emoji_events_rounded',
            title: `${primary.title.length > 0 ? primary.title : 'Incentive'} · ${rupees(primary.targetAmount)}`,
            subtitle: `${primary.progressLabel} · ${statusLine(primary)}`,
            onTap: () => goTab(1),
          },
        ]),
  ];

  const circleButton = (icon: string, label: string, onPress: () => void, color: string) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      onPress={() => {
        HapticService.light();
        onPress();
      }}
      style={{
        width: w(44),
        height: w(44),
        borderRadius: w(22),
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: fc.surface,
        borderWidth: 1,
        borderColor: fc.border,
      }}
    >
      <Icon name={icon} size={sp(21)} color={color} />
    </Pressable>
  );

  return (
    <View style={{ flex: 1, backgroundColor: fc.bg, paddingTop: insets.top }}>
      {/* 1. TOP BAR: online switch, emergency, help, profile. */}
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: w(16), paddingVertical: h(10), gap: w(10) }}>
        <OnlinePill isOnline={isOnline} onPress={() => void onToggle(!isOnline)} />
        <View style={{ flex: 1 }} />
        {circleButton('warning_amber_rounded', 'Emergency contacts', () => void showEmergencyHelpSheet(), AppColors.primary)}
        {circleButton('help_outline_rounded', 'Help and support', () => router.push('/help'), fc.text)}
        <Pressable accessibilityRole="button" accessibilityLabel="Profile" hitSlop={6} onPress={() => goTab(4)}>
          <View
            style={{
              width: w(44),
              height: w(44),
              borderRadius: w(22),
              overflow: 'hidden',
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: fc.tint,
              borderWidth: 1.5,
              borderColor: fc.border,
            }}
          >
            {/* The partner's own photo, not the stock illustration. */}
            {photoUrl.length === 0 ? (
              <Icon name="person_rounded" size={sp(22)} color={tealPrimary} />
            ) : (
              <Image source={{ uri: photoUrl }} style={{ width: '100%', height: '100%' }} contentFit="cover" cachePolicy="memory-disk" />
            )}
          </View>
        </Pressable>
      </View>

      {/* 2. CARDS: one per swipe. */}
      <View>
        <ScrollView
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / screenWidth))}
        >
          {cards.map((card, i) => (
            <Banner key={card.icon} card={card} width={screenWidth} light={i % 2 === 0} />
          ))}
        </ScrollView>
        {cards.length > 1 && (
          <View pointerEvents="none" style={{ position: 'absolute', bottom: h(8), left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: w(5) }}>
            {cards.map((card, i) => (
              <View
                key={card.icon}
                style={{ width: i === page ? w(18) : w(6), height: w(6), borderRadius: w(3), backgroundColor: i === page ? Colors.white : withAlpha(Colors.white, 0.45) }}
              />
            ))}
          </View>
        )}
      </View>

      {/* 3. THE MAP: the rider's zones and cohort, filling the rest of Home. */}
      <View style={{ flex: 1 }}>
        <ServiceAreaMap isOnline={isOnline} />
      </View>
    </View>
  );
}

interface BannerCard {
  icon: string;
  title: string;
  subtitle: string;
  onTap: () => void;
}

/** One swipeable card: amber or slate, alternating, as in the reference design. */
function Banner({ card, width, light }: { card: BannerCard; width: number; light: boolean }) {
  const ink = light ? '#1F2937' : Colors.white;
  return (
    <Pressable
      onPress={() => {
        HapticService.light();
        card.onTap();
      }}
      style={{
        width,
        minHeight: h(96),
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: w(18),
        paddingTop: h(12),
        paddingBottom: h(22),
        backgroundColor: light ? '#FACC15' : '#374151',
      }}
    >
      <View style={{ width: w(46), height: w(46), borderRadius: w(23), alignItems: 'center', justifyContent: 'center', backgroundColor: light ? '#1F2937' : Colors.white }}>
        <Icon name={card.icon} size={sp(24)} color={light ? '#FACC15' : '#374151'} />
      </View>
      <View style={{ width: w(14) }} />
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={{ fontSize: sp(16), fontWeight: '800', color: ink }}>
          {card.title}
        </Text>
        <View style={{ height: h(3) }} />
        <Text numberOfLines={2} style={{ fontSize: sp(12.5), fontWeight: '500', color: withAlpha(ink, 0.85) }}>
          {card.subtitle}
        </Text>
      </View>
      <Icon name="chevron_right_rounded" size={sp(24)} color={ink} />
    </Pressable>
  );
}

/** Online / Offline switch drawn as a pill with the state written in it. */
function OnlinePill({ isOnline, onPress }: { isOnline: boolean; onPress: () => void }) {
  const knob = w(30);
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: isOnline }}
      accessibilityLabel={isOnline ? 'Online. Tap to go offline' : 'Offline. Tap to go online'}
      onPress={onPress}
      style={{
        width: w(118),
        height: knob + w(8),
        borderRadius: 999,
        padding: w(4),
        flexDirection: isOnline ? 'row-reverse' : 'row',
        alignItems: 'center',
        backgroundColor: isOnline ? AppColors.online : '#9CA3AF',
      }}
    >
      <View style={{ width: knob, height: knob, borderRadius: knob / 2, backgroundColor: Colors.white }} />
      <Text style={{ flex: 1, textAlign: 'center', fontSize: sp(14), fontWeight: '800', color: Colors.white }}>
        {isOnline ? 'Online' : 'Offline'}
      </Text>
    </Pressable>
  );
}
