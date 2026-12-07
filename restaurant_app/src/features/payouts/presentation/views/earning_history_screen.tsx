import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppColors } from '../../../../config/theme/app_colors';
import { ApiException } from '../../../../core/network/api_exception';
import { useProviderRef } from '../../../../core/state/riverpod';
import { Colors, hex, withAlpha } from '../../../../presentation/branding/app_colors';
import { useAppTheme } from '../../../../presentation/branding/app_theme';
import { Icon } from '../../../../ui/Icon';
import { showDialog } from '../../../../ui/overlay';
import { router } from '../../../../ui/router';
import { Text } from '../../../../ui/Text';
import { financeRepositoryProvider } from '../../../finance/data/finance_repository';
import type { FinanceOrderRow, PayoutEntry } from '../../../finance/domain/finance_model';

interface DateTimeRange {
  start: Date;
  end: Date;
}

enum _Tab {
  earnings = 'earnings',
  payouts = 'payouts',
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const _moneyFmt = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** NumberFormat.currency(locale: 'en_IN', symbol: '₹', decimalDigits: 2). */
const _money = (v: number) => `${v < 0 ? '-' : ''}₹${_moneyFmt.format(Math.abs(v))}`;
const _hm = (d: Date) => `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
/** DateFormat('d MMM yyyy'). */
const _date = (d: Date) => `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
/** DateFormat('d MMM, h:mm a'). */
const _dateTime = (d: Date) => `${d.getDate()} ${MONTHS[d.getMonth()]}, ${_hm(d)}`;

const dayOnly = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
/** Dart DateTime.weekday: Monday = 1 … Sunday = 7. */
const weekday = (d: Date) => d.getDay() || 7;

/**
 * What the restaurant earned, order by order, and what the platform paid it,
 * for a date range it picks. Opened from the wallet card.
 */
export function EarningHistoryScreen() {
  const ref = useProviderRef();
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();

  // This week, Monday to today: the week the next payout covers.
  const [range, setRange] = useState<DateTimeRange>(() => {
    const today = dayOnly(new Date());
    return { start: addDays(today, -(weekday(today) - 1)), end: today };
  });
  const [tab, setTab] = useState<_Tab>(_Tab.earnings);
  const [orders, setOrders] = useState<FinanceOrderRow[]>([]);
  const [payouts, setPayouts] = useState<PayoutEntry[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalOrders, setTotalOrders] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mounted = useRef(true);

  const load = async ({ more = false, forRange = range }: { more?: boolean; forRange?: DateTimeRange } = {}) => {
    if (more) {
      setLoadingMore(true);
    } else {
      setLoading(true);
      setError(null);
    }
    try {
      const nextPage = more ? page + 1 : 1;
      const history = await ref
        .read(financeRepositoryProvider)
        .getEarningHistory({ from: forRange.start, to: forRange.end, page: nextPage });
      if (!mounted.current) return;
      setOrders((prev) => (more ? [...prev, ...history.orders] : [...history.orders]));
      setPayouts(history.payouts);
      setPage(history.page);
      setTotalPages(history.totalPages);
      setTotalOrders(history.totalOrders);
    } catch (e) {
      if (!mounted.current) return;
      setError(e instanceof ApiException ? e.message : 'Could not load your earning history.');
    } finally {
      if (mounted.current) {
        setLoading(false);
        setLoadingMore(false);
      }
    }
  };

  useEffect(() => {
    void load();
    return () => {
      mounted.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pickRange = async () => {
    const now = new Date();
    const picked = await showDialog<DateTimeRange>({
      builder: (close) => (
        <DateRangePickerDialog
          firstDate={new Date(now.getFullYear() - 3, 0, 1)}
          lastDate={dayOnly(now)}
          initialDateRange={range}
          helpText="Earning history between"
          close={close}
        />
      ),
    });
    if (picked == null) return;
    setRange(picked);
    void load({ forRange: picked });
  };

  const quickRange = (key: string) => {
    const today = dayOnly(new Date());
    const monday = addDays(today, -(weekday(today) - 1));
    let next: DateTimeRange;
    switch (key) {
      case 'this_week':
        next = { start: monday, end: today };
        break;
      case 'last_week':
        next = { start: addDays(monday, -7), end: addDays(monday, -1) };
        break;
      case 'this_month':
        next = { start: new Date(today.getFullYear(), today.getMonth(), 1), end: today };
        break;
      default:
        next = { start: addDays(today, -29), end: today };
    }
    setRange(next);
    void load({ forRange: next });
  };

  const onSurface = theme.colorScheme.onSurface;
  const muted = withAlpha(onSurface, 0.6);
  const earned = orders.reduce((sum, o) => sum + o.payout, 0);
  const paid = payouts.reduce((sum, p) => sum + p.amount, 0);

  const summary = (label: string, value: string) => (
    <View
      style={{
        flex: 1,
        padding: 12,
        backgroundColor: theme.cardColor,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: withAlpha(theme.dividerColor, 0.3),
      }}
    >
      <Text style={{ fontSize: 11, color: withAlpha(onSurface, 0.6) }}>{label}</Text>
      <View style={{ height: 4 }} />
      <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontWeight: 'bold', fontSize: 15 }}>
        {value}
      </Text>
    </View>
  );

  const segment = (value: _Tab, label: string, icon: string, first: boolean) => {
    const selected = tab === value;
    return (
      <Pressable
        onPress={() => setTab(value)}
        style={{
          flex: 1,
          height: 40,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: selected ? withAlpha(AppColors.primary, 0.12) : 'transparent',
          borderLeftWidth: first ? 0 : 1,
          borderColor: theme.colorScheme.outline,
        }}
      >
        <Icon name={selected ? 'check' : icon} size={18} color={onSurface} />
        <View style={{ width: 8 }} />
        <Text style={{ fontSize: 14, fontWeight: '500', letterSpacing: 0.1 }}>{label}</Text>
      </Pressable>
    );
  };

  const listTile = (p: {
    key: string;
    onTap?: () => void;
    leading?: React.ReactNode;
    title: React.ReactNode;
    subtitle: string;
    trailing?: React.ReactNode;
  }) => (
    <Pressable key={p.key} onPress={p.onTap} disabled={!p.onTap}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8, minHeight: 56 }}>
        {p.leading ? <View style={{ marginRight: 16 }}>{p.leading}</View> : null}
        <View style={{ flex: 1 }}>
          {p.title}
          <Text style={{ fontSize: 14, color: muted }}>{p.subtitle}</Text>
        </View>
        {p.trailing ? <View style={{ marginLeft: 16 }}>{p.trailing}</View> : null}
      </View>
    </Pressable>
  );

  let body: React.ReactNode;
  if (loading) {
    body = (
      <View style={{ padding: 32, alignItems: 'center' }}>
        <ActivityIndicator color={AppColors.primary} />
      </View>
    );
  } else if (error != null) {
    body = (
      <View style={{ padding: 24, alignItems: 'center' }}>
        <Text style={{ textAlign: 'center' }}>{error}</Text>
        <Pressable onPress={() => void load()} style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
          <Text style={{ fontSize: 16, fontWeight: '600', letterSpacing: 0.5, color: AppColors.primary }}>Try again</Text>
        </Pressable>
      </View>
    );
  } else if (tab === _Tab.earnings) {
    body = (
      <>
        {orders.length === 0 ? (
          <View style={{ padding: 24, alignItems: 'center' }}>
            <Text style={{ color: muted }}>No delivered orders in these dates.</Text>
          </View>
        ) : null}
        {orders.map((o, i) =>
          listTile({
            key: `${o.orderId}-${i}`,
            onTap: () => void router.push(`/order-details/${o.orderId}`),
            title: <Text style={{ fontSize: 16, fontWeight: '600' }}>{o.orderId}</Text>,
            subtitle: `${_dateTime(o.createdAt)} • ${o.paymentMethod.toUpperCase()}`,
            trailing: (
              <View style={{ alignItems: 'flex-end', justifyContent: 'center' }}>
                <Text style={{ fontWeight: 'bold', color: Colors.green }}>{_money(o.payout)}</Text>
                {o.commission > 0 ? (
                  <Text style={{ fontSize: 11, color: muted }}>{`Commission ${_money(o.commission)}`}</Text>
                ) : null}
              </View>
            ),
          }),
        )}
        {page < totalPages ? (
          <View style={{ paddingVertical: 12, alignItems: 'center' }}>
            {loadingMore ? (
              <ActivityIndicator color={AppColors.primary} />
            ) : (
              <Pressable
                onPress={() => void load({ more: true })}
                style={{
                  minHeight: 56,
                  paddingHorizontal: 24,
                  borderRadius: 30,
                  borderWidth: 2,
                  borderColor: AppColors.primary,
                  alignItems: 'center',
                  justifyContent: 'center',
                  alignSelf: 'stretch',
                }}
              >
                <Text style={{ fontSize: 16, fontWeight: '600', letterSpacing: 0.5, color: AppColors.primary }}>Load more</Text>
              </Pressable>
            )}
          </View>
        ) : null}
      </>
    );
  } else {
    body = (
      <>
        {payouts.length === 0 ? (
          <View style={{ padding: 24, alignItems: 'center' }}>
            <Text style={{ color: muted }}>No payouts in these dates.</Text>
          </View>
        ) : null}
        {payouts.map((p, i) =>
          listTile({
            key: `${p.id}-${i}`,
            leading: (
              <View
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 20,
                  backgroundColor: hex(0x1a2e7d32),
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Icon name="check" color={Colors.green} />
              </View>
            ),
            title: <Text style={{ fontSize: 16, fontWeight: 'bold' }}>{_money(p.amount)}</Text>,
            subtitle: [
              `Paid ${_date(p.paidAt)}`,
              ...(p.periodStart != null && p.periodEnd != null ? [`for ${_date(p.periodStart)} – ${_date(p.periodEnd)}`] : []),
              ...(p.reference.length > 0 ? [`Ref: ${p.reference}`] : []),
            ].join('\n'),
          }),
        )}
      </>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.scaffoldBackgroundColor }}>
      <View
        style={{
          paddingTop: insets.top,
          backgroundColor: theme.appBar.backgroundColor,
        }}
      >
        <View style={{ height: 56, flexDirection: 'row', alignItems: 'center' }}>
          <Pressable onPress={() => router.pop()} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center', marginLeft: 4 }}>
            <Icon name="arrow_back" color={theme.appBar.foregroundColor} />
          </Pressable>
          <View style={{ flex: 1, alignItems: 'center' }}>
            <Text style={{ ...theme.appBar.titleStyle, fontWeight: 'bold' }}>Earning history</Text>
          </View>
          <View style={{ width: 52 }} />
        </View>
      </View>
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 16 + insets.bottom }}
        alwaysBounceVertical
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            colors={[AppColors.primary]}
            tintColor={AppColors.primary}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              if (mounted.current) setRefreshing(false);
            }}
          />
        }
      >
        <Pressable onPress={() => void pickRange()} style={{ borderRadius: 12 }}>
          <View
            style={{
              padding: 14,
              borderWidth: 1,
              borderColor: withAlpha(theme.dividerColor, 0.4),
              borderRadius: 12,
              flexDirection: 'row',
              alignItems: 'center',
            }}
          >
            <Icon name="date_range" color={AppColors.primary} />
            <View style={{ width: 10 }} />
            <Text style={{ flex: 1, fontWeight: '600' }}>{`${_date(range.start)}  –  ${_date(range.end)}`}</Text>
            <Icon name="edit_calendar_outlined" size={18} color={onSurface} />
          </View>
        </Pressable>
        <View style={{ height: 10 }} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 8, rowGap: 4 }}>
          {(
            [
              ['this_week', 'This week'],
              ['last_week', 'Last week'],
              ['this_month', 'This month'],
              ['last_30', 'Last 30 days'],
            ] as const
          ).map(([key, label]) => (
            <Pressable
              key={key}
              onPress={() => quickRange(key)}
              style={({ pressed }) => ({
                height: 32,
                paddingHorizontal: 12,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: theme.colorScheme.outline,
                justifyContent: 'center',
                backgroundColor: pressed ? withAlpha(onSurface, 0.08) : 'transparent',
              })}
            >
              <Text style={{ fontSize: 14, fontWeight: '500', letterSpacing: 0.1 }}>{label}</Text>
            </Pressable>
          ))}
        </View>
        <View style={{ height: 16 }} />
        <View style={{ flexDirection: 'row' }}>
          {summary('Orders', `${totalOrders}`)}
          <View style={{ width: 10 }} />
          {summary(orders.length < totalOrders ? 'Earned (loaded)' : 'Earned', _money(earned))}
          <View style={{ width: 10 }} />
          {summary('Paid to you', _money(paid))}
        </View>
        <View style={{ height: 16 }} />
        <View
          style={{
            flexDirection: 'row',
            borderWidth: 1,
            borderColor: theme.colorScheme.outline,
            borderRadius: 20,
            overflow: 'hidden',
          }}
        >
          {segment(_Tab.earnings, 'Earnings', 'receipt_long', true)}
          {segment(_Tab.payouts, 'Payouts', 'account_balance', false)}
        </View>
        <View style={{ height: 12 }} />
        {body}
      </ScrollView>
    </View>
  );
}

/**
 * RN: `showDateRangePicker` — no native range picker ships with the app, so
 * this is a one-month calendar: tap the first day, then the last.
 */
function DateRangePickerDialog({
  firstDate,
  lastDate,
  initialDateRange,
  helpText,
  close,
}: {
  firstDate: Date;
  lastDate: Date;
  initialDateRange: DateTimeRange;
  helpText: string;
  close: (result?: DateTimeRange) => void;
}) {
  const theme = useAppTheme();
  const [start, setStart] = useState<Date>(initialDateRange.start);
  const [end, setEnd] = useState<Date | null>(initialDateRange.end);
  const [month, setMonth] = useState(() => new Date(initialDateRange.end.getFullYear(), initialDateRange.end.getMonth(), 1));
  const onSurface = theme.colorScheme.onSurface;

  const year = month.getFullYear();
  const m = month.getMonth();
  const daysInMonth = new Date(year, m + 1, 0).getDate();
  const lead = month.getDay(); // Sunday-first grid
  const cells: (Date | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => new Date(year, m, i + 1)),
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  const canPrev = new Date(year, m, 0) >= firstDate;
  const canNext = new Date(year, m + 1, 1) <= lastDate;

  const tap = (d: Date) => {
    if (end == null && d >= start) {
      setEnd(d);
    } else {
      setStart(d);
      setEnd(null);
    }
  };

  const header = `${MONTHS[start.getMonth()]} ${start.getDate()} – ${end ? `${MONTHS[end.getMonth()]} ${end.getDate()}` : 'End Date'}`;

  return (
    <View style={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 }}>
      <Text style={{ fontSize: 12, fontWeight: '500', color: withAlpha(onSurface, 0.7) }}>{helpText}</Text>
      <View style={{ height: 8 }} />
      <Text style={{ fontSize: 22 }}>{header}</Text>
      <View style={{ height: 12 }} />
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text style={{ flex: 1, fontSize: 14, fontWeight: '600' }}>{`${MONTHS_LONG[m]} ${year}`}</Text>
        <Pressable disabled={!canPrev} onPress={() => setMonth(new Date(year, m - 1, 1))} style={{ padding: 8 }}>
          <Icon name="chevron_left" color={canPrev ? onSurface : withAlpha(onSurface, 0.38)} />
        </Pressable>
        <Pressable disabled={!canNext} onPress={() => setMonth(new Date(year, m + 1, 1))} style={{ padding: 8 }}>
          <Icon name="chevron_right" color={canNext ? onSurface : withAlpha(onSurface, 0.38)} />
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row' }}>
        {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((l, i) => (
          <Text key={i} style={{ flex: 1, textAlign: 'center', fontSize: 12, color: withAlpha(onSurface, 0.6) }}>
            {l}
          </Text>
        ))}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {cells.map((d, i) => {
          if (d == null) return <View key={i} style={{ width: `${100 / 7}%`, height: 40 }} />;
          const disabled = d < firstDate || d > lastDate;
          const t = d.getTime();
          const isEdge = t === start.getTime() || (end != null && t === end.getTime());
          const inRange = end != null && t > start.getTime() && t < end.getTime();
          return (
            <Pressable
              key={i}
              disabled={disabled}
              onPress={() => tap(d)}
              style={{
                width: `${100 / 7}%`,
                height: 40,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: inRange ? withAlpha(AppColors.primary, 0.12) : 'transparent',
              }}
            >
              <View
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 18,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: isEdge ? AppColors.primary : 'transparent',
                }}
              >
                <Text
                  style={{
                    fontSize: 14,
                    color: isEdge ? Colors.white : disabled ? withAlpha(onSurface, 0.38) : onSurface,
                  }}
                >
                  {d.getDate()}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginTop: 8 }}>
        <Pressable onPress={() => close()} style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
          <Text style={{ fontSize: 14, fontWeight: '600', color: AppColors.primary }}>Cancel</Text>
        </Pressable>
        <Pressable onPress={() => close({ start, end: end ?? start })} style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
          <Text style={{ fontSize: 14, fontWeight: '600', color: AppColors.primary }}>Save</Text>
        </Pressable>
      </View>
    </View>
  );
}
