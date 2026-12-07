import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { h, r, sp, w } from '../../../../ui/screen_util';
import { showDialog, showModalBottomSheet, showSnackBar } from '../../../../ui/overlay';
import { useProviderRef } from '../../../../core/state/riverpod';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { HapticService } from '../../../../core/services/haptic_service';
import { AppColors, useAppPalette } from '../../../../core/theme/app_colors';
import { unreadNotificationsProvider } from '../../application/unread_notifications_controller';
import { notificationsRepositoryProvider } from '../../data/notifications_repository';
import { routeNotification } from '../../../../core/services/notification_router';

const _pageSize = 20;

/**
 * One inbox row, built from `GET /food/notifications/inbox`.
 *
 * The screen used to render a fixed list of seven invented notifications
 * ("Order #MF78563 has been assigned to you", a ₹200 incentive, a system
 * maintenance window) while quietly fetching — and discarding — the real
 * inbox. Everything on screen now comes from [_NotificationItem.fromJson].
 */
class _NotificationItem {
  readonly id: string;
  readonly title: string;
  readonly body: string;
  /** Bucketed to one of the screen's filter chips. */
  readonly category: string;
  readonly createdAt: Date | null;
  readonly isRead: boolean;
  /** The row as the server sent it: `metadata` holds the push data a tap routes by. */
  readonly raw: Record<string, any>;

  constructor(p: {
    id: string;
    title: string;
    body: string;
    category: string;
    createdAt: Date | null;
    isRead: boolean;
    raw: Record<string, any>;
  }) {
    this.id = p.id;
    this.title = p.title;
    this.body = p.body;
    this.category = p.category;
    this.createdAt = p.createdAt;
    this.isRead = p.isRead;
    this.raw = p.raw;
  }

  read(): _NotificationItem {
    return new _NotificationItem({ ...this, isRead: true });
  }

  static fromJson(json: Record<string, any>): _NotificationItem {
    const rawValue = json['createdAt'] ?? json['date'];
    const raw = rawValue == null ? null : String(rawValue);
    let createdAt: Date | null = null;
    if (raw != null) {
      const d = new Date(raw);
      createdAt = isNaN(d.getTime()) ? null : d; // JS Date is already local for display.
    }
    return new _NotificationItem({
      id: String(json['_id'] ?? json['id'] ?? ''),
      title: String(json['title'] ?? ''),
      body: String(json['message'] ?? json['body'] ?? ''),
      category: _NotificationItem._bucket(
        String(json['category'] ?? ''),
        String(json['source'] ?? ''),
        String(json['metadata']?.['type'] ?? ''),
      ),
      createdAt,
      isRead: json['isRead'] === true,
      raw: json,
    });
  }

  /**
   * The backend `category` is free-form (it defaults to 'broadcast'), so it is
   * mapped onto the four chips this screen offers rather than shown raw.
   */
  private static _bucket(category: string, source: string, type = ''): string {
    const v = `${category} ${source} ${type}`.toLowerCase();
    if (v.includes('order') || v.includes('trip') || v.includes('dispatch')) {
      return 'Orders';
    }
    if (v.includes('earn') || v.includes('payout') || v.includes('wallet') || v.includes('bonus') || v.includes('payment')) {
      return 'Earnings';
    }
    if (v.includes('promo') || v.includes('offer') || v.includes('referral') || v.includes('incentive')) {
      return 'Promotions';
    }
    return 'Account';
  }

  /** Today / Yesterday / Earlier, from the real timestamp. */
  get section(): string {
    const at = this.createdAt;
    if (at == null) return 'Earlier';
    const now = new Date();
    const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    const day = Date.UTC(at.getFullYear(), at.getMonth(), at.getDate());
    const days = Math.trunc((today - day) / 86400000);
    if (days <= 0) return 'Today';
    if (days === 1) return 'Yesterday';
    return 'Earlier';
  }

  get timeLabel(): string {
    const at = this.createdAt;
    if (at == null) return '';
    const hour = at.getHours();
    const hour12 = hour % 12 === 0 ? 12 : hour % 12;
    const pad = (n: number) => String(n).padStart(2, '0');
    const clock = `${pad(hour12)}:${pad(at.getMinutes())} ${hour < 12 ? 'AM' : 'PM'}`;
    switch (this.section) {
      case 'Today':
        return clock;
      case 'Yesterday':
        return `Yesterday, ${clock}`;
      default:
        return `${pad(at.getDate())}/${pad(at.getMonth() + 1)}/${at.getFullYear()}, ${clock}`;
    }
  }
}

/**
 * Chip styling per bucket. Colour is presentation, not data — it is the one
 * thing here that is still decided in the client.
 */
const _categoryStyles: Record<string, { bg: string; fg: string; icon: string }> = {
  Orders: { bg: AppColors.primaryLight, fg: AppColors.primaryDark, icon: 'local_mall_outlined' },
  Earnings: { bg: '#FFF3E0', fg: '#F57C00', icon: 'account_balance_wallet_outlined' },
  Promotions: { bg: '#E8F5E9', fg: '#2E7D32', icon: 'card_giftcard_rounded' },
  Account: { bg: '#ECEFF1', fg: '#455A64', icon: 'shield_outlined' },
};

/** Drives an AnimatedContainer-style transition: 0 → 1 when [flag] turns on. */
function useAnimatedFlag(flag: boolean, duration: number, easing?: (v: number) => number): Animated.Value {
  const v = useRef(new Animated.Value(flag ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(v, { toValue: flag ? 1 : 0, duration, easing, useNativeDriver: false }).start();
  }, [flag, v, duration, easing]);
  return v;
}

export function NotificationsScreen() {
  const ref = useProviderRef();
  const insets = useSafeAreaInsets();
  const c = useAppPalette();
  const mountedRef = useRef(true);

  const [loading, setLoading] = useState(true);
  /**
   * The full-screen loader is for the first load only. A pull-to-refresh
   * used to raise it too, swapping the whole page for a spinner and back —
   * the jump, and the lost scroll position. Later loads keep the current
   * content on screen and update it in place.
   */
  const loadedOnce = useRef(false);
  const [error, setError] = useState<string | null>(null);
  // 'All', 'Orders', 'Earnings', 'Account', 'Promotions'
  const [selectedCategory, setSelectedCategory] = useState('All');

  const [items, setItems] = useState<_NotificationItem[]>([]);
  const unreadCountRef = useRef(0);
  const [refreshing, setRefreshing] = useState(false);
  // Pagination: the inbox is paged by the server (20 a page); further pages
  // load as the list nears its end.
  const pageRef = useRef(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const loadingMoreRef = useRef(false);

  /**
   * Opening the inbox reads what is on screen: each unread row loaded is
   * marked read on the server (there is no mark-all endpoint), then the badge
   * is recounted from the server. Rows keep their "new" tint for this visit
   * so the rider can still see what came in.
   */
  const markLoadedRead = useCallback(
    async (rows: _NotificationItem[]) => {
      const unread = rows.filter((i) => !i.isRead && i.id.length > 0);
      if (unread.length === 0) return;
      const repo = ref.read(notificationsRepositoryProvider);
      await Promise.all(unread.map((i) => repo.markRead(i.id)));
      await ref.read(unreadNotificationsProvider.notifier).refresh();
    },
    [ref],
  );

  const parseRows = (data: Record<string, any>) =>
    (Array.isArray(data['items']) ? (data['items'] as unknown[]) : [])
      .filter((e): e is Record<string, any> => e != null && typeof e === 'object' && !Array.isArray(e))
      .map((e) => _NotificationItem.fromJson(e));

  const morePages = (data: Record<string, any>, page: number, count: number) => {
    const totalPages = data['pagination']?.['totalPages'];
    return typeof totalPages === 'number' ? page < totalPages : count >= _pageSize;
  };

  const loadApiNotifications = useCallback(async () => {
    if (!loadedOnce.current) setLoading(true);
    loadedOnce.current = true;
    setError(null);
    const result = await ref.read(notificationsRepositoryProvider).getInbox({ page: 1, limit: _pageSize });
    if (!mountedRef.current) return;
    result.when({
      success: (data) => {
        const next = parseRows(data);
        const rawUnread = data['unreadCount'];
        const unread = typeof rawUnread === 'number' ? Math.trunc(rawUnread) : next.filter((i) => !i.isRead).length;
        pageRef.current = 1;
        setHasMore(morePages(data, 1, next.length));
        setItems(next);
        unreadCountRef.current = unread;
        setLoading(false);
        ref.read(unreadNotificationsProvider.notifier).setCount(unread);
        void markLoadedRead(next);
      },
      // An empty inbox and a failed fetch are different things and now look
      // different: no silent fallback to a canned list.
      failure: (err) => {
        setError(err.message);
        setLoading(false);
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref, markLoadedRead]);

  const loadMore = async () => {
    if (!hasMore || loadingMoreRef.current) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    const page = pageRef.current + 1;
    const result = await ref.read(notificationsRepositoryProvider).getInbox({ page, limit: _pageSize });
    loadingMoreRef.current = false;
    if (!mountedRef.current) return;
    setLoadingMore(false);
    result.when({
      success: (data) => {
        const rows = parseRows(data);
        pageRef.current = page;
        setHasMore(morePages(data, page, rows.length));
        // A row that arrived meanwhile shifts the pages; never show it twice.
        setItems((prev) => {
          const seen = new Set(prev.map((i) => i.id));
          return [...prev, ...rows.filter((i) => !seen.has(i.id))];
        });
        void markLoadedRead(rows);
      },
      failure: () => {}, // the next scroll retries
    });
  };

  useEffect(() => {
    void loadApiNotifications();
    return () => {
      mountedRef.current = false;
    };
  }, [loadApiNotifications]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadApiNotifications();
    if (mountedRef.current) setRefreshing(false);
  };

  const showSnack = (message: string) => {
    if (!mountedRef.current) return;
    showSnackBar({ message, durationMs: 2000, floating: true });
  };

  const openNotification = (item: _NotificationItem) => {
    HapticService.light();
    if (!item.isRead && item.id.length > 0) {
      setItems((prev) => prev.map((i) => (i.id === item.id ? i.read() : i)));
      void ref
        .read(notificationsRepositoryProvider)
        .markRead(item.id)
        .then(() => ref.read(unreadNotificationsProvider.notifier).refresh());
    }
    // Where the notification is about: the order, chat, wallet, ticket…
    routeNotification(item.raw, { fromPush: false });
  };

  const clearAllNotifications = async () => {
    const confirmed = await showDialog<boolean>({
      useDefaultContainer: false,
      builder: (close) => (
        <View
          style={{
            marginHorizontal: 40,
            backgroundColor: c.surface,
            borderRadius: r(16),
            paddingTop: 24,
            paddingHorizontal: 24,
            paddingBottom: 16,
          }}
        >
          <Text style={{ fontWeight: '800', fontSize: sp(16), color: c.textPrimary }}>Clear Notifications</Text>
          <View style={{ height: 16 }} />
          <Text style={{ color: c.textPrimary }}>Are you sure you want to clear all notifications?</Text>
          <View style={{ height: 24 }} />
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center' }}>
            <Pressable onPress={() => close(false)} style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
              <Text style={{ color: c.textSecondary }}>Cancel</Text>
            </Pressable>
            <View style={{ width: 8 }} />
            <Pressable
              onPress={() => close(true)}
              style={{
                backgroundColor: Colors.redAccent,
                borderRadius: r(8),
                paddingHorizontal: 24,
                paddingVertical: 10,
              }}
            >
              <Text style={{ color: Colors.white }}>Clear All</Text>
            </Pressable>
          </View>
        </View>
      ),
    });

    if (confirmed !== true) return;
    // Clear the list only once the backend confirms — the previous version
    // emptied the UI and fired the request without waiting, so a failed
    // delete looked identical to a successful one.
    const result = await ref.read(notificationsRepositoryProvider).deleteAll();
    if (!mountedRef.current) return;
    result.when({
      success: () => {
        setItems([]);
        unreadCountRef.current = 0;
        ref.read(unreadNotificationsProvider.notifier).setCount(0);
        showSnack('All notifications cleared');
      },
      failure: (err) => showSnack(err.message),
    });
  };

  const showFilterModal = () => {
    void showModalBottomSheet({
      borderRadius: r(20),
      builder: (close) => (
        <View style={{ padding: r(20), paddingBottom: r(20) + insets.bottom }}>
          <Text style={{ fontWeight: '900', fontSize: sp(16), color: c.textPrimary }}>Filter Notifications</Text>
          <View style={{ height: h(16) }} />
          {['All', 'Orders', 'Earnings', 'Account', 'Promotions'].map((cat) => {
            const isSelected = selectedCategory === cat;
            return (
              <Pressable
                key={cat}
                onPress={() => {
                  setSelectedCategory(cat);
                  close();
                }}
                style={{ minHeight: 56, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center' }}
              >
                <Text style={{ flex: 1, fontSize: 16, fontWeight: isSelected ? '800' : '500', color: c.textPrimary }}>
                  {cat}
                </Text>
                {isSelected ? <Icon name="check_rounded" color={AppColors.primaryDark} /> : null}
              </Pressable>
            );
          })}
        </View>
      ),
    });
  };

  // Filter list by selected category
  const filteredList = items.filter((item) => selectedCategory === 'All' || item.category === selectedCategory);

  // Group by section (Today, Yesterday, Earlier), keeping that order.
  const grouped: [string, _NotificationItem[]][] = [];
  for (const section of ['Today', 'Yesterday', 'Earlier']) {
    const rows = filteredList.filter((i) => i.section === section);
    if (rows.length > 0) grouped.push([section, rows]);
  }

  const refreshControl = (
    <RefreshControl
      refreshing={refreshing}
      onRefresh={() => void onRefresh()}
      colors={[AppColors.primary]}
      tintColor={AppColors.primary}
      progressBackgroundColor={c.surface}
    />
  );

  return (
    <View style={{ flex: 1, backgroundColor: c.background, paddingTop: insets.top, paddingBottom: insets.bottom }}>
      {/* 1. Top Header Bar */}
      <View style={{ paddingHorizontal: w(16), paddingVertical: h(10), flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ flex: 1, alignItems: 'flex-start' }}>
          <Text style={{ fontWeight: '900', fontSize: sp(20), color: c.textPrimary, lineHeight: sp(20) * 1.1 }}>
            Notifications
          </Text>
          <View style={{ height: h(2) }} />
          <Text style={{ fontSize: sp(12), color: c.textSecondary }}>Stay updated with all the important updates</Text>
        </View>
        {/* Filter Button */}
        <Pressable
          onPress={showFilterModal}
          style={{
            paddingHorizontal: w(12),
            paddingVertical: h(8),
            backgroundColor: c.surface,
            borderRadius: r(20),
            borderWidth: 1,
            borderColor: c.border,
            flexDirection: 'row',
            alignItems: 'center',
          }}
        >
          <Icon name="filter_list_rounded" color={c.textPrimary} size={sp(16)} />
          <View style={{ width: w(4) }} />
          <Text style={{ fontWeight: '700', fontSize: sp(12), color: c.textPrimary }}>Filter</Text>
        </Pressable>
        <View style={{ width: w(8) }} />
        {/* Clear All Button */}
        <Pressable
          onPress={() => void clearAllNotifications()}
          style={{
            width: r(38),
            height: r(38),
            backgroundColor: c.surface,
            borderRadius: r(12),
            borderWidth: 1,
            borderColor: c.border,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="delete_outline_rounded" color={c.textSecondary} size={sp(18)} />
        </Pressable>
      </View>

      {/* 2. Horizontal Category Filter Chips Bar */}
      <View style={{ height: h(42) }}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingLeft: w(16), paddingRight: w(8), alignItems: 'center' }}
        >
          <CategoryChip name="All" icon="notifications_rounded" selected={selectedCategory} onSelect={setSelectedCategory} />
          <CategoryChip name="Orders" icon="local_mall_outlined" selected={selectedCategory} onSelect={setSelectedCategory} />
          <CategoryChip name="Earnings" icon="currency_rupee_rounded" selected={selectedCategory} onSelect={setSelectedCategory} />
          <CategoryChip name="Account" icon="person_outline_rounded" selected={selectedCategory} onSelect={setSelectedCategory} />
          <CategoryChip
            name="Promotions"
            icon="card_giftcard_rounded"
            selected={selectedCategory}
            onSelect={setSelectedCategory}
          />
        </ScrollView>
      </View>
      <View style={{ height: h(12) }} />

      {/* 3. Main Notifications List */}
      <View style={{ flex: 1 }}>
        {loading ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <ActivityIndicator color={AppColors.primary} size="large" />
          </View>
        ) : error != null ? (
          <ErrorState error={error} onRetry={() => void loadApiNotifications()} />
        ) : filteredList.length === 0 ? (
          <EmptyState selectedCategory={selectedCategory} refreshControl={refreshControl} />
        ) : (
          <ScrollView
            refreshControl={refreshControl}
            scrollEventThrottle={200}
            onScroll={({ nativeEvent: e }) => {
              if (e.layoutMeasurement.height + e.contentOffset.y >= e.contentSize.height - h(400)) void loadMore();
            }}
            contentContainerStyle={{ paddingLeft: w(16), paddingRight: w(16), paddingTop: h(4), paddingBottom: h(96) }}
          >
            {grouped.map(([section, rows]) => (
              <View key={section} style={{ alignItems: 'stretch' }}>
                <View style={{ paddingTop: h(8), paddingBottom: h(10) }}>
                  <Text style={{ fontWeight: '800', fontSize: sp(14), color: c.textPrimary }}>{section}</Text>
                </View>
                {rows.map((item, i) => (
                  <NotificationCard key={item.id || `${section}-${i}`} item={item} onPress={() => openNotification(item)} />
                ))}
                <View style={{ height: h(8) }} />
              </View>
            ))}
            {loadingMore ? <ActivityIndicator color={AppColors.primary} style={{ marginVertical: h(12) }} /> : null}
            {/* A filtered page can be too short to scroll; let the rider ask for more. */}
            {hasMore && !loadingMore && selectedCategory !== 'All' ? (
              <Pressable onPress={() => void loadMore()} style={{ alignItems: 'center', paddingVertical: h(12) }}>
                <Text style={{ fontWeight: '700', fontSize: sp(12.5), color: AppColors.primary }}>Load older notifications</Text>
              </Pressable>
            ) : null}
          </ScrollView>
        )}
      </View>
    </View>
  );
}

function CategoryChip({
  name,
  icon,
  selected,
  onSelect,
}: {
  name: string;
  icon: string;
  count?: number | null;
  selected: string;
  onSelect: (name: string) => void;
}) {
  const isSelected = selected === name;
  const c = useAppPalette();
  const t = useAnimatedFlag(isSelected, 200, Easing.out(Easing.ease));
  return (
    <View style={{ paddingRight: w(8) }}>
      <Pressable
        onPress={() => {
          HapticService.light();
          onSelect(name);
        }}
      >
        <Animated.View
          style={{
            paddingHorizontal: w(14),
            paddingVertical: h(8),
            backgroundColor: t.interpolate({ inputRange: [0, 1], outputRange: [c.surface, AppColors.primary] }),
            borderRadius: r(20),
            borderWidth: 1,
            borderColor: t.interpolate({ inputRange: [0, 1], outputRange: [c.border, AppColors.primary] }),
            flexDirection: 'row',
            alignItems: 'center',
          }}
        >
          <Icon name={icon} size={sp(15)} color={isSelected ? Colors.white : c.textSecondary} />
          <View style={{ width: w(6) }} />
          <Text
            style={{
              fontSize: sp(12),
              fontWeight: isSelected ? '800' : '600',
              color: isSelected ? Colors.white : c.textSecondary,
            }}
          >
            {name}
          </Text>
        </Animated.View>
      </Pressable>
    </View>
  );
}

/**
 * Pull-to-refresh has to stay reachable on an empty inbox, so the message
 * sits inside a scrollable rather than a bare Center.
 */
function EmptyState({
  selectedCategory,
  refreshControl,
}: {
  selectedCategory: string;
  refreshControl: React.ReactElement<React.ComponentProps<typeof RefreshControl>>;
}) {
  const [maxHeight, setMaxHeight] = useState(0);
  const c = useAppPalette();
  return (
    <ScrollView
      style={{ flex: 1 }}
      refreshControl={refreshControl}
      onLayout={(e) => setMaxHeight(e.nativeEvent.layout.height)}
      contentContainerStyle={{ alignItems: 'center' }}
    >
      <View style={{ height: maxHeight * 0.22 }} />
      <Icon name="notifications_off_outlined" size={sp(56)} color={c.border} />
      <View style={{ height: h(14) }} />
      <Text style={{ textAlign: 'center', fontSize: sp(15), fontWeight: '700', color: c.textPrimary }}>
        {selectedCategory === 'All' ? 'No notifications yet' : `No ${selectedCategory} notifications`}
      </Text>
      <View style={{ height: h(6) }} />
      <View style={{ paddingHorizontal: w(48) }}>
        <Text
          style={{
            textAlign: 'center',
            fontSize: sp(12.5),
            color: c.textSecondary,
            lineHeight: sp(12.5) * 1.4,
          }}
        >
          Order updates and announcements will appear here.
        </Text>
      </View>
    </ScrollView>
  );
}

function ErrorState({ error, onRetry }: { error: string | null; onRetry: () => void }) {
  const c = useAppPalette();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ padding: r(24), alignItems: 'center' }}>
        <Icon name="cloud_off_rounded" size={sp(48)} color={c.textSecondary} />
        <View style={{ height: h(14) }} />
        <Text
          // A server error can run to hundreds of lines; unbounded it
          // pushes the retry button off the screen.
          numberOfLines={6}
          style={{
            textAlign: 'center',
            fontSize: sp(13.5),
            color: c.textSecondary,
            lineHeight: sp(13.5) * 1.4,
          }}
        >
          {error ?? 'Something went wrong'}
        </Text>
        <View style={{ height: h(18) }} />
        <Pressable
          onPress={onRetry}
          style={{
            backgroundColor: AppColors.primary,
            paddingHorizontal: w(22),
            paddingVertical: h(12),
            borderRadius: r(12),
            flexDirection: 'row',
            alignItems: 'center',
          }}
        >
          <Icon name="refresh_rounded" size={18} color={Colors.white} />
          <View style={{ width: 8 }} />
          <Text style={{ color: Colors.white, fontWeight: '500' }}>Retry</Text>
        </Pressable>
      </View>
    </View>
  );
}

function NotificationCard({ item, onPress }: { item: _NotificationItem; onPress: () => void }) {
  const isRead = item.isRead;
  const c = useAppPalette();
  const base = _categoryStyles[item.category] ?? _categoryStyles['Account'];
  // Pastel chips glare on the dark surface; tint from the accent instead.
  const style = c.isDark ? { ...base, bg: withAlpha(base.fg, 0.2), fg: base.fg === '#455A64' ? '#B0BEC5' : base.fg === AppColors.primaryDark ? AppColors.primary : base.fg } : base;
  const t = useAnimatedFlag(isRead, 200);

  return (
    <Pressable onPress={onPress}>
      <Animated.View
        style={{
          marginBottom: h(12),
          padding: r(14),
          // Unread rows carry a faint tint so the list is scannable at a
          // glance, rather than relying on an 8px dot alone.
          backgroundColor: t.interpolate({
            inputRange: [0, 1],
            outputRange: [withAlpha(style.bg, c.isDark ? 0.6 : 0.35), c.surface],
          }),
          borderRadius: r(16),
          borderWidth: 1,
          borderColor: t.interpolate({
            inputRange: [0, 1],
            outputRange: [withAlpha(style.fg, 0.25), c.border],
          }),
          shadowColor: Colors.black,
          shadowOpacity: 0.03,
          shadowRadius: 4,
          shadowOffset: { width: 0, height: 2 },
          // No elevation: on Android it paints through the translucent unread
          // tint as a grey box inside the card.
          flexDirection: 'row',
          alignItems: 'flex-start',
        }}
      >
        <View
          style={{
            width: r(44),
            height: r(44),
            backgroundColor: style.bg,
            borderRadius: r(14),
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name={style.icon} color={style.fg} size={sp(22)} />
        </View>
        <View style={{ width: w(12) }} />
        <View style={{ flex: 1, alignItems: 'flex-start' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch' }}>
            <View
              style={{
                paddingHorizontal: w(8),
                paddingVertical: h(3),
                backgroundColor: style.bg,
                borderRadius: r(6),
              }}
            >
              <Text style={{ fontSize: sp(9.5), fontWeight: '800', color: style.fg }}>{item.category}</Text>
            </View>
            <View style={{ flex: 1 }} />
            {/* Flexible so a long absolute date cannot push the pill off the
                row on a narrow screen. */}
            <View style={{ flexShrink: 1 }}>
              <Text
                numberOfLines={1}
                style={{
                  textAlign: 'right',
                  fontSize: sp(10.5),
                  color: c.textSecondary,
                  fontWeight: '500',
                }}
              >
                {item.timeLabel}
              </Text>
            </View>
          </View>
          <View style={{ height: h(6) }} />
          <Text style={{ fontWeight: isRead ? '700' : '900', fontSize: sp(14), color: c.textPrimary }}>
            {item.title}
          </Text>
          {item.body.length > 0 ? (
            <>
              <View style={{ height: h(4) }} />
              <Text style={{ fontSize: sp(11.5), color: c.textSecondary, lineHeight: sp(11.5) * 1.35 }}>
                {item.body}
              </Text>
            </>
          ) : null}
        </View>
        <View style={{ width: w(8) }} />
        <View
          style={{
            width: r(8),
            height: r(8),
            borderRadius: r(4),
            marginTop: h(4),
            backgroundColor: isRead ? Colors.transparent : style.fg,
          }}
        />
      </Animated.View>
    </Pressable>
  );
}
