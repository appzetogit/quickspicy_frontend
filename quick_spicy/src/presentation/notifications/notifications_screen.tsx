import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../../ui/Text';
import { Icon } from '../../ui/Icon';
import { router } from '../../ui/router';
import { useProviderRef, useWatch } from '../../core/state/riverpod';
import { Haptics } from '../../core/utils/haptics';
import { PushDeepLink } from '../../platform/notifications/push_service';
import { openPushLink } from './open_push_link';
import type { AppNotification } from '../../data/models/wallet_model';
import { AppColors, Colors, usePalette, withAlpha } from '../branding/app_colors';
import { useAppTheme } from '../branding/app_theme';
import { AppRefreshIndicator } from '../common_widgets/app_refresh_indicator';
import { RouteNames } from '../navigation/route_names';
import { notificationInboxProvider } from './viewmodels/notification_inbox_viewmodel';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function iconFor(category: string): string {
  switch (category.toLowerCase()) {
    case 'order':
      return 'shopping_bag_rounded';
    case 'delivery':
      return 'two_wheeler_rounded';
    case 'wallet':
    case 'cashback':
    case 'refund':
      return 'account_balance_wallet_rounded';
    case 'offer':
    case 'promotion':
      return 'local_offer_rounded';
    case 'referral':
      return 'card_giftcard_rounded';
    default:
      return 'notifications_rounded';
  }
}

function dayLabel(at: Date | null | undefined): string {
  if (at == null) return 'Earlier';
  const now = new Date();
  const d = new Date(at.getFullYear(), at.getMonth(), at.getDate());
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diff = Math.floor((today.getTime() - d.getTime()) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return `${at.getDate()} ${MONTHS[at.getMonth()]} ${at.getFullYear()}`;
}

function time(at: Date | null | undefined): string {
  if (at == null) return '';
  const h = at.getHours() % 12 === 0 ? 12 : at.getHours() % 12;
  const m = String(at.getMinutes()).padStart(2, '0');
  return `${h}:${m} ${at.getHours() >= 12 ? 'PM' : 'AM'}`;
}

const isOrder = (n: AppNotification) => {
  const c = n.category.toLowerCase();
  return c === 'order' || c === 'delivery';
};
const isOffer = (n: AppNotification) => {
  const c = n.category.toLowerCase();
  return c === 'offer' || c === 'promotion' || c === 'cashback';
};
const isAccount = (n: AppNotification) => {
  const c = n.category.toLowerCase();
  return c === 'account' || c === 'wallet' || c === 'referral';
};

export function NotificationsScreen() {
  const ref = useProviderRef();
  const theme = useAppTheme();
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const isDark = theme.isDark;
  const [selectedFilterIndex, setSelectedFilterIndex] = useState(0); // 0: All, 1: Orders, 2: Offers, 3: Account
  const state = useWatch(notificationInboxProvider);

  useEffect(() => {
    // The inbox loads once at sign-in; pushes that arrived since must show
    // when the screen is opened, not after the next app start.
    void Promise.resolve().then(() => ref.read(notificationInboxProvider.notifier).refresh());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ink = palette.fg('#0F172A');
  const muted = palette.fg('#64748B');

  const inboxMessage = ({
    icon,
    title,
    subtitle,
    actionLabel,
    onAction,
  }: {
    icon: string;
    title: string;
    subtitle: string;
    actionLabel?: string;
    onAction?: () => void;
  }) => (
    <View style={{ paddingVertical: 36, paddingHorizontal: 24, alignItems: 'center' }}>
      <Icon name={icon} size={52} color={withAlpha(AppColors.primary, 0.35)} />
      <View style={{ height: 14 }} />
      <Text style={{ textAlign: 'center', fontSize: 16, fontWeight: '800', color: ink }}>{title}</Text>
      <View style={{ height: 6 }} />
      <Text style={{ textAlign: 'center', fontSize: 13, color: muted }}>{subtitle}</Text>
      {actionLabel != null && (
        <>
          <View style={{ height: 16 }} />
          <Pressable
            onPress={onAction}
            style={{
              backgroundColor: AppColors.primary,
              borderRadius: 12,
              paddingHorizontal: 24,
              height: 40,
              justifyContent: 'center',
              elevation: 1,
              shadowColor: '#000',
              shadowOpacity: 0.2,
              shadowRadius: 1,
              shadowOffset: { width: 0, height: 1 },
            }}
          >
            <Text style={{ color: Colors.white, fontSize: 14, fontWeight: '500', letterSpacing: 0.1 }}>{actionLabel}</Text>
          </Pressable>
        </>
      )}
    </View>
  );

  /** Single Notification Card Component */
  const notificationCard = (p: {
    icon: string;
    iconBg: string;
    iconColor: string;
    title: string;
    subtitle: string;
    time: string;
    isUnread: boolean;
    hasDot: boolean;
    link: PushDeepLink;
    codeHighlight?: string;
    notificationId?: string;
    imageUrl?: string | null;
  }) => (
    <Pressable
      onPress={() => {
        Haptics.light();
        if (p.notificationId != null && p.isUnread) {
          void ref.read(notificationInboxProvider.notifier).markRead(p.notificationId);
        }
        openPushLink(p.link);
      }}
    >
      <View
        style={{
          padding: 12,
          backgroundColor: palette.bg(Colors.white),
          borderRadius: 16,
          borderWidth: 1,
          borderColor: palette.line('#E2E8F0'),
          shadowColor: '#000',
          shadowOpacity: 0.03,
          shadowRadius: 3,
          shadowOffset: { width: 0, height: 2 },
          elevation: 1,
          flexDirection: 'row',
          alignItems: 'flex-start',
        }}
      >
        <View>
          <View
            style={{
              width: 40,
              height: 40,
              borderRadius: 20,
              backgroundColor: p.iconBg,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name={p.icon} color={p.iconColor} size={20} />
          </View>
          {p.hasDot && (
            <View
              style={{
                position: 'absolute',
                top: 0,
                right: 0,
                width: 10,
                height: 10,
                borderRadius: 5,
                backgroundColor: palette.bg('#16A34A'),
                borderWidth: 1.5,
                borderColor: palette.line(Colors.white),
              }}
            />
          )}
        </View>

        <View style={{ width: 12 }} />

        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 13.5, fontWeight: '900', color: ink }}>{p.title}</Text>
          <View style={{ height: 2 }} />
          {p.codeHighlight != null ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' }}>
              <Text style={{ fontSize: 11, color: muted, fontWeight: '500' }}>{p.subtitle.split(p.codeHighlight)[0]}</Text>
              <View style={{ paddingHorizontal: 4, paddingVertical: 1, backgroundColor: palette.bg('#DCFCE7'), borderRadius: 4 }}>
                <Text style={{ fontSize: 9.5, fontWeight: '900', color: palette.fg('#16A34A') }}>{p.codeHighlight}</Text>
              </View>
            </View>
          ) : (
            <Text style={{ fontSize: 11, color: muted, fontWeight: '500', lineHeight: 11 * 1.25 }}>{p.subtitle}</Text>
          )}
          {p.imageUrl != null && <NotificationImage url={p.imageUrl} />}
        </View>

        <View style={{ width: 8 }} />

        <View style={{ alignItems: 'flex-end' }}>
          <Text style={{ fontSize: 9.5, color: palette.fg('#94A3B8'), fontWeight: '500' }}>{p.time}</Text>
          <View style={{ height: 10 }} />
          {p.hasDot ? (
            <View style={{ width: 7, height: 7, borderRadius: 3.5, backgroundColor: palette.bg('#16A34A') }} />
          ) : (
            <Icon name="chevron_right_rounded" color={palette.fg('#94A3B8')} size={16} />
          )}
        </View>
      </View>
    </Pressable>
  );

  /**
   * Real notification inbox, grouped by day. Tapping a card marks it read and
   * follows the server-supplied deep link when there is one.
   */
  const inboxList = () => {
    if (state.isLoading && state.items.length === 0) {
      return inboxMessage({
        icon: 'notifications_none_rounded',
        title: 'Loading notifications…',
        subtitle: 'Checking for your latest updates and offers.',
      });
    }
    if (state.error != null && state.items.length === 0) {
      return inboxMessage({
        icon: 'wifi_off_rounded',
        title: "Couldn't load notifications",
        subtitle: state.error,
        actionLabel: 'Retry',
        onAction: () => void ref.read(notificationInboxProvider.notifier).refresh(),
      });
    }

    let displayItems = state.items;
    if (selectedFilterIndex === 1) displayItems = state.items.filter(isOrder);
    else if (selectedFilterIndex === 2) displayItems = state.items.filter(isOffer);
    else if (selectedFilterIndex === 3) displayItems = state.items.filter(isAccount);

    if (displayItems.length === 0) {
      const categoryName = ['All', 'Orders', 'Offers', 'Account'][selectedFilterIndex];
      return inboxMessage({
        icon: 'notifications_none_rounded',
        title: 'No notifications yet',
        subtitle:
          selectedFilterIndex === 0
            ? "You're all caught up! Order updates, offers, and news will show up here."
            : `No ${categoryName} notifications found.`,
      });
    }

    const groups = new Map<string, AppNotification[]>();
    for (const n of displayItems) {
      const key = dayLabel(n.createdAt);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(n);
    }

    return (
      <View>
        {[...groups.entries()].map(([label, items]) => (
          <View key={label}>
            <Text style={{ fontSize: 14, fontWeight: '900', color: ink }}>{label}</Text>
            <View style={{ height: 10 }} />
            {items.map((n) => (
              <View key={n.id}>
                {notificationCard({
                  icon: iconFor(n.category),
                  iconBg: '#F7EBE6',
                  iconColor: AppColors.primary,
                  title: n.title,
                  subtitle: n.message,
                  time: time(n.createdAt),
                  isUnread: !n.isRead,
                  hasDot: !n.isRead,
                  link: PushDeepLink.fromData({
                    // Server rows file the type under `category` when metadata has none.
                    type: n.data['type'] ?? n.data['event'] ?? n.category,
                    ...n.data,
                    link: n.link ?? n.data['link'],
                  }),
                  notificationId: n.id,
                  imageUrl: n.imageUrl,
                })}
                <View style={{ height: 10 }} />
              </View>
            ))}
            <View style={{ height: 10 }} />
          </View>
        ))}
        {state.page < state.totalPages && (
          <View style={{ alignItems: 'center' }}>
            <Pressable
              disabled={state.isLoadingMore}
              onPress={() => void ref.read(notificationInboxProvider.notifier).loadMore()}
              style={{ paddingHorizontal: 12, height: 40, justifyContent: 'center' }}
            >
              <Text
                style={{
                  fontSize: 14,
                  fontWeight: '500',
                  color: state.isLoadingMore ? withAlpha(theme.colorScheme.onSurface, 0.38) : theme.colorScheme.primary,
                }}
              >
                {state.isLoadingMore ? 'Loading…' : 'Load more'}
              </Text>
            </Pressable>
          </View>
        )}
      </View>
    );
  };

  // ---- 1. Top header ------------------------------------------------------------------
  const topHeader = (
    <View
      style={{ paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}
    >
      <Pressable
        onPress={() => {
          Haptics.light();
          if (router.canPop()) router.pop();
          else router.go(RouteNames.home);
        }}
      >
        <View
          style={{
            width: 38,
            height: 38,
            borderRadius: 19,
            backgroundColor: palette.bg(Colors.white),
            borderWidth: 1,
            borderColor: palette.line('#E2E8F0'),
            alignItems: 'center',
            justifyContent: 'center',
            shadowColor: '#000',
            shadowOpacity: 0.03,
            shadowRadius: 3,
            shadowOffset: { width: 0, height: 2 },
            elevation: 1,
          }}
        >
          <Icon name="arrow_back_rounded" color={ink} size={20} />
        </View>
      </Pressable>
      <Text style={{ fontSize: 18, fontWeight: '900', color: ink, letterSpacing: -0.3 }}>Notifications</Text>
      {/* Right slot: "Mark all read" while anything is unread, else a spacer balancing the back button. */}
      {state.unreadCount > 0 || state.items.some((n) => !n.isRead) ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Mark all as read"
          hitSlop={8}
          onPress={() => {
            Haptics.light();
            void ref.read(notificationInboxProvider.notifier).markAllRead();
          }}
          style={{ flexDirection: 'row', alignItems: 'center', minWidth: 38, justifyContent: 'flex-end' }}
        >
          <Icon name="done_all_rounded" size={16} color={AppColors.primary} />
          <View style={{ width: 4 }} />
          <Text style={{ fontSize: 12.5, fontWeight: '700', color: AppColors.primary }}>Mark all read</Text>
        </Pressable>
      ) : (
        <View style={{ width: 38 }} />
      )}
    </View>
  );

  // ---- 2. Filter pills ------------------------------------------------------------------
  const filters = [
    { label: 'All', count: `${state.items.length}` },
    { label: 'Orders', count: `${state.items.filter(isOrder).length}` },
    { label: 'Offers', count: `${state.items.filter(isOffer).length}` },
    { label: 'Account', count: `${state.items.filter(isAccount).length}` },
  ];
  const filterPills = (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16 }} style={{ flexGrow: 0 }}>
      {filters.map((item, index) => {
        const isSelected = selectedFilterIndex === index;
        return (
          <Pressable
            key={item.label}
            onPress={() => {
              Haptics.light();
              setSelectedFilterIndex(index);
            }}
          >
            <View
              style={{
                marginRight: 8,
                paddingHorizontal: 14,
                paddingVertical: 8,
                backgroundColor: isSelected ? palette.bg('#F7EBE6') : palette.bg(Colors.white),
                borderRadius: 16,
                borderWidth: isSelected ? 1.5 : 1,
                borderColor: isSelected ? AppColors.primary : palette.line('#E2E8F0'),
                flexDirection: 'row',
                alignItems: 'center',
              }}
            >
              <Text
                style={{ fontSize: 12, fontWeight: isSelected ? '900' : '600', color: isSelected ? AppColors.primary : muted }}
              >
                {item.label}
              </Text>
              <View style={{ width: 6 }} />
              <View
                style={{
                  paddingHorizontal: 5,
                  paddingVertical: 1,
                  backgroundColor: isSelected ? withAlpha(AppColors.primary, 0.15) : '#F1F5F9',
                  borderRadius: 8,
                }}
              >
                <Text style={{ fontSize: 9.5, fontWeight: '900', color: isSelected ? AppColors.primary : muted }}>{item.count}</Text>
              </View>
            </View>
          </Pressable>
        );
      })}
    </ScrollView>
  );

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: isDark ? AppColors.backgroundDark : palette.bg('#FAFDFF'),
        paddingTop: insets.top,
        paddingBottom: insets.bottom,
      }}
    >
      {/* 1. Top Header Row: Back Button, Title */}
      {topHeader}
      <View style={{ height: 8 }} />
      {/* 2. Filter Category Pills with Dynamic Badges */}
      {filterPills}
      <View style={{ height: 12 }} />
      <View style={{ flex: 1 }}>
        <AppRefreshIndicator
          onRefresh={async () => {
            await ref.read(notificationInboxProvider.notifier).refresh();
          }}
        >
          <ScrollView alwaysBounceVertical contentContainerStyle={{ paddingHorizontal: 16 }}>
            <View style={{ height: 4 }} />
            {/* Real inbox: GET /food/notifications/inbox */}
            {inboxList()}
            <View style={{ height: 28 }} />
          </ScrollView>
        </AppRefreshIndicator>
      </View>
    </View>
  );
}

/** ClipRRect(10) + AspectRatio(2) network image; the box stays empty if it fails to load. */
function NotificationImage({ url }: { url: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <>
      <View style={{ height: 8 }} />
      <View style={{ borderRadius: 10, overflow: 'hidden', aspectRatio: 2, width: '100%' }}>
        {!failed && (
          <Image source={{ uri: url }} style={{ width: '100%', height: '100%' }} contentFit="cover" onError={() => setFailed(true)} />
        )}
      </View>
    </>
  );
}
