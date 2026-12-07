/** Port of features/earnings/presentation/screens/earnings_screen.dart. */
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { h, r, sp, w } from '../../../../ui/screen_util';
import { router } from '../../../../ui/router';
import { showDialog, showModalBottomSheet, showSnackBar } from '../../../../ui/overlay';
import { useProviderRef, useWatch } from '../../../../core/state/riverpod';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { HapticService } from '../../../../core/services/haptic_service';
import { AppColors, useAppPalette } from '../../../../core/theme/app_colors';
import { AppTheme } from '../../../../core/theme/app_theme';
import { unreadNotificationsProvider } from '../../../notifications/application/unread_notifications_controller';
import { authControllerProvider } from '../../../auth/application/auth_controller';
import { AuthAuthenticated } from '../../../auth/application/auth_state';
import { walletRepositoryProvider } from '../../../wallet/data/wallet_repository';
import { earningAddonsProvider } from '../../../wallet/application/earning_addons_controller';
import { AddonStatus, EarningAddon } from '../../../wallet/data/models/earning_addon_model';
import { tryParseDateTime } from '../../../history/presentation/screens/history_screen';
import { rupees } from '../../../../core/utils/money';

type Json = Record<string, any>;
type Tab = 'Daily' | 'Weekly' | 'Monthly' | 'Yearly';

const TABS: Tab[] = ['Daily', 'Weekly', 'Monthly', 'Yearly'];
const _months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Shown wherever the backend has no figure at all — never a stand-in number. */
const _noData = '—';

const amber200 = '#FFE082'; // Colors.amber[200]

function _axisLabel(v: number): string {
  return v >= 1000 ? `₹${(v / 1000).toFixed(1)}K` : `₹${Math.round(v)}`;
}

function _n(t: Json, keys: string[]): number {
  for (const k of keys) {
    const v = t[k];
    if (typeof v === 'number') return v;
  }
  return 0;
}

function _s(t: Json, keys: string[]): string {
  for (const k of keys) {
    const v = t[k] == null ? null : String(t[k]).trim();
    if (v != null && v.length > 0) return v;
  }
  return '';
}

const _tripEarning = (t: Json) => _n(t, ['deliveryEarning', 'earningAmount', 'amount']);

/**
 * The stored tip portion of a trip's earning, not derived by subtracting
 * from the total — the stored value is authoritative.
 */
const _tripTip = (t: Json) => _n(t, ['tipAmount', 'tip']);

const _tripDate = (t: Json) => tryParseDateTime(_s(t, ['date', 'deliveredAt', 'completedAt', 'createdAt']));

const pad2 = (n: number) => String(n).padStart(2, '0');
const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/** Dart `DateTime.toIso8601String()` of a local DateTime (no zone suffix). */
function toIso8601String(d: Date): string {
  return (
    `${String(d.getFullYear()).padStart(4, '0')}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T` +
    `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}.${String(d.getMilliseconds()).padStart(3, '0')}`
  );
}

/**
 * Maps the segmented control onto the two different period vocabularies the
 * backend uses: `/earnings` takes today|week|month|all, `/trip-history`
 * takes daily|weekly|monthly.
 */
function _periods(tab: Tab): { earnings: string; trips: string } {
  switch (tab) {
    case 'Weekly':
      return { earnings: 'week', trips: 'weekly' };
    case 'Monthly':
      return { earnings: 'month', trips: 'monthly' };
    case 'Yearly':
      return { earnings: 'all', trips: 'monthly' };
    default:
      return { earnings: 'today', trips: 'daily' };
  }
}

function _showSnack(message: string): void {
  showSnackBar({ message, durationMs: 2000, floating: true });
}

/** Route extra that opens Order History on the same window as this tab. */
function _historyExtra(tab: Tab, date: Date): Record<string, string> | undefined {
  const period = tab === 'Daily' ? 'today' : tab === 'Weekly' ? 'week' : tab === 'Monthly' ? 'month' : null;
  if (period == null) return undefined; // Yearly → History's "All"
  return sameDay(date, new Date()) && period === 'today' ? { period } : { period, date: toIso8601String(date) };
}

const cardShadow = (blur: number, dy: number) => ({
  shadowColor: '#000000',
  shadowOpacity: 0.05,
  shadowRadius: blur / 2,
  shadowOffset: { width: 0, height: dy },
  elevation: blur / 4,
});

export function EarningsScreen() {
  const insets = useSafeAreaInsets();
  const ref = useProviderRef();
  const unreadCount = useWatch(unreadNotificationsProvider);
  const authState = useWatch(authControllerProvider);
  const addonsAsync = useWatch(earningAddonsProvider);
  const c = useAppPalette();

  const [selectedTab, setSelectedTab] = useState<Tab>('Daily');
  const selectedTrendFilter = 'This Week';

  /**
   * Nothing on this screen used to touch the network — every figure
   * (₹1,248.00, 28 orders, 98.5 km, the seven trend bars, two transactions)
   * was written into the widget tree. These fields are now the only source
   * of what is rendered.
   */
  const [loading, setLoading] = useState(true);
  /**
   * The full-screen loader is for the first load only. A pull-to-refresh
   * used to raise it too, swapping the whole page for a spinner and back —
   * the jump, and the lost scroll position. Later loads keep the current
   * content on screen and update it in place.
   */
  const loadedOnce = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState(() => new Date());
  /** `summary` from `GET /food/delivery/earnings`. */
  const [summary, setSummary] = useState<Json>({});
  /**
   * `trips` from `GET /food/delivery/trip-history` for the same period —
   * the transaction list and the trend chart are both derived from it,
   * because no per-day earnings breakdown endpoint exists.
   */
  const [trips, setTrips] = useState<Json[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  // _load reads the latest tab/date synchronously (Dart reads fields after setState).
  const tabRef = useRef<Tab>('Daily');
  const dateRef = useRef(selectedDate);
  const mounted = useRef(true);

  const _load = async (): Promise<void> => {
    if (!loadedOnce.current) setLoading(true);
    loadedOnce.current = true;
    setError(null);

    const repo = ref.read(walletRepositoryProvider);
    const periods = _periods(tabRef.current);
    const iso = toIso8601String(dateRef.current);

    const earningsResult = await repo.getEarnings({ period: periods.earnings });
    const tripsResult = await repo.getTripHistory({ period: periods.trips, date: iso });

    if (!mounted.current) return;

    let nextSummary: Json = {};
    let nextTrips: Json[] = [];
    let nextError: string | null = null;

    earningsResult.when({
      success: (data) => {
        const s = data['summary'];
        nextSummary = s != null && typeof s === 'object' && !Array.isArray(s) ? s : data;
      },
      failure: (e) => {
        nextError = e.message;
      },
    });
    tripsResult.when({
      success: (data) => {
        const list = Array.isArray(data['trips']) ? (data['trips'] as unknown[]) : [];
        nextTrips = list.filter((t): t is Json => t != null && typeof t === 'object' && !Array.isArray(t));
      },
      failure: (e) => {
        nextError ??= e.message;
      },
    });

    setSummary(nextSummary);
    setTrips(nextTrips);
    setError(nextError);
    setLoading(false);
  };

  useEffect(() => {
    mounted.current = true;
    void _load();
    return () => {
      mounted.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const num = (k: string): number | null => (typeof summary[k] === 'number' ? summary[k] : null);
  const totalEarnings = num('totalEarnings') ?? 0;
  const totalOrders = Math.trunc(num('totalOrders') ?? 0);
  // The backend's own split (delivery.service.js `getDeliveryPartnerEarnings`),
  // not a client-side percentage of the total.
  const orderEarning = num('orderEarning') ?? totalEarnings;
  const incentive = num('incentive') ?? 0;
  const otherEarnings = num('otherEarnings') ?? 0;
  // What customers tipped. Absent on an older server build — that's simply
  // "no tips", not an error.
  const tips = num('tips') ?? 0;

  const onlineHoursLabel = (() => {
    const hh = Math.trunc(num('totalHours') ?? 0);
    const mm = Math.trunc(num('totalMinutes') ?? 0);
    if (hh === 0 && mm === 0) return _noData;
    return `${hh}h ${mm}m`;
  })();

  const ratingLabel = (() => {
    const rating = authState instanceof AuthAuthenticated ? authState.user.rating : null;
    return rating == null || rating <= 0 ? _noData : rating.toFixed(1);
  })();

  /**
   * Earnings per day across the selected trip window, for the trend chart.
   * Derived from the trips the backend returned — there is no per-day
   * earnings endpoint, so this is a real aggregation rather than a guess.
   */
  const dailyTotals = (): { day: Date; amount: number }[] => {
    const byDay = new Map<string, number>();
    for (const t of trips) {
      const at = _tripDate(t);
      if (at == null) continue;
      const key = dayKey(at);
      byDay.set(key, (byDay.get(key) ?? 0) + _tripEarning(t));
    }
    // Always render a full week ending on the selected date, so an empty
    // period shows seven zero bars instead of collapsing the chart.
    return Array.from({ length: 7 }, (_, i) => {
      const day = new Date(selectedDate.getFullYear(), selectedDate.getMonth(), selectedDate.getDate() - (6 - i));
      return { day, amount: byDay.get(dayKey(day)) ?? 0 };
    });
  };

  const dateLabel = (() => {
    const d = `${pad2(selectedDate.getDate())} ${_months[selectedDate.getMonth()]} ${selectedDate.getFullYear()}`;
    return sameDay(selectedDate, new Date()) ? `Today, ${d}` : d;
  })();

  const _openDateFilterPicker = async () => {
    const picked = await showDialog<Date>({
      useDefaultContainer: false,
      builder: (close) => (
        <DatePickerDialog
          initialDate={selectedDate}
          firstDate={new Date(2024, 0, 1)}
          lastDate={new Date(2028, 0, 1)}
          onClose={close}
        />
      ),
    });
    // Was a snackbar and nothing else. The date now anchors the query.
    if (picked != null) {
      dateRef.current = picked;
      setSelectedDate(picked);
      void _load();
    }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([_load(), ref.read(earningAddonsProvider.notifier).refresh()]);
    if (mounted.current) setRefreshing(false);
  };

  // ---------------------------------------------------------------------------

  const _buildErrorState = () => {
    const btn = AppTheme.lightTheme.elevatedButtonTheme;
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ padding: r(24), alignItems: 'center' }}>
          <Icon name="error_outline_rounded" size={sp(44)} color={c.textSecondary} />
          <View style={{ height: h(12) }} />
          {/* A server error can run to hundreds of lines; unbounded it
              pushes the retry button off the screen. */}
          <Text numberOfLines={6} style={{ textAlign: 'center', fontSize: sp(13), color: c.textSecondary }}>
            {error ?? 'Something went wrong'}
          </Text>
          <View style={{ height: h(16) }} />
          <Pressable
            onPress={() => void _load()}
            style={{
              backgroundColor: btn.backgroundColor,
              minHeight: btn.minHeight,
              borderRadius: btn.borderRadius,
              paddingHorizontal: 24,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={{ ...btn.textStyle, color: btn.foregroundColor }}>Retry</Text>
          </Pressable>
        </View>
      </View>
    );
  };

  const _periodTitle = selectedTab === 'Daily' ? (sameDay(selectedDate, new Date()) ? "Today's" : dateLabel) : selectedTab;

  /// The parts the server reported, without the empty ones. Their sum is
  /// totalEarnings -- never re-added here. Incentives sit apart, as on the card.
  const _openBreakdown = () => {
    HapticService.light();
    const rows: [string, number][] = [
      ['Delivery pay', orderEarning],
      ...(tips > 0 ? [['Tips from customers', tips] as [string, number]] : []),
      ...(otherEarnings > 0 ? [['Other', otherEarnings] as [string, number]] : []),
    ];
    void showModalBottomSheet({
      isScrollControlled: true,
      backgroundColor: c.surface,
      builder: (close) => (
        <EarningsBreakdownSheet
          title={`${_periodTitle} Earnings`}
          subtitle={`${totalOrders} ${totalOrders === 1 ? 'order' : 'orders'} completed • Online ${onlineHoursLabel}`}
          rows={rows}
          total={totalEarnings}
          incentive={incentive}
          trips={trips}
          onTrip={(t) => {
            close();
            void router.push('/trip-details', t);
          }}
          onViewAll={() => {
            close();
            void router.push('/history', _historyExtra(tabRef.current, dateRef.current));
          }}
        />
      ),
    });
  };

  // 1. Today's Earnings Card Widget
  const _buildEarningsHeroCard = () => (
    <Pressable
      onPress={_openBreakdown}
      style={{
        width: '100%',
        padding: r(16),
        backgroundColor: c.surface,
        borderRadius: r(20),
        ...cardShadow(12, 4),
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: sp(12.5), color: c.textSecondary, fontWeight: '500' }}>
            {selectedTab === 'Daily' ? "Today's Earnings" : `${selectedTab} Earnings`}
          </Text>
          <View style={{ height: h(4) }} />
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text style={{ fontWeight: '900', fontSize: sp(28), color: c.textPrimary, letterSpacing: -0.5 }}>
              {`₹${totalEarnings.toFixed(2)}`}
            </Text>
            <View style={{ width: w(6) }} />
            <Pressable onPress={() => _showSnack('Paid on delivered orders in the selected period')}>
              <Icon name="info_outline_rounded" color={c.textSecondary} size={sp(18)} />
            </Pressable>
          </View>
          <View style={{ height: h(4) }} />
          <Text style={{ fontSize: sp(12), color: c.textSecondary }}>
            {`@ ${totalOrders} ${totalOrders === 1 ? 'Order' : 'Orders'} Completed`}
          </Text>
        </View>

        {/* 3D Wallet Graphic Illustration Widget */}
        <View style={{ width: r(90), height: r(75) }}>
          <View
            style={[
              styles.center,
              { position: 'absolute', left: 0, bottom: h(8), width: r(20), height: r(20), borderRadius: r(10), backgroundColor: Colors.amber },
            ]}
          >
            <Icon name="currency_rupee_rounded" color={Colors.white} size={sp(12)} />
          </View>
          <View
            style={[
              styles.center,
              { position: 'absolute', left: w(12), bottom: 0, width: r(22), height: r(22), borderRadius: r(11), backgroundColor: '#FFB300' },
            ]}
          >
            <Icon name="star_rounded" color={Colors.white} size={sp(13)} />
          </View>
          <View
            style={{
              position: 'absolute',
              right: 0,
              top: (r(75) - r(55)) / 2,
              width: r(65),
              height: r(55),
              backgroundColor: AppColors.primary,
              borderRadius: r(14),
              shadowColor: AppColors.primaryDark,
              shadowOpacity: 0.3,
              shadowRadius: 4,
              shadowOffset: { width: 0, height: 4 },
              elevation: 4,
            }}
          >
            <View
              style={[
                styles.center,
                { position: 'absolute', top: h(6), left: w(10), right: w(10), height: h(18), backgroundColor: withAlpha(Colors.white, 0.35), borderRadius: r(4) },
              ]}
            >
              <Icon name="attach_money_rounded" color={Colors.white} size={sp(14)} />
            </View>
            <View style={{ flex: 1, alignItems: 'flex-end', justifyContent: 'center' }}>
              <View style={{ width: r(14), height: r(14), marginRight: w(8), borderRadius: r(7), backgroundColor: Colors.white }} />
            </View>
          </View>
        </View>
      </View>
      <View style={{ height: h(16) }} />

      {/* Bottom Financial Breakdown Row (Base Fare, Tips, View Breakdown Button) */}
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        {/* Amounts carry no break opportunity ("₹1234.56"), so in a squeezed
            column they overflow rather than wrap — every one of these is
            capped to a single ellipsised line. */}
        <View style={{ flex: 1 }}>
          {/* orderEarning is delivery pay only; tips are reported apart. */}
          <Text numberOfLines={1} style={{ fontSize: sp(11), color: c.textSecondary }}>
            Delivery pay
          </Text>
          <View style={{ height: h(2) }} />
          <Text numberOfLines={1} style={{ fontWeight: '800', fontSize: sp(16), color: AppColors.primaryDark }}>
            {`₹${orderEarning.toFixed(2)}`}
          </Text>
        </View>
        <View style={{ width: w(1), height: h(30), backgroundColor: c.border }} />
        {/* Incentives always hold this slot. Tips get their own row below
            rather than swapping in here, where the longer label had to fit a
            column barely wide enough for the number. */}
        <View style={{ flex: 1, paddingLeft: w(14) }}>
          <Text numberOfLines={1} style={{ fontSize: sp(11), color: c.textSecondary }}>
            Incentives
          </Text>
          <View style={{ height: h(2) }} />
          <Text numberOfLines={1} style={{ fontWeight: '800', fontSize: sp(16), color: AppColors.primaryDark }}>
            {`₹${incentive.toFixed(2)}`}
          </Text>
        </View>
        <Pressable
          onPress={_openBreakdown}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: 40,
            minWidth: 64,
            borderWidth: 1.2,
            borderColor: AppColors.primaryDark,
            borderRadius: r(20),
            paddingHorizontal: w(14),
            paddingVertical: h(8),
          }}
        >
          {/* Shortened: "View Breakdown" took ~130px of a ~296px row,
              starving the two figures beside it. */}
          <Text style={{ color: AppColors.primaryDark, fontWeight: '700', fontSize: sp(11.5) }}>Details</Text>
          <Icon name="chevron_right_rounded" color={AppColors.primaryDark} size={sp(16)} />
        </Pressable>
      </View>
      {/* A tip is the one figure in this card that a customer chose to give,
          not a scheduled rate — worth calling out, and worth hiding outright
          rather than showing a permanent "Tips ₹0" row. */}
      {tips > 0 ? (
        <>
          <View style={{ height: h(10) }} />
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Icon name="volunteer_activism_rounded" size={sp(14)} color={Colors.green700} />
            <View style={{ width: w(6) }} />
            <Text style={{ fontSize: sp(11), color: c.textSecondary }}>Tips from customers</Text>
            <View style={{ flex: 1 }} />
            <Text style={{ fontWeight: '800', fontSize: sp(13), color: Colors.green700 }}>{`+₹${tips.toFixed(2)}`}</Text>
          </View>
        </>
      ) : null}
    </Pressable>
  );

  // 2. Performance Overview Card Widget
  const _buildPerformanceOverviewCard = () => (
    <View style={{ width: '100%', padding: r(16), backgroundColor: c.surface, borderRadius: r(20), ...cardShadow(10, 3) }}>
      <Text style={{ fontWeight: '800', fontSize: sp(15), color: c.textPrimary }}>Performance Overview</Text>
      <View style={{ height: h(14) }} />

      {/* 4-Stat Metric Horizontal Row */}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <MetricItem
          icon="two_wheeler_rounded"
          bgColor={AppColors.primaryLight}
          iconColor={AppColors.primaryDark}
          value={`${totalOrders}`}
          label="Orders"
        />
        <MetricItem
          icon="currency_rupee_rounded"
          bgColor={AppColors.primaryLight}
          iconColor={AppColors.primaryDark}
          value={totalOrders > 0 ? `${rupees((totalEarnings / totalOrders))}` : _noData}
          label="Avg / Order"
        />
        {/* The earnings endpoint returns totalHours/totalMinutes but hardcodes
            them to 0 server-side, so this reads '—' rather than the '8h 45m'
            that used to be painted here regardless. */}
        <MetricItem
          icon="access_time_rounded"
          bgColor={AppColors.successBg}
          iconColor={AppColors.successText}
          value={onlineHoursLabel}
          label="Online Hours"
        />
        <MetricItem
          icon="star_rounded"
          bgColor={AppColors.pendingBg}
          iconColor={AppColors.rating}
          value={ratingLabel}
          label="Rating"
        />
      </View>
      <View style={{ height: h(12) }} />
    </View>
  );

  // 3. Earnings Trend Bar Chart Card Widget
  const _buildEarningsTrendCard = () => {
    // Real per-day totals, aggregated from the trips the backend returned.
    const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const today = new Date();
    const days = dailyTotals().map((e) => ({
      day: weekdays[(e.day.getDay() + 6) % 7],
      date: `${pad2(e.day.getDate())} ${_months[e.day.getMonth()]}`,
      amount: e.amount,
      active: sameDay(e.day, today),
    }));

    // Axis scales to the data instead of a fixed ₹1.5K ceiling.
    const peak = days.reduce((m, d) => (d.amount > m ? d.amount : m), 0);
    const hasEarnings = peak > 0;
    const maxVal = hasEarnings ? peak : 1.0;
    const axisStyle = { fontSize: sp(9), color: c.textSecondary };

    return (
      <View style={{ width: '100%', padding: r(16), backgroundColor: c.surface, borderRadius: r(20), ...cardShadow(10, 3) }}>
        {/* Header Row */}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={{ fontWeight: '800', fontSize: sp(15), color: c.textPrimary }}>Earnings Trend</Text>
          <Pressable
            onPress={() => {
              HapticService.light();
              _showSnack('Showing trend for This Week');
            }}
          >
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                paddingHorizontal: w(10),
                paddingVertical: h(5),
                borderRadius: r(16),
                borderWidth: 1,
                borderColor: c.border,
              }}
            >
              <Text style={{ fontSize: sp(11), fontWeight: '600', color: c.textSecondary }}>{selectedTrendFilter}</Text>
              <View style={{ width: w(4) }} />
              <Icon name="keyboard_arrow_down_rounded" color={c.textSecondary} size={sp(16)} />
            </View>
          </Pressable>
        </View>
        <View style={{ height: h(16) }} />

        {!hasEarnings ? (
          <View style={{ paddingVertical: h(34), alignItems: 'center' }}>
            <Icon name="bar_chart_rounded" size={sp(40)} color={c.border} />
            <View style={{ height: h(10) }} />
            <Text style={{ fontSize: sp(13), fontWeight: '700', color: c.textPrimary }}>
              No earnings in this period
            </Text>
            <View style={{ height: h(4) }} />
            <Text style={{ fontSize: sp(11.5), color: c.textSecondary }}>
              Completed deliveries will chart here.
            </Text>
          </View>
        ) : (
          // Bar Chart Grid Area
          <View style={{ height: h(160), flexDirection: 'row', alignItems: 'flex-end' }}>
            {/* Y-Axis Labels */}
            <View style={{ alignSelf: 'stretch', justifyContent: 'space-between', alignItems: 'flex-end' }}>
              {/* Hidden when there is nothing to scale to — three rounded
                  labels all read "₹1" on an empty week. */}
              {hasEarnings ? (
                <>
                  <Text style={axisStyle}>{_axisLabel(maxVal)}</Text>
                  <Text style={axisStyle}>{_axisLabel((maxVal * 2) / 3)}</Text>
                  <Text style={axisStyle}>{_axisLabel(maxVal / 3)}</Text>
                  <Text style={axisStyle}>₹0</Text>
                </>
              ) : null}
            </View>
            <View style={{ width: w(8) }} />

            {/* Chart Bars Area */}
            <View style={{ flex: 1, alignSelf: 'stretch' }}>
              {/* Horizontal Guide Lines */}
              <View style={[StyleSheet.absoluteFill, { justifyContent: 'space-between' }]}>
                {Array.from({ length: 4 }, (_, i) => (
                  <View key={i} style={{ height: h(1), backgroundColor: c.border }} />
                ))}
              </View>

              {/* Bars Row */}
              <View style={{ flex: 1, flexDirection: 'row', justifyContent: 'space-around', alignItems: 'stretch' }}>
                {days.map((data, i) => {
                  const amount = data.amount;
                  const isToday = data.active;
                  const barRatio = Math.min(1, Math.max(0, amount / maxVal));
                  return (
                    <View key={i} style={{ justifyContent: 'flex-end', alignItems: 'center' }}>
                      {/* Amount Tooltip */}
                      {amount > 0 ? (
                        <Text
                          numberOfLines={1}
                          style={{
                            fontSize: sp(8.5),
                            fontWeight: isToday ? '900' : '700',
                            color: isToday ? AppColors.primaryDark : AppColors.primaryDark,
                          }}
                        >
                          {`${rupees(amount)}`}
                        </Text>
                      ) : (
                        <Text style={{ fontSize: sp(8.5), color: c.textSecondary }}>₹0</Text>
                      )}
                      <View style={{ height: h(4) }} />

                      {/* Bar Graphic. Height comes from whatever the column has
                          left after the labels, not a fixed 120.h — that plus
                          the labels came to more than the 160.h chart area, so
                          the tallest bar overflowed. */}
                      <Bar
                        ratio={barRatio}
                        color={isToday ? AppColors.primaryDark : amount > 0 ? AppColors.primary : c.border}
                      />
                      <View style={{ height: h(6) }} />

                      {/* X-Axis Labels */}
                      <Text
                        numberOfLines={1}
                        style={{
                          fontSize: sp(10),
                          fontWeight: isToday ? '800' : '500',
                          color: isToday ? c.textPrimary : c.textSecondary,
                        }}
                      >
                        {data.day}
                      </Text>
                      <Text numberOfLines={1} style={{ fontSize: sp(8.5), color: c.textSecondary }}>
                        {data.date}
                      </Text>
                    </View>
                  );
                })}
              </View>
            </View>
          </View>
        )}
      </View>
    );
  };

  // 4. Recent Transactions Card Widget
  const _buildRecentTransactionsCard = () => {
    // The five most recent real trips for the selected period.
    const transactions = trips.slice(0, 5).map((t) => {
      const at = _tripDate(t);
      const hour12 = at == null ? '' : pad2(at.getHours() % 12 === 0 ? 12 : at.getHours() % 12);
      const method = _s(t, ['paymentMethod']).toLowerCase();
      return {
        trip: t,
        id: `Order #${_s(t, ['orderId', 'id', '_id'])}`,
        time: at == null ? '' : `${hour12}:${pad2(at.getMinutes())} ${at.getHours() < 12 ? 'AM' : 'PM'}`,
        payment: method === 'cash' ? 'Cash on Delivery' : 'Prepaid',
        amount: `+₹${_tripEarning(t).toFixed(2)}`,
        tip: _tripTip(t) > 0 ? `incl. ${rupees(_tripTip(t))} tip` : '',
        date: at == null ? '' : `${pad2(at.getDate())} ${_months[at.getMonth()]} ${at.getFullYear()}`,
      };
    });

    return (
      <View style={{ width: '100%', padding: r(16), backgroundColor: c.surface, borderRadius: r(20), ...cardShadow(10, 3) }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={{ fontWeight: '800', fontSize: sp(15), color: c.textPrimary }}>Recent Transactions</Text>
          <Pressable
            onPress={() => {
              HapticService.light();
              void router.push('/history', _historyExtra(tabRef.current, dateRef.current));
            }}
            style={{ flexDirection: 'row', alignItems: 'center' }}
          >
            <Text style={{ color: AppColors.primaryDark, fontWeight: '700', fontSize: sp(12) }}>View All</Text>
            <Icon name="chevron_right_rounded" color={AppColors.primaryDark} size={sp(16)} />
          </Pressable>
        </View>
        <View style={{ height: h(12) }} />

        {transactions.length === 0 ? (
          <View style={{ paddingVertical: h(20), alignItems: 'center' }}>
            <Text style={{ fontSize: sp(12), color: c.textSecondary }}>No deliveries in this period</Text>
          </View>
        ) : (
          transactions.map((tx, index) => (
            <React.Fragment key={index}>
              {index > 0 ? (
                <View style={{ height: h(18), justifyContent: 'center' }}>
                  <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.border }} />
                </View>
              ) : null}
              <Pressable
                onPress={() => {
                  HapticService.light();
                  void router.push('/trip-details', tx.trip);
                }}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', opacity: pressed ? 0.6 : 1 })}
              >
                <View style={{ padding: r(10), borderRadius: 999, backgroundColor: withAlpha(AppColors.primary, c.isDark ? 0.2 : 0.1) }}>
                  <Icon name="account_balance_wallet_rounded" color={AppColors.primaryDark} size={sp(18)} />
                </View>
                <View style={{ width: w(12) }} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: '800', fontSize: sp(13.5), color: c.textPrimary }}>{tx.id}</Text>
                  <View style={{ height: h(2) }} />
                  <Text style={{ fontSize: sp(11), color: c.textSecondary }}>{`${tx.time} • ${tx.payment}`}</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={{ fontWeight: '900', fontSize: sp(14), color: AppColors.primaryDark }}>{tx.amount}</Text>
                  {tx.tip.length > 0 ? (
                    <Text style={{ fontSize: sp(9.5), color: Colors.green700, fontWeight: '700' }}>{tx.tip}</Text>
                  ) : null}
                  <View style={{ height: h(2) }} />
                  <Text style={{ fontSize: sp(10), color: c.textSecondary }}>{tx.date}</Text>
                </View>
                <View style={{ width: w(6) }} />
                <Icon name="chevron_right_rounded" color={c.textSecondary} size={sp(18)} />
              </Pressable>
            </React.Fragment>
          ))
        )}
      </View>
    );
  };

  // 5. Incentive / Weekly Goal Banner Card Widget
  //
  // Every live incentive, from GET /food/delivery/earning-addons/active via
  // earningAddonsProvider. Was a single banner for the first offer, reading
  // fields the server never sends and measuring it against this screen's
  // selected period — so no offer ever showed real progress.
  const _buildIncentives = (addons: EarningAddon[]) => {
    if (addons.length === 0) return null;
    return (
      <View>
        {addons.map((a, i) => (
          <React.Fragment key={a.id || i}>
            <IncentiveCard a={a} />
            <View style={{ height: h(10) }} />
          </React.Fragment>
        ))}
      </View>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      {/* 1. Dark Teal Top Header & Filter Bar */}
      <LinearGradient
        colors={[AppColors.primaryDark, AppColors.primary]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ width: '100%', paddingTop: insets.top }}
      >
        <View style={{ paddingLeft: w(16), paddingRight: w(16), paddingTop: h(10), paddingBottom: h(16), alignItems: 'center' }}>
          {/* Top Bar: Title & Notification Bell */}
          <View style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch' }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '900', fontSize: sp(22), color: Colors.white, lineHeight: sp(22) * 1.1 }}>
                Earnings
              </Text>
              <View style={{ height: h(2) }} />
              <Text style={{ fontSize: sp(12), color: Colors.white70 }}>Track your earnings and performance</Text>
            </View>
            <Pressable
              onPress={() => {
                HapticService.light();
                void router.push('/notifications');
              }}
            >
              <View
                style={[
                  styles.center,
                  { width: r(38), height: r(38), borderRadius: r(19), backgroundColor: withAlpha(Colors.white, 0.15) },
                ]}
              >
                <Icon name="notifications_none_rounded" color={Colors.white} size={sp(22)} />
              </View>
              {/* Unread notifications — this was wired to the order count, so
                  it sat at "0" on a bell. */}
              {unreadCount > 0 ? (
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
                      borderRadius: 999,
                      backgroundColor: AppColors.error,
                    },
                  ]}
                >
                  <Text style={{ color: Colors.white, fontSize: sp(9), fontWeight: '900' }}>
                    {unreadCount > 99 ? '99+' : `${unreadCount}`}
                  </Text>
                </View>
              ) : null}
            </Pressable>
          </View>
          <View style={{ height: h(16) }} />

          {/* Segmented Control Filter Tabs (Daily, Weekly, Monthly, Yearly) */}
          <View
            style={{
              flexDirection: 'row',
              alignSelf: 'stretch',
              padding: r(4),
              backgroundColor: withAlpha(Colors.black, 0.25),
              borderRadius: r(24),
              borderWidth: 1,
              borderColor: withAlpha(Colors.white, 0.15),
            }}
          >
            {TABS.map((tab) => {
              const isSelected = selectedTab === tab;
              return (
                <Pressable
                  key={tab}
                  style={{ flex: 1 }}
                  onPress={() => {
                    HapticService.light();
                    tabRef.current = tab;
                    setSelectedTab(tab);
                    void _load();
                  }}
                >
                  {/* RN: AnimatedContainer's 200ms colour fade is an instant swap. */}
                  <View
                    style={{
                      paddingVertical: h(8),
                      alignItems: 'center',
                      backgroundColor: isSelected ? Colors.white : Colors.transparent,
                      borderRadius: r(20),
                    }}
                  >
                    <Text
                      style={{
                        fontWeight: isSelected ? '800' : '500',
                        fontSize: sp(13),
                        color: isSelected ? AppColors.primaryDark : Colors.white70,
                      }}
                    >
                      {tab}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
          {/* Breathing room between the period tabs and the date button —
              they sat flush against each other. */}
          <View style={{ height: h(12) }} />

          {/* Date Selector Dropdown Button */}
          <Pressable onPress={() => void _openDateFilterPicker()}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                paddingHorizontal: w(16),
                paddingVertical: h(7),
                backgroundColor: withAlpha(Colors.white, 0.15),
                borderRadius: r(20),
                borderWidth: 1,
                borderColor: withAlpha(Colors.white, 0.25),
              }}
            >
              <Icon name="calendar_today_rounded" color={Colors.white} size={sp(14)} />
              <View style={{ width: w(6) }} />
              <Text style={{ color: Colors.white, fontWeight: '700', fontSize: sp(12.5) }}>{dateLabel}</Text>
              <View style={{ width: w(4) }} />
              <Icon name="keyboard_arrow_down_rounded" color={Colors.white} size={sp(18)} />
            </View>
          </Pressable>
        </View>
      </LinearGradient>

      {/* 2. Scrollable Body Content */}
      <View style={{ flex: 1 }}>
        {loading ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <ActivityIndicator size="large" color={AppColors.primary} />
          </View>
        ) : error != null ? (
          _buildErrorState()
        ) : (
          <ScrollView
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => void onRefresh()}
                colors={[AppColors.primary]}
                tintColor={AppColors.primary}
              />
            }
            // Bottom value clears MainScreen's navigation bar.
            contentContainerStyle={{ paddingLeft: w(16), paddingRight: w(16), paddingTop: h(16), paddingBottom: h(96) }}
          >
            {/* Hero Card: Today's Earnings Card */}
            {_buildEarningsHeroCard()}
            <View style={{ height: h(14) }} />
            {/* Performance Overview Card */}
            {_buildPerformanceOverviewCard()}
            <View style={{ height: h(14) }} />
            {/* Earnings Trend Bar Chart Card */}
            {_buildEarningsTrendCard()}
            <View style={{ height: h(14) }} />
            {/* Recent Transactions Card */}
            {_buildRecentTransactionsCard()}
            <View style={{ height: h(14) }} />
            {/* Weekly Goal / Incentive Banner Card */}
            {_buildIncentives(addonsAsync.value ?? [])}
            <View style={{ height: h(16) }} />
          </ScrollView>
        )}
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------

function EarningsBreakdownSheet({
  title,
  subtitle,
  rows,
  total,
  incentive,
  trips,
  onTrip,
  onViewAll,
}: {
  title: string;
  subtitle: string;
  rows: [string, number][];
  total: number;
  incentive: number;
  trips: Json[];
  onTrip: (t: Json) => void;
  onViewAll: () => void;
}) {
  const c = useAppPalette();
  const insets = useSafeAreaInsets();
  const line = (label: string, value: string, bold = false, color = c.textPrimary) => (
    <View key={label} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: h(7) }}>
      <Text style={{ flex: 1, fontSize: sp(13), color: bold ? c.textPrimary : c.textSecondary, fontWeight: bold ? '800' : '500' }}>
        {label}
      </Text>
      <Text style={{ fontSize: sp(bold ? 15 : 13.5), fontWeight: bold ? '900' : '700', color }}>{value}</Text>
    </View>
  );
  return (
    <View style={{ paddingHorizontal: w(20), paddingTop: h(18), paddingBottom: h(16) + insets.bottom, maxHeight: '100%' }}>
      <Text style={{ fontSize: sp(17), fontWeight: '800', color: c.textPrimary }}>{title}</Text>
      <Text style={{ fontSize: sp(12), color: c.textSecondary, marginTop: h(2) }}>{subtitle}</Text>
      <View style={{ height: h(12) }} />
      {rows.map(([label, v]) => line(label, `₹${v.toFixed(2)}`))}
      <View style={{ height: 1, backgroundColor: c.border, marginVertical: h(4) }} />
      {line('Total earnings', `₹${total.toFixed(2)}`, true, AppColors.primaryDark)}
      {incentive > 0 ? line('Incentives (credited separately)', `₹${incentive.toFixed(2)}`, false, Colors.green700) : null}
      <View style={{ height: h(12) }} />
      <Text style={{ fontSize: sp(13), fontWeight: '800', color: c.textPrimary }}>
        {trips.length === 0 ? 'No deliveries in this period' : `Deliveries (${trips.length})`}
      </Text>
      <ScrollView style={{ maxHeight: h(260) }}>
        {trips.map((t, i) => {
          const at = _tripDate(t);
          const store = _s(t, ['restaurantName', 'restaurant']);
          return (
            <Pressable
              key={_s(t, ['id', '_id', 'orderId']) || i}
              onPress={() => onTrip(t)}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                paddingVertical: h(9),
                borderBottomWidth: StyleSheet.hairlineWidth,
                borderBottomColor: c.border,
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={{ fontSize: sp(12.5), fontWeight: '700', color: c.textPrimary }}>
                  {`#${_s(t, ['orderId', 'id', '_id'])}`}
                </Text>
                <Text numberOfLines={1} style={{ fontSize: sp(11), color: c.textSecondary }}>
                  {[store, at == null ? '' : `${pad2(at.getDate())} ${_months[at.getMonth()]}, ${pad2(at.getHours() % 12 || 12)}:${pad2(at.getMinutes())} ${at.getHours() < 12 ? 'AM' : 'PM'}`]
                    .filter((x) => x.length > 0)
                    .join(' • ')}
                </Text>
              </View>
              <Text style={{ fontSize: sp(13), fontWeight: '800', color: AppColors.primaryDark }}>{`+₹${_tripEarning(t).toFixed(2)}`}</Text>
              <Icon name="chevron_right_rounded" color={c.textSecondary} size={sp(18)} />
            </Pressable>
          );
        })}
      </ScrollView>
      <View style={{ height: h(14) }} />
      <Pressable
        onPress={onViewAll}
        style={{ height: h(46), borderRadius: r(14), backgroundColor: AppColors.primary, alignItems: 'center', justifyContent: 'center' }}
      >
        <Text style={{ color: Colors.white, fontWeight: '700', fontSize: sp(14) }}>View in Order History</Text>
      </Pressable>
    </View>
  );
}

function MetricItem({
  icon,
  bgColor,
  iconColor,
  value,
  label,
}: {
  icon: string;
  bgColor: string;
  iconColor: string;
  value: string;
  label: string;
}) {
  const c = useAppPalette();
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <View style={{ padding: r(10), borderRadius: 999, backgroundColor: bgColor }}>
        <Icon name={icon} color={iconColor} size={sp(20)} />
      </View>
      <View style={{ height: h(6) }} />
      <Text numberOfLines={1} style={{ fontWeight: '900', fontSize: sp(13.5), color: c.textPrimary }}>
        {value}
      </Text>
      <View style={{ height: h(2) }} />
      <Text numberOfLines={1} style={{ fontSize: sp(10.5), color: c.textSecondary }}>
        {label}
      </Text>
    </View>
  );
}

/** Flutter's Expanded + LayoutBuilder + AnimatedContainer(300ms) bar. */
function Bar({ ratio, color }: { ratio: number; color: string }) {
  const [full, setFull] = useState(0);
  const height = useRef(new Animated.Value(0)).current;
  const target = Math.min(full, Math.max(2.0, full * ratio));
  const first = useRef(true);

  useEffect(() => {
    if (full <= 0) return;
    if (first.current) {
      first.current = false;
      height.setValue(target);
      return;
    }
    Animated.timing(height, { toValue: target, duration: 300, useNativeDriver: false }).start();
  }, [target, full, height]);

  return (
    <View style={{ flex: 1, justifyContent: 'flex-end', alignItems: 'center' }} onLayout={(e) => setFull(e.nativeEvent.layout.height)}>
      <Animated.View
        style={{ width: w(22), height, backgroundColor: color, borderTopLeftRadius: r(6), borderTopRightRadius: r(6) }}
      />
    </View>
  );
}

export function IncentiveCard({ a }: { a: EarningAddon }) {
  const c = useAppPalette();
  return (
    <View
      style={{
        width: '100%',
        padding: r(14),
        backgroundColor: c.isDark ? withAlpha('#FFB300', 0.12) : '#FFF9E6',
        borderRadius: r(20),
        borderWidth: 1,
        borderColor: c.isDark ? withAlpha('#FFB300', 0.35) : amber200,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ padding: r(8), borderRadius: 999, backgroundColor: '#FFB300' }}>
          <Icon name={a.isOnlineHours ? 'timer_rounded' : 'star_rounded'} color={Colors.white} size={sp(16)} />
        </View>
        <View style={{ width: w(10) }} />
        <Text numberOfLines={1} style={{ flex: 1, fontWeight: '800', fontSize: sp(13.5), color: c.textPrimary }}>
          {a.title.length > 0 ? a.title : 'Incentive'}
        </Text>
        <View style={{ width: w(8) }} />
        <StatusBadge status={a.status} />
      </View>
      {a.description.length > 0 ? (
        <>
          <View style={{ height: h(6) }} />
          <Text style={{ fontSize: sp(11), color: c.textSecondary }}>{a.description}</Text>
        </>
      ) : null}
      <View style={{ height: h(10) }} />
      <View style={{ height: h(6), borderRadius: r(4), overflow: 'hidden', backgroundColor: c.border }}>
        <View style={{ width: `${a.progress * 100}%`, height: '100%', backgroundColor: AppColors.primaryDark }} />
      </View>
      <View style={{ height: h(6) }} />
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text style={{ fontWeight: '700', fontSize: sp(11.5), color: c.textPrimary }}>{a.progressLabel}</Text>
        <View style={{ flex: 1 }} />
        <Text style={{ fontWeight: '900', fontSize: sp(14), color: c.textPrimary }}>{`${rupees(a.targetAmount)}`}</Text>
      </View>
      <View style={{ height: h(4) }} />
      <Text style={{ fontSize: sp(11), color: c.textSecondary }}>{_incentiveSubtitle(a)}</Text>
    </View>
  );
}

function StatusBadge({ status }: { status: AddonStatus }) {
  const [label, color] = ((): [string, string] => {
    switch (status) {
      case AddonStatus.inProgress:
        return ['In progress', AppColors.primaryDark];
      case AddonStatus.pendingApproval:
        return ['Awaiting approval', '#B45309'];
      case AddonStatus.credited:
        return ['Paid ✓', '#15803D'];
      case AddonStatus.rejected:
        return ['Not approved', '#DC2626'];
    }
  })();
  return (
    <View style={{ paddingHorizontal: w(8), paddingVertical: h(3), backgroundColor: withAlpha(color, 0.12), borderRadius: r(10) }}>
      <Text style={{ color, fontSize: sp(10.5), fontWeight: '800' }}>{label}</Text>
    </View>
  );
}

function _incentiveSubtitle(a: EarningAddon): string {
  switch (a.status) {
    case AddonStatus.inProgress: {
      const ends = _endsIn(a.validTill);
      return ends.length === 0 ? a.ctaLabel : `${a.ctaLabel} · ${ends}`;
    }
    case AddonStatus.pendingApproval:
      return 'Target reached! Reward is awaiting approval.';
    case AddonStatus.credited:
      return `${rupees(a.targetAmount)} added to your pocket`;
    case AddonStatus.rejected:
      return a.rejectedReason.length === 0 ? 'Not approved' : `Not approved: ${a.rejectedReason}`;
  }
}

function _endsIn(t: Date | null): string {
  if (t == null) return '';
  const ms = t.getTime() - Date.now();
  if (ms < 0) return 'Ended';
  const inMinutes = Math.trunc(ms / 60000);
  const inHours = Math.trunc(inMinutes / 60);
  const inDays = Math.trunc(inHours / 24);
  if (inDays >= 1) return `Ends in ${inDays}d ${inHours % 24}h`;
  if (inHours >= 1) return `Ends in ${inHours}h ${inMinutes % 60}m`;
  return `Ends in ${inMinutes}m`;
}

// ---------------------------------------------------------------------------
// showDatePicker — Material calendar dialog, themed with
// ColorScheme.light(primary: AppColors.primaryDark, onPrimary: white,
// onSurface: black87). (Same dialog as history_screen, which keeps it private.)
// ---------------------------------------------------------------------------

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function DatePickerDialog({
  initialDate,
  firstDate,
  lastDate,
  onClose,
}: {
  initialDate: Date;
  firstDate: Date;
  lastDate: Date;
  onClose: (result?: Date) => void;
}) {
  const c = useAppPalette();
  const primary = AppColors.primaryDark;
  const onSurface = c.textPrimary;
  const today = new Date();
  const [selected, setSelected] = useState(new Date(initialDate.getFullYear(), initialDate.getMonth(), initialDate.getDate()));
  const [month, setMonth] = useState(new Date(initialDate.getFullYear(), initialDate.getMonth(), 1));

  const first = new Date(firstDate.getFullYear(), firstDate.getMonth(), firstDate.getDate());
  const last = new Date(lastDate.getFullYear(), lastDate.getMonth(), lastDate.getDate());
  const canPrev = new Date(month.getFullYear(), month.getMonth(), 0) >= first;
  const canNext = new Date(month.getFullYear(), month.getMonth() + 1, 1) <= last;

  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells: (Date | null)[] = [];
  for (let i = 0; i < month.getDay(); i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(month.getFullYear(), month.getMonth(), d));
  while (cells.length % 7 !== 0) cells.push(null);

  return (
    <View style={{ width: 328, backgroundColor: c.surface, borderRadius: 28, overflow: 'hidden' }}>
      <View style={{ paddingHorizontal: 24, paddingTop: 16, paddingBottom: 12 }}>
        <Text style={{ fontSize: 14, fontWeight: '500', color: c.textSecondary }}>Select date</Text>
        <Text style={{ fontSize: 32, color: onSurface, marginTop: 28 }}>
          {`${DAY_NAMES[selected.getDay()]}, ${_months[selected.getMonth()]} ${selected.getDate()}`}
        </Text>
      </View>
      <View style={{ height: 1, backgroundColor: c.border }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 24, paddingRight: 4, height: 52 }}>
        <Text style={{ flex: 1, fontSize: 14, fontWeight: '500', color: onSurface }}>
          {`${MONTH_NAMES[month.getMonth()]} ${month.getFullYear()}`}
        </Text>
        <Pressable
          disabled={!canPrev}
          onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
          style={styles.navBtn}
        >
          <Icon name="chevron_left" size={24} color={canPrev ? onSurface : withAlpha(c.textPrimary, 0.26)} />
        </Pressable>
        <Pressable
          disabled={!canNext}
          onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
          style={styles.navBtn}
        >
          <Icon name="chevron_right" size={24} color={canNext ? onSurface : withAlpha(c.textPrimary, 0.26)} />
        </Pressable>
      </View>
      <View style={{ paddingHorizontal: 12 }}>
        <View style={{ flexDirection: 'row' }}>
          {WEEKDAYS.map((d, i) => (
            <View key={i} style={styles.cell}>
              <Text style={{ fontSize: 12, color: onSurface }}>{d}</Text>
            </View>
          ))}
        </View>
        {Array.from({ length: cells.length / 7 }, (_, row) => (
          <View key={row} style={{ flexDirection: 'row' }}>
            {cells.slice(row * 7, row * 7 + 7).map((d, i) => {
              if (d == null) return <View key={i} style={styles.cell} />;
              const enabled = d >= first && d <= last;
              const isSel = sameDay(d, selected);
              const isToday = sameDay(d, today);
              return (
                <Pressable key={i} disabled={!enabled} onPress={() => setSelected(d)} style={styles.cell}>
                  <View
                    style={[
                      styles.center,
                      {
                        width: 40,
                        height: 40,
                        borderRadius: 20,
                        backgroundColor: isSel ? primary : 'transparent',
                        borderWidth: isToday && !isSel ? 1 : 0,
                        borderColor: primary,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 14,
                        color: isSel ? Colors.white : !enabled ? withAlpha(c.textPrimary, 0.26) : isToday ? primary : onSurface,
                      }}
                    >
                      {d.getDate()}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: 12, paddingVertical: 8 }}>
        <Pressable onPress={() => onClose(undefined)} style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
          <Text style={{ fontSize: 14, fontWeight: '500', color: primary }}>Cancel</Text>
        </Pressable>
        <Pressable onPress={() => onClose(selected)} style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
          <Text style={{ fontSize: 14, fontWeight: '500', color: primary }}>OK</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  navBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  cell: { flex: 1, height: 40, alignItems: 'center', justifyContent: 'center' },
});
