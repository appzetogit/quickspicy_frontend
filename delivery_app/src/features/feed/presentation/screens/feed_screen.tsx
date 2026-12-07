import React, { useEffect, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import Svg, { Circle } from 'react-native-svg';

import { Text } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { h, r, sp, w } from '../../../../ui/screen_util';
import { router } from '../../../../ui/router';
import { showSnackBar } from '../../../../ui/overlay';
import { useListen, useProviderRef, useWatch, type StreamSubscription } from '../../../../core/state/riverpod';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { confirmGoOffline } from '../../../../core/widgets/confirm_go_offline';
import { AppConstants } from '../../../../core/constants/app_constants';
import { fcmServiceProvider } from '../../../../core/services/fcm_service';
import { HapticService } from '../../../../core/services/haptic_service';
import { locationServiceProvider } from '../../../../core/services/location_service';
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
  const tealBgLight = fc.tint;
  const darkText = fc.text;
  const subtitleColor = fc.sub;
  const borderColor = fc.border;

  /// The shared badge count: the inbox marks rows read and recounts this one
  /// provider, so the bell here drops as soon as notifications are read.
  const unreadNotificationCount = useWatch(unreadNotificationsProvider);

  /// Dashboard figures. Every card on this screen used to be a literal
  /// (₹1,245.60 today, ₹856.30 wallet, 12 orders, 98% acceptance, 4.9 stars,
  /// "Andheri East, Mumbai"), while `_loadEarnings` fetched the real numbers
  /// and dropped them on the floor with `success: (data) {}`.
  const [loadingStats, setLoadingStats] = useState(true);
  const [todaySummary, setTodaySummary] = useState<Json>({});
  const [wallet, setWallet] = useState<Json>({});
  const [refreshing, setRefreshing] = useState(false);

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

    // Ask for location as soon as the rider lands in the app, rather than
    // leaving the first prompt until they tap Online. Guarded inside the
    // service so returning to this tab does not re-prompt.
    const frame = requestAnimationFrame(() => {
      if (mounted.current) ref.read(locationServiceProvider).promptOnStartup();
    });

    return () => {
      mounted.current = false;
      cancelAnimationFrame(frame);
      fcmSub.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /// Pull-to-refresh: today's figures and the incentive offers together.
  const refreshAll = async () => {
    setRefreshing(true);
    await Promise.all([
      loadStats(),
      loadUnreadCount(),
      ref.read(earningAddonsProvider.notifier).refresh(),
      // The rating lives on the partner profile (/auth/me).
      ref.read(authControllerProvider.notifier).refreshProfile(),
    ]);
    if (mounted.current) setRefreshing(false);
  };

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
  const partnerName = partner != null && partner.name.length > 0 ? partner.name : 'Partner';
  const photoUrl = AppConstants.resolveMediaUrl(partner?.profilePhoto);

  const goTab = (i: number) => ref.read(mainTabIndexProvider.notifier).setIndex(i);
  const statusDotColor = isOnline ? AppColors.online : AppColors.lightTextSecondary;
  const partnerRating = partner?.rating ?? 0;
  const ratingCount = partner?.totalRatings ?? 0;

  const onToggle = async (val: boolean) => {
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

  return (
    <View style={{ flex: 1, backgroundColor: fc.bg, paddingTop: insets.top, paddingBottom: insets.bottom }}>
        {/* 1. TOP BAR HEADER — fixed above the scrolling content. */}
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: w(16),
            paddingVertical: h(10),
            backgroundColor: fc.bg,
            borderBottomWidth: 1,
            borderBottomColor: borderColor,
          }}
        >
          {/* Avatar with Online dot */}
          <View>
            <View style={{ borderRadius: 999, borderWidth: 1.5, borderColor }}>
              <View
                style={{
                  width: r(20) * 2,
                  height: r(20) * 2,
                  borderRadius: r(20),
                  backgroundColor: tealBgLight,
                  overflow: 'hidden',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {/* The partner's own photo, not the stock illustration. */}
                {photoUrl.length === 0 ? (
                  <Icon name="person_rounded" size={sp(22)} color={tealPrimary} />
                ) : (
                  <Image source={{ uri: photoUrl }} style={{ width: '100%', height: '100%' }} contentFit="cover" cachePolicy="memory-disk" />
                )}
              </View>
            </View>
            <View
              style={{
                position: 'absolute',
                right: 0,
                bottom: 0,
                width: w(10),
                height: w(10),
                borderRadius: w(5),
                backgroundColor: statusDotColor,
                borderWidth: 1.5,
                borderColor: fc.surface,
              }}
            />
          </View>
          <View style={{ width: w(10) }} />

          {/* Status badge & Greeting */}
          <View style={{ flex: 1, alignItems: 'flex-start' }}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                paddingHorizontal: w(6),
                paddingVertical: h(1.5),
                backgroundColor: withAlpha(statusDotColor, 0.1),
                borderRadius: r(10),
              }}
            >
              <View style={{ width: w(5), height: w(5), borderRadius: w(2.5), backgroundColor: statusDotColor }} />
              <View style={{ width: w(4) }} />
              <Text style={{ fontSize: sp(10), fontWeight: '700', color: statusDotColor }}>{isOnline ? 'Online' : 'Offline'}</Text>
            </View>
            <View style={{ height: h(2) }} />
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={{ fontSize: sp(16), fontWeight: '800', color: darkText }}>{`Hi, ${partnerName}`}</Text>
              <View style={{ width: w(4) }} />
              <Text style={{ fontSize: sp(15) }}>👋</Text>
            </View>
            <Text style={{ fontSize: sp(11.5), fontWeight: '500', color: subtitleColor }}>Ready to deliver?</Text>
          </View>

          {/* Notification Bell with Badge */}
          <Pressable onPress={() => router.push('/notifications')}>
            <View
              style={{
                padding: r(8),
                backgroundColor: fc.surface,
                borderRadius: 999,
                borderWidth: 1,
                borderColor,
              }}
            >
              <Icon name="notifications_none_rounded" size={sp(20)} color={darkText} />
            </View>
            {unreadNotificationCount > 0 && (
              <View
                style={{
                  position: 'absolute',
                  top: -2,
                  right: -2,
                  padding: r(3),
                  backgroundColor: AppColors.primary,
                  borderRadius: 999,
                  minWidth: w(16),
                  minHeight: w(16),
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text style={{ textAlign: 'center', color: Colors.white, fontSize: sp(9), fontWeight: '800' }}>
                  {`${unreadNotificationCount}`}
                </Text>
              </View>
            )}
          </Pressable>
        </View>

      <ScrollView
        style={{ flex: 1 }}
        // Scrollable even when the content fits, so a short Home still pulls.
        alwaysBounceVertical
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refreshAll} colors={[AppColors.primary]} tintColor={AppColors.primary} />}
        contentContainerStyle={{ paddingHorizontal: w(16), paddingVertical: h(12) }}
      >
        {/* 2. ONLINE TOGGLE BANNER */}
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            padding: r(16),
            backgroundColor: fc.surface,
            borderRadius: r(16),
            borderWidth: 1,
            borderColor,
            shadowColor: '#000',
            shadowOpacity: 0.03,
            shadowRadius: 5,
            shadowOffset: { width: 0, height: 3 },
            elevation: 1,
          }}
        >
          <View style={{ flex: 4 }}>
            <Text style={{ fontSize: sp(12), fontWeight: '500', color: subtitleColor }}>You are</Text>
            <Text
              style={{
                fontSize: sp(22),
                fontWeight: '900',
                color: isOnline ? tealPrimary : fc.sub,
              }}
            >
              {isOnline ? 'Online' : 'Offline'}
            </Text>
            <View style={{ height: h(4) }} />
            <Text style={{ fontSize: sp(11), fontWeight: '500', color: subtitleColor, lineHeight: sp(11) * 1.2 }}>
              {isOnline ? 'Go offline to stop\nreceiving orders' : 'Go online to start\nreceiving orders'}
            </Text>
          </View>
          <View style={{ flex: 4 }}>
            <Image
              source={require('../../../../../assets/images/splash.png')}
              style={{ height: h(70), width: '100%' }}
              contentFit="contain"
            />
          </View>
          <View style={{ flex: 3, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ transform: [{ scale: 0.9 }] }}>
              <Switch
                value={isOnline}
                thumbColor={Colors.white}
                trackColor={{ true: tealPrimary, false: undefined }}
                onValueChange={onToggle}
              />
            </View>
            <Text style={{ fontSize: sp(11), fontWeight: '700', color: subtitleColor }}>{isOnline ? 'Go Offline' : 'Go Online'}</Text>
          </View>
        </View>

        <View style={{ height: h(16) }} />

        {/* 3. TODAY'S STATS SUMMARY ROW (4 Cards) */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={{ flexDirection: 'row' }}>
            <StatSummaryCard
              icon="account_balance_wallet_outlined"
              title="Today's Earnings"
              value={money(_num(todaySummary, 'totalEarnings'))}
              actionLabel="View Details >"
              onTap={() => goTab(1)}
            />
            <View style={{ width: w(10) }} />
            <StatSummaryCard
              icon="monetization_on_outlined"
              title="Wallet Balance"
              value={money(_num(wallet, 'pocketBalance'))}
              actionLabel="View Wallet >"
              // The wallet, not the Earnings tab — cash in hand and depositing
              // it live there.
              onTap={() => goTab(3)}
            />
            <View style={{ width: w(10) }} />
            <StatSummaryCard
              icon="card_giftcard_rounded"
              title="Incentives"
              value={money(_num(wallet, 'totalBonus'))}
              actionLabel="View All >"
              onTap={() => goTab(1)}
            />
            {/* Only shown when an admin has an incentive running — there is
                no such thing as a default daily target. */}
            {primary != null && (
              <>
                <View style={{ width: w(10) }} />
                <TargetSummaryCard
                  title="Incentive"
                  value={`${rupees(primary.targetAmount)}`}
                  percentageText={
                    primary.status === AddonStatus.inProgress
                      ? `${Math.round(primary.progress * 100)}% Completed`
                      : primary.status === AddonStatus.pendingApproval
                        ? 'Awaiting approval'
                        : primary.status === AddonStatus.credited
                          ? 'Paid ✓'
                          : 'Not approved'
                  }
                  progressValue={primary.progress}
                />
              </>
            )}
          </View>
        </ScrollView>

        <View style={{ height: h(18) }} />

        {/* 4. YOUR PERFORMANCE TODAY */}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={{ fontSize: sp(15), fontWeight: '800', color: darkText }}>Your Performance Today</Text>
          {/* Today's performance in full: Earnings opens on the Daily view
              (summary, breakdown sheet and today's trips). */}
          <Pressable hitSlop={8} onPress={() => goTab(1)}>
            <Text style={{ fontSize: sp(12), fontWeight: '700', color: tealPrimary }}>View Details {'>'}</Text>
          </Pressable>
        </View>
        <View style={{ height: h(10) }} />
        <View
          style={{
            flexDirection: 'row',
            paddingVertical: h(14),
            paddingHorizontal: w(10),
            backgroundColor: fc.surface,
            borderRadius: r(16),
            borderWidth: 1,
            borderColor,
          }}
        >
          <PerformanceMetric icon="shopping_bag_outlined" value={loadingStats ? '—' : `${todayOrders}`} label="Completed Orders" />
          <PerformanceMetric
            icon="currency_rupee_rounded"
            value={todayOrders > 0 ? `${rupees((_num(todaySummary, 'totalEarnings') / todayOrders))}` : '—'}
            label="Avg / Order"
          />
          {/* The API exposes no acceptance or cancellation rate, so the 98% /
              0% that used to sit here were invented. Cash in hand is a real
              number the rider needs to see. */}
          <PerformanceMetric icon="payments_outlined" value={money(_num(wallet, 'cashInHand'))} label="Cash in Hand" />
          <PerformanceMetric
            icon="star_rounded"
            value={partnerRating > 0 && ratingCount !== 0 ? `${partnerRating.toFixed(1)}★` : 'New'}
            label="Customer Rating"
          />
        </View>

        <View style={{ height: h(16) }} />

        {/* 5. CURRENT LOCATION BANNER

            Was "Current Zone: Andheri East, Mumbai" next to a "Peak Hours
            6 PM - 10 PM / High demand expected" panel. The backend models
            neither zones nor peak windows, so both were fiction. What it does
            know is the partner's own city and last GPS fix. */}
        {(partner?.city ?? '').length > 0 && (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              padding: r(14),
              backgroundColor: tealPrimary,
              borderRadius: r(16),
            }}
          >
            <View style={{ padding: r(8), backgroundColor: Colors.white, borderRadius: 999 }}>
              <Icon name="location_on_rounded" size={sp(18)} color={tealPrimary} />
            </View>
            <View style={{ width: w(8) }} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: sp(10.5), fontWeight: '500', color: withAlpha(Colors.white, 0.8) }}>Service City</Text>
              <Text numberOfLines={1} style={{ fontSize: sp(12.5), fontWeight: '800', color: Colors.white }}>
                {[partner?.city ?? '', partner?.state ?? ''].filter((e) => e.length > 0).join(', ')}
              </Text>
            </View>
            <Text style={{ fontSize: sp(10.5), fontWeight: '600', color: withAlpha(Colors.white, 0.9) }}>
              {isOnline ? 'Accepting orders' : 'Not accepting'}
            </Text>
          </View>
        )}

        <View style={{ height: h(18) }} />

        {/* 6. QUICK ACTIONS */}
        <Text style={{ fontSize: sp(15), fontWeight: '800', color: darkText }}>Quick Actions</Text>
        <View style={{ height: h(10) }} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={{ flexDirection: 'row', gap: w(14) }}>
            <QuickActionButton icon="account_balance_wallet_outlined" label="My Earnings" onTap={() => goTab(1)} />
            <QuickActionButton
              icon="article_outlined"
              label="Order History"
              // Was setIndex(2). Index 2 is the raised "New Order" CTA slot,
              // which MainScreen folds back onto Home — so this tile navigated
              // to the screen you were already on and read as dead. History is
              // its own route.
              onTap={() => router.push('/history')}
            />
            {/* Incentives and Heatmap lived here with empty onTaps — there is
                no endpoint behind either, so they were tiles that looked
                tappable and did nothing. */}
            <QuickActionButton icon="headset_mic_outlined" label="Help & Support" onTap={() => router.push('/help')} />
          </View>
        </ScrollView>

        <View style={{ height: h(18) }} />

        {/* 7. INCENTIVE PROGRESS

            The featured offer's own progress, in orders or online time, with
            its status. Hidden when no offer is live — never "0/0". */}
        {primary != null && (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: sp(15), fontWeight: '800', color: darkText }}>Incentive Progress</Text>
              </View>
              {addons.length > 1 && (
                <Pressable onPress={() => goTab(1)}>
                  <View
                    style={{
                      paddingHorizontal: w(10),
                      paddingVertical: h(4),
                      backgroundColor: tealBgLight,
                      borderRadius: r(12),
                    }}
                  >
                    <Text style={{ fontSize: sp(11), fontWeight: '700', color: tealPrimary }}>
                      {`+${addons.length - 1} more ${addons.length - 1 === 1 ? 'offer' : 'offers'}`}
                    </Text>
                  </View>
                </Pressable>
              )}
            </View>
            <View style={{ height: h(10) }} />
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                padding: r(16),
                backgroundColor: fc.surface,
                borderRadius: r(16),
                borderWidth: 1,
                borderColor,
              }}
            >
              <View style={{ width: w(60), height: w(60), alignItems: 'center', justifyContent: 'center' }}>
                <CircularProgress size={w(60)} strokeWidth={w(6)} value={primary.progress} />
                <Text style={{ fontSize: sp(14), fontWeight: '900', color: darkText }}>{`${Math.round(primary.progress * 100)}%`}</Text>
              </View>
              <View style={{ width: w(14) }} />
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={{ fontSize: sp(14), fontWeight: '800', color: darkText }}>
                  {primary.title.length > 0 ? primary.title : 'Incentive'}
                </Text>
                <View style={{ height: h(2) }} />
                <Text style={{ fontSize: sp(11.5), fontWeight: '600', color: subtitleColor }}>{primary.progressLabel}</Text>
                <View style={{ height: h(6) }} />
                <LinearProgress value={primary.progress} minHeight={h(5)} />
                <View style={{ height: h(4) }} />
                <Text numberOfLines={2} style={{ fontSize: sp(10.5), fontWeight: '500', color: subtitleColor }}>
                  {statusLine(primary)}
                </Text>
              </View>
              <View style={{ width: w(8) }} />
              <Icon name="emoji_events_rounded" size={sp(40)} color="#FFB800" />
            </View>

            <View style={{ height: h(16) }} />

            {/* 8. INCENTIVE BANNER — the live addon, or nothing. */}
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                paddingHorizontal: w(14),
                paddingVertical: h(12),
                backgroundColor: tealBgLight,
                borderRadius: r(14),
              }}
            >
              <Icon name="savings_rounded" size={sp(28)} color={tealPrimary} />
              <View style={{ width: w(10) }} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: sp(13), fontWeight: '700', color: darkText }}>
                  {primary.title.length > 0 ? primary.title : 'Incentive'}
                </Text>
                <View style={{ height: h(2) }} />
                <Text style={{ fontSize: sp(11), fontWeight: '400', color: subtitleColor }}>
                  {primary.description.length > 0 ? primary.description : primary.ctaLabel}
                </Text>
              </View>
            </View>
          </>
        )}

        <View style={{ height: h(80) }} />
        {/* Clearance for bottom navigation bar */}
      </ScrollView>
    </View>
  );
}

/** Material CircularProgressIndicator(value:) — track + arc from 12 o'clock. */
function CircularProgress({ size, strokeWidth, value }: { size: number; strokeWidth: number; value: number }) {
  const fc = useFeedColors();
  const { tint: tealBgLight, text: darkText, border: borderColor } = fc;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const v = Math.max(0, Math.min(1, value));
  return (
    <Svg width={size} height={size} style={{ position: 'absolute' }}>
      <Circle cx={size / 2} cy={size / 2} r={radius} stroke={tealBgLight} strokeWidth={strokeWidth} fill="none" />
      <Circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        stroke={tealPrimary}
        strokeWidth={strokeWidth}
        fill="none"
        strokeDasharray={`${circumference} ${circumference}`}
        strokeDashoffset={circumference * (1 - v)}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
    </Svg>
  );
}

/** ClipRRect(radius 4) + LinearProgressIndicator(value:). */
function LinearProgress({ value, minHeight }: { value: number; minHeight: number }) {
  const fc = useFeedColors();
  const { tint: tealBgLight, text: darkText, border: borderColor } = fc;
  const v = Math.max(0, Math.min(1, value));
  return (
    <View style={{ height: minHeight, borderRadius: r(4), overflow: 'hidden', backgroundColor: tealBgLight, alignSelf: 'stretch' }}>
      <View style={{ width: `${v * 100}%`, height: '100%', backgroundColor: tealPrimary }} />
    </View>
  );
}

function StatSummaryCard({
  icon,
  title,
  value,
  actionLabel,
  onTap,
}: {
  icon: string;
  title: string;
  value: string;
  actionLabel: string;
  onTap: () => void;
}) {
  const fc = useFeedColors();
  const { tint: tealBgLight, text: darkText, border: borderColor } = fc;
  return (
    <View
      style={{
        width: w(140),
        padding: r(12),
        backgroundColor: fc.surface,
        borderRadius: r(16),
        borderWidth: 1,
        borderColor,
        alignItems: 'center',
      }}
    >
      <View style={{ padding: r(8), backgroundColor: tealBgLight, borderRadius: 999 }}>
        <Icon name={icon} size={sp(20)} color={tealPrimary} />
      </View>
      <View style={{ height: h(8) }} />
      <Text style={{ fontSize: sp(11), fontWeight: '500', color: fc.sub }}>{title}</Text>
      <View style={{ height: h(2) }} />
      <Text style={{ fontSize: sp(15), fontWeight: '900', color: darkText }}>{value}</Text>
      <View style={{ height: h(8) }} />
      <Pressable onPress={onTap}>
        <Text style={{ fontSize: sp(11), fontWeight: '700', color: tealPrimary }}>{actionLabel}</Text>
      </Pressable>
    </View>
  );
}

function TargetSummaryCard({
  title,
  value,
  percentageText,
  progressValue,
}: {
  title: string;
  value: string;
  percentageText: string;
  progressValue: number;
}) {
  const fc = useFeedColors();
  const { tint: tealBgLight, text: darkText, border: borderColor } = fc;
  return (
    <View
      style={{
        width: w(140),
        padding: r(12),
        backgroundColor: fc.surface,
        borderRadius: r(16),
        borderWidth: 1,
        borderColor,
        alignItems: 'center',
      }}
    >
      <View style={{ padding: r(8), backgroundColor: tealBgLight, borderRadius: 999 }}>
        <Icon name="track_changes_rounded" size={sp(20)} color={tealPrimary} />
      </View>
      <View style={{ height: h(8) }} />
      <Text style={{ fontSize: sp(11), fontWeight: '500', color: fc.sub }}>{title}</Text>
      <View style={{ height: h(2) }} />
      <Text style={{ fontSize: sp(15), fontWeight: '900', color: darkText }}>{value}</Text>
      <View style={{ height: h(6) }} />
      <Text style={{ fontSize: sp(10), fontWeight: '700', color: tealPrimary }}>{percentageText}</Text>
      <View style={{ height: h(4) }} />
      <LinearProgress value={progressValue} minHeight={h(4)} />
    </View>
  );
}

function PerformanceMetric({ icon, value, label }: { icon: string; value: string; label: string }) {
  const fc = useFeedColors();
  const { tint: tealBgLight, text: darkText, border: borderColor } = fc;
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <View style={{ padding: r(6), backgroundColor: tealBgLight, borderRadius: 999 }}>
        <Icon name={icon} size={sp(16)} color={tealPrimary} />
      </View>
      <View style={{ height: h(6) }} />
      <Text style={{ fontSize: sp(14), fontWeight: '900', color: darkText }}>{value}</Text>
      <View style={{ height: h(2) }} />
      <Text
        style={{
          textAlign: 'center',
          fontSize: sp(9),
          fontWeight: '500',
          color: fc.sub,
          lineHeight: sp(9) * 1.1,
        }}
      >
        {label}
      </Text>
    </View>
  );
}

function QuickActionButton({ icon, label, onTap }: { icon: string; label: string; onTap: () => void }) {
  const fc = useFeedColors();
  const { tint: tealBgLight, text: darkText, border: borderColor } = fc;
  return (
    <Pressable onPress={onTap} style={{ alignItems: 'center' }}>
      <View
        style={{
          width: w(52),
          height: w(52),
          backgroundColor: fc.surface,
          borderRadius: r(16),
          borderWidth: 1,
          borderColor,
          shadowColor: '#000',
          shadowOpacity: 0.02,
          shadowRadius: 3,
          shadowOffset: { width: 0, height: 2 },
          elevation: 1,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <View style={{ padding: r(8), backgroundColor: tealBgLight, borderRadius: 999 }}>
          <Icon name={icon} size={sp(20)} color={tealPrimary} />
        </View>
      </View>
      <View style={{ height: h(6) }} />
      <Text style={{ textAlign: 'center', fontSize: sp(10.5), fontWeight: '600', color: darkText }}>{label}</Text>
    </Pressable>
  );
}
