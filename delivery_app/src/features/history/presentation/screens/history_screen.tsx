import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, FlatList, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text, TextInput } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { h, r, sp, w } from '../../../../ui/screen_util';
import { router, useGoRouterState } from '../../../../ui/router';
import { showDialog } from '../../../../ui/overlay';
import { useProviderRef } from '../../../../core/state/riverpod';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { useAppTheme } from '../../../../presentation/branding/app_theme';
import { useAppPalette } from '../../../../core/theme/app_colors';
import { HapticService } from '../../../../core/services/haptic_service';
import { walletRepositoryProvider } from '../../../wallet/data/wallet_repository';
import { AppColors } from '../../../../core/theme/app_colors';

type Trip = Record<string, any>;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Dart `DateTime.tryParse(raw)?.toLocal()`: ISO-8601 only (JS `Date` parses far
 * more, e.g. "12 Jan" → 2001), and a date-only / zone-less string is local time.
 * Shared with trip_detail_screen.
 */
export function tryParseDateTime(raw: string | null | undefined): Date | null {
  const s = (raw ?? '').trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?(Z|[+-]\d{2}:?\d{2})?)?$/i.exec(s);
  if (!m) return null;
  if (m[4] == null) return new Date(+m[1], +m[2] - 1, +m[3]);
  const d = new Date(s.replace(' ', 'T'));
  return isNaN(d.getTime()) ? null : d;
}

/** Dart `DateTime.toIso8601String()` of a local DateTime (no zone suffix). */
function toIso8601String(d: Date): string {
  const p = (n: number, l = 2) => String(n).padStart(l, '0');
  return (
    `${p(d.getFullYear(), 4)}-${p(d.getMonth() + 1)}-${p(d.getDate())}T` +
    `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`
  );
}

/** The chips read Delivered/Cancelled; the backend filter expects
 * Completed/Cancelled (see `normalizeStatusFilter` in delivery.service.js). */
function backendStatus(chip: string): string {
  return chip === 'Delivered' ? 'Completed' : chip;
}

/** Trip DTO helpers — the backend sends several aliases per field
 * (`restaurantName`/`restaurant`, `deliveryEarning`/`earningAmount`), so
 * read them the same way [TripDetailScreen] does. */
function _s(t: Trip, keys: string[]): string {
  for (const k of keys) {
    const v = t[k] == null ? null : String(t[k]).trim();
    if (v != null && v.length > 0) return v;
  }
  return '';
}

function _n(t: Trip, keys: string[]): number {
  for (const k of keys) {
    const v = t[k];
    if (typeof v === 'number') return v;
  }
  return 0;
}

/** The displayed date+time, formatted in the device's own timezone rather
 * than the pre-formatted `time` string the server also sends. */
function _when(t: Trip): string {
  const raw = _s(t, ['date', 'deliveredAt', 'completedAt', 'createdAt']);
  const at = tryParseDateTime(raw);
  if (at == null) return _s(t, ['time']);
  const hour = at.getHours();
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  return (
    `${String(at.getDate()).padStart(2, '0')} ${MONTHS[at.getMonth()]} ` +
    `${at.getFullYear()}, ${String(hour12).padStart(2, '0')}:` +
    `${String(at.getMinutes()).padStart(2, '0')} ` +
    `${hour < 12 ? 'AM' : 'PM'}`
  );
}

/** Date filter. 'all' sends no date; the rest anchor the backend range on [date]. */
type Period = 'all' | 'daily' | 'weekly' | 'monthly';
interface DateFilter {
  period: Period;
  date: Date;
  /** A day the rider picked on the calendar, rather than a preset chip. */
  custom: boolean;
}

const DATE_CHIPS: { label: string; period: Period }[] = [
  { label: 'All', period: 'all' },
  { label: 'Today', period: 'daily' },
  { label: 'This Week', period: 'weekly' },
  { label: 'This Month', period: 'monthly' },
];

/** Route extra: `router.push('/history', { period: 'today' | 'week' | 'month', date?: ISO })`. */
function _initialFilter(extra: unknown): DateFilter {
  const e = extra != null && typeof extra === 'object' ? (extra as Record<string, any>) : {};
  const date = (typeof e['date'] === 'string' ? tryParseDateTime(e['date']) : null) ?? new Date();
  const p = String(e['period'] ?? '').toLowerCase();
  const period: Period =
    p === 'today' || p === 'daily' ? 'daily' : p === 'week' || p === 'weekly' ? 'weekly' : p === 'month' || p === 'monthly' ? 'monthly' : 'all';
  return { period, date, custom: period === 'daily' && e['date'] != null };
}

const _tripKey = (t: Trip) => _s(t, ['id', '_id', 'orderId']);
const _tripTime = (t: Trip) => tryParseDateTime(_s(t, ['date', 'deliveredAt', 'completedAt', 'createdAt']))?.getTime() ?? 0;

/** Customer name under whichever key the backend sends it. */
function _customerName(t: Trip): string {
  const c = t['customer'] != null && typeof t['customer'] === 'object' ? (t['customer'] as Trip) : {};
  const u = t['user'] != null && typeof t['user'] === 'object' ? (t['user'] as Trip) : {};
  return _s(t, ['customerName', 'userName']) || _s(c, ['name', 'fullName']) || _s(u, ['name', 'fullName']);
}

/** Search box: customer name or order id (short or raw). */
export function tripMatchesQuery(t: Trip, rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase().replace(/^#/, '');
  if (q.length === 0) return true;
  return [_customerName(t), _s(t, ['orderId']), _s(t, ['id', '_id'])].some((v) => v.toLowerCase().includes(q));
}

export function HistoryScreen() {
  const ref = useProviderRef();
  const insets = useSafeAreaInsets();
  const c = useAppPalette();
  const routeExtra = useGoRouterState().extra;

  const [selectedStatus, setSelectedStatus] = useState('All'); // 'All', 'Delivered', 'Cancelled'
  // Defaults to every trip; Earnings/Home may open it pre-filtered to a day.
  const [filter, setFilter] = useState<DateFilter>(() => _initialFilter(routeExtra));
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  /// The full-screen loader is for the first load only. A pull-to-refresh
  /// used to raise it too, swapping the whole page for a spinner and back —
  /// the jump, and the lost scroll position. Later loads keep the current
  /// content on screen and update it in place.
  const loadedOnce = useRef(false);
  const [error, setError] = useState<string | null>(null);

  // Mirrors of the fields `_loadTrips` reads right after a setState.
  const statusRef = useRef('All');
  const filterRef = useRef(filter);
  const mounted = useRef(true);
  // Drops a slow response that a newer filter has already superseded.
  const requestSeq = useRef(0);

  /// Raw trip DTOs from `GET /food/delivery/trip-history`, passed straight
  /// through to [TripDetailScreen] via `router.push('/trip-details')` —
  /// which reads exactly these keys.
  const [trips, setTrips] = useState<Trip[]>([]);

  const loadTrips = async (): Promise<void> => {
    if (!loadedOnce.current) setLoading(true);
    loadedOnce.current = true;
    setError(null);
    const seq = ++requestSeq.current;
    const repo = ref.read(walletRepositoryProvider);
    const f = filterRef.current;
    // 'All' is sent as no filter; the backend maps the rest itself.
    const status = statusRef.current === 'All' ? undefined : backendStatus(statusRef.current);
    const fetch = (period: string, date: Date, limit = 200) =>
      repo.getTripHistory({ period, date: toIso8601String(date), status, limit });

    const result = await fetch(f.period, f.date);
    let list: Trip[] = [];
    let err: string | null = null;
    let allUnsupported = false;
    result.when({
      success: (data: Record<string, any>) => {
        list = (Array.isArray(data['trips']) ? data['trips'] : []).filter(
          (e: unknown): e is Trip => e != null && typeof e === 'object' && !Array.isArray(e),
        );
        if (f.period === 'all') {
          // A server without `period=all` answers with today's range only.
          const range = data['range'];
          const start = tryParseDateTime(range?.['start'])?.getTime();
          const end = tryParseDateTime(range?.['end'])?.getTime();
          allUnsupported = start != null && end != null && end - start < 32 * 86400000;
        }
      },
      failure: (e: { message: string }) => {
        err = e.message;
      },
    });

    if (allUnsupported) {
      // ponytail: 12 monthly calls stand in for `period=all` until the backend
      // supports it; drop this branch once it does (detected via `range`).
      const now = new Date();
      const months = await Promise.all(
        Array.from({ length: 12 }, (_, i) => fetch('monthly', new Date(now.getFullYear(), now.getMonth() - i, 15))),
      );
      const seen = new Set<string>();
      list = [];
      for (const m of months) {
        m.when({
          success: (data: Record<string, any>) => {
            for (const t of Array.isArray(data['trips']) ? data['trips'] : []) {
              if (t == null || typeof t !== 'object') continue;
              const k = _tripKey(t);
              if (k.length > 0 && seen.has(k)) continue;
              seen.add(k);
              list.push(t);
            }
          },
          failure: (e: { message: string }) => {
            err ??= e.message;
          },
        });
      }
      list.sort((a, b) => _tripTime(b) - _tripTime(a));
      if (list.length > 0) err = null;
    }

    // Newest first whatever the server sent: it orders by deliveredAt, and
    // Postgres puts cancelled trips (no deliveredAt) ahead of everything.
    list.sort((a, b) => _tripTime(b) - _tripTime(a));
    if (!mounted.current || seq !== requestSeq.current) return;
    if (err != null && list.length === 0) setError(err);
    else setTrips(list);
    setLoading(false);
  };

  const applyFilter = (next: DateFilter) => {
    HapticService.light();
    filterRef.current = next;
    setFilter(next);
    void loadTrips();
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await loadTrips();
    if (mounted.current) setRefreshing(false);
  };

  useEffect(() => {
    mounted.current = true;
    loadTrips();
    return () => {
      mounted.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openDatePicker = async () => {
    const picked = await showDialog<Date>({
      useDefaultContainer: false,
      builder: (close) => (
        <DatePickerDialog
          initialDate={filter.date}
          firstDate={new Date(2024, 0, 1)}
          lastDate={new Date()}
          onClose={close}
        />
      ),
    });
    // Previously this only raised a snackbar; the chosen day is now the
    // `date` the trip-history query is anchored on.
    if (picked != null) applyFilter({ period: 'daily', date: picked, custom: true });
  };

  // The status chip is applied server-side by loadTrips; the search box is
  // a local narrowing of whatever came back.
  const filteredOrders = trips.filter((trip) => tripMatchesQuery(trip, searchQuery));
  const customLabel = `${String(filter.date.getDate()).padStart(2, '0')} ${MONTHS[filter.date.getMonth()]} ${filter.date.getFullYear()}`;

  // Summary reflects the rows actually on screen, rather than a fixed
  // ₹1,248.00 / 98.5 km. Trip DTOs carry no distance, so that cell now
  // reports COD collected, which they do carry.
  const totalEarnings = filteredOrders.reduce((sum, t) => sum + _n(t, ['deliveryEarning', 'earningAmount', 'amount']), 0);
  const totalCollected = filteredOrders.reduce((sum, t) => sum + _n(t, ['codCollectedAmount']), 0);

  const refreshControl = (
    <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[AppColors.primary]} tintColor={AppColors.primary} />
  );

  return (
    <View style={{ flex: 1, backgroundColor: c.background, paddingTop: insets.top, paddingBottom: insets.bottom }}>
      {/* 1. Top Header Bar */}
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: w(16), paddingRight: w(16), paddingTop: h(10), paddingBottom: h(12) }}>
        {router.canPop() ? (
          <Pressable onPress={() => router.pop()} hitSlop={8} style={{ marginRight: w(10) }}>
            <Icon name="arrow_back_rounded" color={c.textPrimary} size={sp(22)} />
          </Pressable>
        ) : null}
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: '900', fontSize: sp(22), color: c.textPrimary, lineHeight: sp(22) * 1.1 }}>
            Order History
          </Text>
          <View style={{ height: h(2) }} />
          <Text style={{ fontSize: sp(12), color: c.textSecondary }}>View all your past completed & cancelled orders</Text>
        </View>
        {/* Date Picker Filter Icon Button */}
        <Pressable onPress={openDatePicker}>
          <View
            style={{
              padding: r(9),
              backgroundColor: filter.custom ? AppColors.primaryDark : c.surface,
              borderRadius: r(12),
              borderWidth: 1,
              borderColor: filter.custom ? AppColors.primaryDark : c.border,
            }}
          >
            <Icon name="calendar_today_rounded" color={filter.custom ? Colors.white : AppColors.primaryDark} size={sp(18)} />
          </View>
        </Pressable>
      </View>

      {/* 2. Search Field Bar */}
      <View style={{ paddingHorizontal: w(16) }}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: c.surface,
            borderRadius: r(16),
            borderWidth: searchFocused ? 1.5 : 1,
            borderColor: searchFocused ? AppColors.primaryDark : c.border,
            paddingVertical: h(10),
          }}
        >
          <View style={{ width: 48, alignItems: 'center' }}>
            <Icon name="search_rounded" color={c.textSecondary} size={sp(20)} />
          </View>
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setSearchFocused(false)}
            placeholder="Search by customer name or order ID"
            placeholderTextColor={c.textSecondary}
            autoCorrect={false}
            returnKeyType="search"
            style={{ flex: 1, padding: 0, fontSize: sp(14), color: c.textPrimary }}
          />
          {searchQuery.length > 0 ? (
            <Pressable onPress={() => setSearchQuery('')} style={{ width: 48, alignItems: 'center' }}>
              <Icon name="close_rounded" color={c.textSecondary} size={sp(18)} />
            </Pressable>
          ) : (
            <View style={{ width: 12 }} />
          )}
        </View>
      </View>
      <View style={{ height: h(12) }} />

      {/* 3a. Date filter: All by default; presets or a picked day. */}
      <View style={{ height: h(38) }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: w(16) }}>
          {DATE_CHIPS.map((chip) => (
            <StatusChip
              key={chip.label}
              label={chip.label}
              isSelected={!filter.custom && filter.period === chip.period}
              onTap={() => applyFilter({ period: chip.period, date: new Date(), custom: false })}
            />
          ))}
          <StatusChip
            label={filter.custom ? customLabel : 'Pick Date'}
            icon="calendar_today_rounded"
            isSelected={filter.custom}
            onTap={openDatePicker}
          />
        </ScrollView>
      </View>
      <View style={{ height: h(8) }} />

      {/* 3. Status Filter Chips (All, Delivered, Cancelled) */}
      <View style={{ height: h(38) }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: w(16) }}>
          {['All', 'Delivered', 'Cancelled'].map((status) => (
            <StatusChip
              key={status}
              label={status}
              isSelected={selectedStatus === status}
              onTap={() => {
                HapticService.light();
                statusRef.current = status;
                setSelectedStatus(status);
                loadTrips();
              }}
            />
          ))}
        </ScrollView>
      </View>
      <View style={{ height: h(12) }} />

      {/* 4. Summary Stats Header Row */}
      <View style={{ paddingHorizontal: w(16) }}>
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'space-around',
            alignItems: 'center',
            paddingHorizontal: w(16),
            paddingVertical: h(10),
            backgroundColor: c.surface,
            borderRadius: r(16),
            borderWidth: 1,
            borderColor: c.border,
          }}
        >
          <SummaryStat label="Total Orders" value={`${filteredOrders.length}`} />
          <View style={{ width: w(1), height: h(26), backgroundColor: c.border }} />
          <SummaryStat label="Total Earnings" value={`₹${totalEarnings.toFixed(2)}`} />
          <View style={{ width: w(1), height: h(26), backgroundColor: c.border }} />
          <SummaryStat label="Cash Collected" value={`₹${totalCollected.toFixed(2)}`} />
        </View>
      </View>
      <View style={{ height: h(12) }} />

      {/* 5. Orders History List */}
      <View style={{ flex: 1 }}>
        {loading ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <ActivityIndicator size="large" color={AppColors.primary} />
          </View>
        ) : error != null ? (
          <ErrorState error={error} onRetry={loadTrips} />
        ) : filteredOrders.length === 0 ? (
          <EmptyState refreshControl={refreshControl} searching={searchQuery.trim().length > 0} />
        ) : (
          <FlatList
            data={filteredOrders}
            keyExtractor={(t, i) => _tripKey(t) || String(i)}
            keyboardShouldPersistTaps="handled"
            refreshControl={refreshControl}
            contentContainerStyle={{ paddingLeft: w(16), paddingRight: w(16), paddingTop: h(4), paddingBottom: h(40) }}
            renderItem={({ item }) => <OrderHistoryCard order={item} />}
            ListFooterComponent={
              <Text style={{ textAlign: 'center', fontSize: sp(12), color: c.textSecondary, paddingTop: h(12) }}>
                {`End of list · ${filteredOrders.length} order${filteredOrders.length === 1 ? '' : 's'}`}
              </Text>
            }
          />
        )}
      </View>
    </View>
  );
}

function StatusChip({ label, icon, isSelected, onTap }: { label: string; icon?: string; isSelected: boolean; onTap: () => void }) {
  const c = useAppPalette();
  // AnimatedContainer(duration: 200ms) on the colour change.
  const t = useRef(new Animated.Value(isSelected ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(t, { toValue: isSelected ? 1 : 0, duration: 200, useNativeDriver: false }).start();
  }, [isSelected, t]);
  return (
    <Pressable onPress={onTap}>
      <Animated.View
        style={{
          height: '100%',
          marginRight: w(8),
          paddingHorizontal: w(16),
          paddingVertical: h(8),
          flexDirection: 'row',
          justifyContent: 'center',
          alignItems: 'center',
          backgroundColor: t.interpolate({ inputRange: [0, 1], outputRange: [c.surface, AppColors.primaryDark] }),
          borderRadius: r(20),
          borderWidth: 1,
          borderColor: t.interpolate({ inputRange: [0, 1], outputRange: [c.border, AppColors.primaryDark] }),
        }}
      >
        {icon != null ? (
          <Icon name={icon} size={sp(13)} color={isSelected ? Colors.white : c.textSecondary} style={{ marginRight: w(5) }} />
        ) : null}
        <Text
          style={{
            fontSize: sp(12),
            fontWeight: isSelected ? '800' : '600',
            color: isSelected ? Colors.white : c.textSecondary,
          }}
        >
          {label}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

function SummaryStat({ label, value }: { label: string; value: string }) {
  const c = useAppPalette();
  return (
    <View style={{ alignItems: 'center' }}>
      <Text style={{ fontWeight: '900', fontSize: sp(14), color: AppColors.primaryDark }}>{value}</Text>
      <View style={{ height: h(2) }} />
      <Text style={{ fontSize: sp(10), color: c.textSecondary }}>{label}</Text>
    </View>
  );
}

function EmptyState({ refreshControl, searching }: { refreshControl: React.ReactElement<any>; searching: boolean }) {
  const c = useAppPalette();
  const [maxHeight, setMaxHeight] = useState(0);
  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ flexGrow: 1 }}
      refreshControl={refreshControl}
      onLayout={(e) => setMaxHeight(e.nativeEvent.layout.height)}
    >
      <View style={{ height: maxHeight * 0.25 }} />
      <View style={{ alignItems: 'center' }}>
        <Icon name={searching ? 'search_off_rounded' : 'history_rounded'} size={sp(64)} color={c.border} />
      </View>
      <View style={{ height: h(12) }} />
      <Text style={{ textAlign: 'center', fontSize: sp(14), color: c.textSecondary, fontWeight: '600' }}>
        {searching ? 'No orders match your search' : 'No trips for this period'}
      </Text>
    </ScrollView>
  );
}

function ErrorState({ error, onRetry }: { error: string | null; onRetry: () => void }) {
  const theme = useAppTheme();
  const c = useAppPalette();
  // Scrollable and line-capped: a server error can be an enormous dump (a
  // rejected Prisma query runs to hundreds of lines), and rendering it whole
  // in a fixed Column overflowed the screen instead of showing the retry.
  return (
    <ScrollView>
      <View style={{ padding: r(24), alignItems: 'center' }}>
        <Icon name="error_outline_rounded" size={sp(44)} color={c.textSecondary} />
        <View style={{ height: h(12) }} />
        <Text numberOfLines={6} style={{ textAlign: 'center', fontSize: sp(13), color: c.textSecondary }}>
          {error ?? 'Something went wrong'}
        </Text>
        <View style={{ height: h(16) }} />
        <Pressable
          onPress={onRetry}
          style={({ pressed }) => ({
            minHeight: 40,
            paddingHorizontal: 24,
            justifyContent: 'center',
            alignItems: 'center',
            borderRadius: theme.button.radius,
            backgroundColor: pressed ? withAlpha(theme.button.backgroundColor, 0.85) : theme.button.backgroundColor,
            elevation: 1,
          })}
        >
          <Text style={{ ...theme.button.textStyle, color: theme.button.foregroundColor }}>Retry</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

// Order History Card Item Widget
function OrderHistoryCard({ order }: { order: Trip }) {
  const c = useAppPalette();
  // Backend status vocabulary is Completed / Cancelled / Pending.
  const status = _s(order, ['status']);
  const isDelivered = status === 'Completed';
  const isCancelled = status === 'Cancelled';
  const statusLabel = isDelivered ? 'Delivered' : status;
  const statusColor = isDelivered ? AppColors.primaryDark : isCancelled ? '#D32F2F' : '#F57C00';
  const statusBg = withAlpha(statusColor, c.isDark ? 0.22 : 0.12);
  const customerName = _customerName(order);

  const storeName = _s(order, ['restaurantName', 'restaurant']);
  const orderRef = _s(order, ['orderId', 'id', '_id']);
  const earnings = _n(order, ['deliveryEarning', 'earningAmount', 'amount']);
  const itemsList = Array.isArray(order['items']) ? order['items'] : Array.isArray(order['orderItems']) ? order['orderItems'] : [];
  const itemsCount: number = itemsList.length;
  const paymentMethod = _s(order, ['paymentMethod']);
  const orderTotal = _n(order, ['totalAmount', 'orderTotal']);

  const footer: string[] = [];
  if (itemsCount > 0) footer.push(`${itemsCount} ${itemsCount === 1 ? 'Item' : 'Items'}`);
  if (paymentMethod.length > 0) footer.push(paymentMethod.toLowerCase() === 'cash' ? 'Cash on Delivery' : 'Prepaid');

  return (
    <Pressable
      onPress={() => {
        HapticService.light();
        router.push('/trip-details', order);
      }}
    >
      <View
        style={{
          marginBottom: h(12),
          padding: r(16),
          backgroundColor: c.surface,
          borderRadius: r(18),
          borderWidth: c.isDark ? 1 : 0,
          borderColor: c.border,
          shadowColor: '#000',
          shadowOpacity: 0.04,
          shadowRadius: 5,
          shadowOffset: { width: 0, height: 3 },
          elevation: 2,
        }}
      >
        {/* Header Row: Order ID, Status Badge & Time */}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          {/* The reference falls back to the raw 24-character id when the
              order has no short one, which overran this row with nothing
              able to give. The id yields; the badge and time do not. */}
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>
            {/* Shrinks to fit: the full id, never "#FOD-57894…". */}
            <View style={{ flexShrink: 1 }}>
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.3}
                style={{ fontWeight: '900', fontSize: sp(15), color: c.textPrimary }}
              >
                {orderRef.length === 0 ? 'Order' : `#${orderRef}`}
              </Text>
            </View>
            <View style={{ width: w(8) }} />
            <View style={{ paddingHorizontal: w(8), paddingVertical: h(3), backgroundColor: statusBg, borderRadius: r(8) }}>
              <Text numberOfLines={1} style={{ fontSize: sp(10), fontWeight: '800', color: statusColor }}>
                {statusLabel}
              </Text>
            </View>
          </View>
          <View style={{ width: w(8) }} />
          <Text numberOfLines={1} style={{ fontSize: sp(11), color: c.textSecondary }}>
            {_when(order)}
          </Text>
        </View>
        <View style={{ height: h(12) }} />

        {/* Route Summary: Pickup & Drop-off */}
        <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
          <View style={{ alignItems: 'center' }}>
            <Icon name="storefront_rounded" color={AppColors.primaryDark} size={sp(18)} />
            <View style={{ width: w(1.5), height: h(22), backgroundColor: c.border }} />
            <Icon name="location_on_rounded" color={Colors.redAccent} size={sp(18)} />
          </View>
          <View style={{ width: w(10) }} />
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={{ fontWeight: '800', fontSize: sp(13), color: c.textPrimary }}>
              {storeName.length === 0 ? 'Store' : storeName}
            </Text>
            <Text style={{ fontSize: sp(11), color: c.textSecondary }}>Pickup</Text>
            <View style={{ height: h(10) }} />
            {/* Trip history carries no customer identity or drop address — it
                used to show invented ones. Order value is what the endpoint
                actually returns. */}
            <Text numberOfLines={1} style={{ fontWeight: '800', fontSize: sp(13), color: c.textPrimary }}>
              {customerName.length > 0 ? customerName : orderTotal > 0 ? `Order value ₹${orderTotal.toFixed(2)}` : 'Customer'}
            </Text>
            <Text style={{ fontSize: sp(11), color: c.textSecondary }}>
              {customerName.length > 0 && orderTotal > 0 ? `Drop • Order value ₹${orderTotal.toFixed(2)}` : 'Drop'}
            </Text>
          </View>
        </View>

        <View style={{ height: h(12) }} />
        <View style={{ height: 1, backgroundColor: c.border }} />
        <View style={{ height: h(10) }} />

        {/* Footer Row: Items, Payment & Earnings */}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={{ fontSize: sp(11), color: c.textSecondary, fontWeight: '500' }}>
              {footer.join(' • ')}
            </Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text
              style={{
                fontWeight: '900',
                fontSize: sp(14),
                color: isDelivered ? AppColors.primaryDark : c.textSecondary,
              }}
            >
              {isDelivered ? `+ ₹${earnings.toFixed(2)}` : '₹0.00'}
            </Text>
            <View style={{ width: w(4) }} />
            <Icon name="chevron_right_rounded" color={c.textSecondary} size={sp(18)} />
          </View>
        </View>
      </View>
    </Pressable>
  );
}

// ---------------------------------------------------------------------------
// showDatePicker — Material calendar dialog, themed with
// ColorScheme.light(primary: AppColors.primaryDark, onPrimary: white,
// onSurface: black87).
// ---------------------------------------------------------------------------

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function sameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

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
  const disabled = withAlpha(c.textPrimary, 0.26);
  const today = new Date();
  const [selected, setSelected] = useState(new Date(initialDate.getFullYear(), initialDate.getMonth(), initialDate.getDate()));
  const [month, setMonth] = useState(new Date(initialDate.getFullYear(), initialDate.getMonth(), 1));

  const first = new Date(firstDate.getFullYear(), firstDate.getMonth(), firstDate.getDate());
  const last = new Date(lastDate.getFullYear(), lastDate.getMonth(), lastDate.getDate());
  const canPrev = new Date(month.getFullYear(), month.getMonth(), 0) >= first;
  const canNext = new Date(month.getFullYear(), month.getMonth() + 1, 1) <= last;

  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const lead = month.getDay();
  const cells: (Date | null)[] = [];
  for (let i = 0; i < lead; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(month.getFullYear(), month.getMonth(), d));
  while (cells.length % 7 !== 0) cells.push(null);

  const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  return (
    <View style={{ width: 328, backgroundColor: c.surface, borderRadius: 28, overflow: 'hidden' }}>
      <View style={{ paddingHorizontal: 24, paddingTop: 16, paddingBottom: 12 }}>
        <Text style={{ fontSize: 14, fontWeight: '500', color: c.textSecondary }}>Select date</Text>
        <Text style={{ fontSize: 32, color: onSurface, marginTop: 28 }}>
          {`${DAY_NAMES[selected.getDay()]}, ${MONTHS[selected.getMonth()]} ${selected.getDate()}`}
        </Text>
      </View>
      <View style={{ height: 1, backgroundColor: c.border }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 24, paddingRight: 4, height: 52 }}>
        <Text style={{ flex: 1, fontSize: 14, fontWeight: '500', color: onSurface }}>
          {`${monthNames[month.getMonth()]} ${month.getFullYear()}`}
        </Text>
        <Pressable
          disabled={!canPrev}
          onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
          style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon name="chevron_left" size={24} color={canPrev ? onSurface : disabled} />
        </Pressable>
        <Pressable
          disabled={!canNext}
          onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
          style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon name="chevron_right" size={24} color={canNext ? onSurface : disabled} />
        </Pressable>
      </View>
      <View style={{ paddingHorizontal: 12 }}>
        <View style={{ flexDirection: 'row' }}>
          {WEEKDAYS.map((d, i) => (
            <View key={i} style={{ flex: 1, height: 40, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ fontSize: 12, color: onSurface }}>{d}</Text>
            </View>
          ))}
        </View>
        {Array.from({ length: cells.length / 7 }, (_, row) => (
          <View key={row} style={{ flexDirection: 'row' }}>
            {cells.slice(row * 7, row * 7 + 7).map((d, i) => {
              if (d == null) return <View key={i} style={{ flex: 1, height: 40 }} />;
              const enabled = d >= first && d <= last;
              const isSel = sameDay(d, selected);
              const isToday = sameDay(d, today);
              return (
                <Pressable
                  key={i}
                  disabled={!enabled}
                  onPress={() => setSelected(d)}
                  style={{ flex: 1, height: 40, alignItems: 'center', justifyContent: 'center' }}
                >
                  <View
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 20,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: isSel ? primary : 'transparent',
                      borderWidth: isToday && !isSel ? 1 : 0,
                      borderColor: primary,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 14,
                        color: isSel ? Colors.white : !enabled ? disabled : isToday ? primary : onSurface,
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
