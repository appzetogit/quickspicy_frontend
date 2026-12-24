import { useGrowingList } from '../../common_widgets/use_growing_list';
import { SkeletonOrderList } from '../../common_widgets/skeleton_loading';
import { rupees } from '../../../core/utils/money';
import React, { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useScrollToTop } from '@react-navigation/native';
import { useProviderRef, useWatch } from '../../../core/state/riverpod';
import { Haptics } from '../../../core/utils/haptics';
import type { OrderModel } from '../../../data/models/order_model';
import { Icon } from '../../../ui/Icon';
import { showModalBottomSheet, useOverlayClose } from '../../../ui/overlay';
import { router } from '../../../ui/router';
import { Text } from '../../../ui/Text';
import { authViewModelProvider } from '../../auth/viewmodels/auth_viewmodel';
import { AppColors, Colors, usePalette, withAlpha, type Palette } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import { ImageCategory, SmartImage } from '../../common_widgets/smart_image';
import { RouteNames } from '../../navigation/route_names';
import { reorderIntoCart } from '../utils/reorder';
import { ordersViewModelProvider } from '../viewmodels/orders_viewmodel';
import { RateOrderSheet } from '../widgets/rate_order_sheet';

const DAY = 24 * 60 * 60 * 1000;

/**
 * From the filter icon: how far back to look, and which end first. The
 * status pills already filter by status, so the sheet covers the rest.
 */
const PERIODS: Record<string, number | null> = {
  'All time': null,
  'Last 30 days': 30 * DAY,
  'Last 3 months': 91 * DAY,
  'Last 6 months': 182 * DAY,
};

const FILTERS = ['All Orders', 'Ongoing', 'Delivered', 'Cancelled'];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function dayLabel(at: Date | null): string {
  if (at == null) return 'Earlier';
  const now = new Date();
  const d = new Date(at.getFullYear(), at.getMonth(), at.getDate());
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diff = Math.round((today.getTime() - d.getTime()) / DAY);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return `${at.getDate()} ${MONTHS[at.getMonth()]} ${at.getFullYear()}`;
}

function time(at: Date | null): string {
  if (at == null) return '';
  const h = at.getHours() % 12 === 0 ? 12 : at.getHours() % 12;
  const m = String(at.getMinutes()).padStart(2, '0');
  return `${h}:${m} ${at.getHours() >= 12 ? 'PM' : 'AM'}`;
}

/** CircularProgressIndicator at an explicit box size. */
function Spinner({ size, color }: { size: number; color: string }) {
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <ActivityIndicator size="small" color={color} style={{ transform: [{ scale: size / 20 }] }} />
    </View>
  );
}

export function OrdersScreen() {
  const theme = useAppTheme();
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const ref = useProviderRef();
  const isDark = theme.isDark;

  // 0: All Orders, 1: Ongoing, 2: Delivered, 3: Cancelled
  const [selectedFilterIndex, setSelectedFilterIndex] = useState(0);
  const [period, setPeriod] = useState('All time');
  const [oldestFirst, setOldestFirst] = useState(false);
  const [reorderingOrderId, setReorderingOrderId] = useState<string | null>(null);
  const reorderingRef = useRef<string | null>(null);
  const mounted = useRef(true);
  React.useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  const sheetFilterActive = period !== 'All time' || oldestFirst;

  const handleReorder = async (order: OrderModel) => {
    if (reorderingRef.current != null) return;
    Haptics.medium();
    reorderingRef.current = order.id;
    setReorderingOrderId(order.id);
    try {
      const added = await reorderIntoCart(order, ref);
      if (!mounted.current || !added) return;
      void router.push(RouteNames.cart);
    } finally {
      reorderingRef.current = null;
      if (mounted.current) setReorderingOrderId(null);
    }
  };

  /** "Filters" icon: time period and sort order, applied together. */
  const openFilterSheet = async () => {
    Haptics.light();
    const draft = { period, oldestFirst };

    const apply = await showModalBottomSheet<boolean>({
      backgroundColor: palette.bg(Colors.white),
      borderRadius: 24,
      builder: () => <FilterSheet draft={draft} palette={palette} />,
    });

    if (apply === true && mounted.current) {
      setPeriod(draft.period);
      setOldestFirst(draft.oldestFirst);
    }
  };

  const byStatus = (all: OrderModel[]): OrderModel[] => {
    switch (selectedFilterIndex) {
      case 1: // Ongoing
        return all.filter((o) => o.isActive);
      case 2: // Delivered
        return all.filter((o) => o.orderStatus === 'delivered');
      case 3: // Cancelled
        return all.filter((o) => o.orderStatus.startsWith('cancelled'));
      default:
        return all;
    }
  };

  const applyFilter = (all: OrderModel[]): OrderModel[] => {
    const window = PERIODS[period];
    const since = window == null ? null : Date.now() - window;
    const inPeriod =
      since == null ? all : all.filter((o) => o.createdAt != null && o.createdAt.getTime() > since);
    const filtered = byStatus(inPeriod);
    if (!oldestFirst) return filtered;
    // The server sends newest first; the day groups follow list order.
    return [...filtered].reverse();
  };

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: isDark ? AppColors.backgroundDark : palette.bg('#FAFDFF'),
        paddingTop: insets.top,
      }}
    >
      <StatusBar style={isDark ? 'light' : 'dark'} />
      {/* 1. Top Header Row: Back button, Title, Search & Filter icons */}
      <TopHeader palette={palette} sheetFilterActive={sheetFilterActive} onFilter={() => void openFilterSheet()} />

      <View style={{ height: 8 }} />

      {/* 2. Horizontal Filter Status Tabs (Pills) */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flexGrow: 0 }}
        contentContainerStyle={{ paddingHorizontal: 16 }}
      >
        {FILTERS.map((label, index) => {
          const isSelected = selectedFilterIndex === index;
          return (
            <Pressable
              key={label}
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
                  backgroundColor: isSelected ? palette.bg(AppColors.primary) : palette.bg(Colors.white),
                  borderRadius: 16,
                  borderWidth: 1,
                  borderColor: isSelected ? palette.line(AppColors.primary) : palette.line('#E2E8F0'),
                }}
              >
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: isSelected ? '800' : '600',
                    color: isSelected ? Colors.white : palette.fg('#64748B'),
                  }}
                >
                  {label}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </ScrollView>

      <View style={{ height: 12 }} />

      <View style={{ flex: 1 }}>
        <OrdersBody
          isDark={isDark}
          palette={palette}
          applyFilter={applyFilter}
          selectedFilterIndex={selectedFilterIndex}
          reorderingOrderId={reorderingOrderId}
          onReorder={(o) => void handleReorder(o)}
        />
      </View>
    </View>
  );
}

/** 1. Top Header Row (Centered Title, Back button, Search & Filter icons) */
function TopHeader({
  palette,
  sheetFilterActive,
  onFilter,
}: {
  palette: Palette;
  sheetFilterActive: boolean;
  onFilter: () => void;
}) {
  return (
    <View style={{ paddingHorizontal: 16, paddingVertical: 10, flexDirection: 'row', alignItems: 'center' }}>
      {/* Circular Back Button */}
      <Pressable
        onPress={() => {
          Haptics.light();
          if (router.canPop()) {
            router.pop();
          } else {
            router.go(RouteNames.home);
          }
        }}
      >
        <View
          style={{
            width: 38,
            height: 38,
            borderRadius: 19,
            backgroundColor: withAlpha(palette.bg(AppColors.primary), 0.12),
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="arrow_back_rounded" color={palette.fg(AppColors.primary)} size={20} />
        </View>
      </Pressable>

      {/* Title Centered in Expanded */}
      <View style={{ flex: 1, alignItems: 'center' }}>
        <Text
          numberOfLines={1}
          style={{ fontSize: 18, fontWeight: '900', color: palette.fg('#0F172A'), letterSpacing: -0.3 }}
        >
          Order History
        </Text>
      </View>

      {/* Search & Filter Action Icons */}
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Pressable
          accessibilityLabel="Reorder"
          hitSlop={6}
          onPress={() => {
            Haptics.light();
            void router.push(RouteNames.reorder);
          }}
        >
          <Icon name="replay_rounded" color={palette.fg(AppColors.primary)} size={22} />
        </Pressable>
        <View style={{ width: 12 }} />
        <Pressable
          onPress={() => {
            Haptics.light();
            void router.push(RouteNames.search);
          }}
        >
          <Icon name="search_rounded" color={palette.fg(AppColors.primary)} size={22} />
        </Pressable>
        <View style={{ width: 12 }} />
        <Pressable onPress={onFilter}>
          <View>
            <Icon name="tune_rounded" color={palette.fg(AppColors.primary)} size={22} />
            {sheetFilterActive && (
              <View
                style={{
                  position: 'absolute',
                  top: 0,
                  right: 0,
                  width: 8,
                  height: 8,
                  borderRadius: 4,
                  backgroundColor: palette.bg('#EF4444'),
                }}
              />
            )}
          </View>
        </Pressable>
      </View>
    </View>
  );
}

/**
 * Orders Body: strictly NO loading indicator / spinner per user requirement.
 * Shows real backend orders grouped by date or a clean simple text state if empty.
 */
function OrdersBody({
  isDark,
  palette,
  applyFilter,
  selectedFilterIndex,
  reorderingOrderId,
  onReorder,
}: {
  isDark: boolean;
  palette: Palette;
  applyFilter: (all: OrderModel[]) => OrderModel[];
  selectedFilterIndex: number;
  reorderingOrderId: string | null;
  onReorder: (o: OrderModel) => void;
}) {
  const ref = useProviderRef();
  const state = useWatch(ordersViewModelProvider);
  const user = useWatch(authViewModelProvider).value;
  const [refreshing, setRefreshing] = useState(false);
  const scrollRef = useRef<ScrollView>(null);
  // Tap the Orders tab again to scroll back to the top.
  useScrollToTop(scrollRef);

  const filteredOrders = applyFilter(state.orders);
  const list = useGrowingList(filteredOrders.length, () => void ref.read(ordersViewModelProvider.notifier).loadMore());

  // An empty list has three very different causes, and saying "No orders yet"
  // for all of them tells signed-out users and users hitting a failed request
  // something untrue about their own history.
  if (filteredOrders.length === 0) {
    if (user == null) {
      return (
        <SimpleEmptyState
          palette={palette}
          selectedFilterIndex={selectedFilterIndex}
          title="Sign in to see your orders"
          message="Your order history is tied to your account."
          actionLabel="Sign In"
          onAction={() => void router.push(RouteNames.login)}
        />
      );
    }
    // Still fetching: "No orders yet" here read as an empty history until the
    // first order popped in (QA #234).
    if (state.isLoading && state.orders.length === 0) {
      return (
        <View style={{ flex: 1, padding: 16 }}>
          <SkeletonOrderList count={4} />
        </View>
      );
    }
    if (state.error != null) {
      return (
        <SimpleEmptyState
          palette={palette}
          selectedFilterIndex={selectedFilterIndex}
          title="Couldn't load your orders"
          message={state.error}
          actionLabel="Retry"
          onAction={() => void ref.read(ordersViewModelProvider.notifier).refresh()}
        />
      );
    }
    return <SimpleEmptyState palette={palette} selectedFilterIndex={selectedFilterIndex} />;
  }

  // Compute total savings from coupons & rewards across all orders
  const totalSavings = state.orders.reduce((sum, o) => sum + o.couponDiscount + o.deliveryDiscount + o.rewardDiscount, 0.0);

  // Group orders by day label (Today, Yesterday, 26 May 2025, etc.)
  const groups = new Map<string, OrderModel[]>();
  for (const o of filteredOrders.slice(0, list.shown)) {
    const key = dayLabel(o.createdAt);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(o);
  }

  return (
    <ScrollView
      ref={scrollRef}
      onScroll={list.onScroll}
      scrollEventThrottle={32}
      contentContainerStyle={{ paddingHorizontal: 16 }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          colors={[AppColors.primary]}
          tintColor={AppColors.primary}
          onRefresh={async () => {
            setRefreshing(true);
            try {
              await ref.read(ordersViewModelProvider.notifier).refresh({ isRefresh: true });
            } finally {
              setRefreshing(false);
            }
          }}
        />
      }
    >
      {/* 3. Savings Summary Card (Only shown if user has real savings > 0) */}
      {totalSavings > 0 && (
        <>
          <SavingsSummaryCard palette={palette} totalSavings={totalSavings} />
          <View style={{ height: 16 }} />
        </>
      )}

      {/* Date Group Headers & Order Cards */}
      {[...groups.entries()].map(([label, orders]) => (
        <React.Fragment key={label}>
          <Text style={{ fontSize: 14, fontWeight: '900', color: isDark ? Colors.white : palette.fg('#0F172A') }}>
            {label}
          </Text>
          <View style={{ height: 10 }} />
          {orders.map((o) => (
            <React.Fragment key={o.id}>
              <OrderCardFor
                order={o}
                isDark={isDark}
                palette={palette}
                isReordering={reorderingOrderId === o.id}
                onReorder={() => onReorder(o)}
              />
              <View style={{ height: 12 }} />
            </React.Fragment>
          ))}
          <View style={{ height: 6 }} />
        </React.Fragment>
      ))}

      <View style={{ height: 8 }} />

      {/* 5. End of Orders History Footer Card */}
      {!state.hasMore && list.shown >= filteredOrders.length && <EndOfHistoryCard palette={palette} />}

      <View style={{ height: 28 }} />
    </ScrollView>
  );
}

/** 3. Total Savings Summary Banner Card */
function SavingsSummaryCard({ palette, totalSavings }: { palette: Palette; totalSavings: number }) {
  if (totalSavings <= 0) return null;
  const savingsStr = `${rupees(totalSavings)}`;

  return (
    <View
      style={{
        padding: 12,
        backgroundColor: palette.bg('#F7EBE6'),
        borderRadius: 16,
        borderWidth: 1,
        borderColor: withAlpha(palette.line(AppColors.primary), 0.2),
        flexDirection: 'row',
        alignItems: 'center',
      }}
    >
      <View
        style={{
          width: 38,
          height: 38,
          backgroundColor: withAlpha(palette.bg(AppColors.primary), 0.15),
          borderRadius: 10,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name="shopping_bag_outlined" color={palette.fg(AppColors.primary)} size={20} />
      </View>
      <View style={{ width: 10 }} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 13, fontWeight: '900', color: palette.fg('#0F172A') }}>
          {`You've saved ${savingsStr} on your recent orders!`}
        </Text>
        <View style={{ height: 1 }} />
        <Text style={{ fontSize: 10.5, color: palette.fg('#64748B'), fontWeight: '500' }}>
          Thanks for choosing Quick Spicy 💚
        </Text>
      </View>
    </View>
  );
}

/** Order Card Builder from OrderModel data */
function OrderCardFor({
  order: o,
  isDark,
  palette,
  isReordering,
  onReorder,
}: {
  order: OrderModel;
  isDark: boolean;
  palette: Palette;
  isReordering: boolean;
  onReorder: () => void;
}) {
  const itemCount = o.items.reduce((sum, item) => sum + item.quantity, 0);
  const cuisineText = o.items.length > 0 ? o.items.map((i) => i.name).join(', ') : '';

  // Only the customer's own rating of this order — never the restaurant's
  // public average, which the card would label "You rated".
  const ratingVal = o.foodRating > 0 ? o.foodRating : null;

  return (
    <OrderCard
      order={o}
      isDark={isDark}
      palette={palette}
      restaurantName={o.restaurantName}
      cuisine={cuisineText}
      orderId={o.orderNumber.length > 0 ? o.orderNumber : o.id}
      timeMeta={`${time(o.createdAt)}  •  ${itemCount} Item${itemCount === 1 ? '' : 's'}  •  ${rupees(o.total)}`}
      rating={ratingVal?.toFixed(1) ?? null}
      orderStatus={o.orderStatus}
      statusLabel={o.statusLabel}
      deliveredTime={time(o.deliveredAt ?? o.createdAt)}
      imageUrl={o.restaurantImage}
      isReordering={isReordering}
      onReorder={onReorder}
    />
  );
}

/** Single Order Card */
function OrderCard({
  order,
  isDark,
  palette,
  restaurantName,
  cuisine,
  orderId,
  timeMeta,
  rating,
  orderStatus,
  statusLabel,
  deliveredTime,
  imageUrl,
  isReordering,
  onReorder,
}: {
  order: OrderModel;
  isDark: boolean;
  palette: Palette;
  restaurantName: string;
  cuisine: string;
  orderId: string;
  timeMeta: string;
  rating: string | null;
  orderStatus: string;
  statusLabel: string;
  deliveredTime: string;
  imageUrl: string;
  isReordering: boolean;
  onReorder: () => void;
}) {
  const ref = useProviderRef();
  const isDelivered = orderStatus === 'delivered';
  const isCancelled = orderStatus.startsWith('cancelled');

  let badgeBgColor: string;
  let badgeTextColor: string;
  let badgeIcon: string;
  if (isDelivered) {
    badgeBgColor = '#DCFCE7';
    badgeTextColor = '#15803D';
    badgeIcon = 'check_circle_rounded';
  } else if (isCancelled) {
    badgeBgColor = '#FEE2E2';
    badgeTextColor = '#B91C1C';
    badgeIcon = 'cancel_rounded';
  } else {
    badgeBgColor = '#F7EBE6';
    badgeTextColor = AppColors.primary;
    badgeIcon = 'two_wheeler_rounded';
  }

  return (
    <Pressable
      onPress={() => {
        Haptics.light();
        // The server id, not the display number: "#QS-12" broke the path, and chat/tracking key on the id.
        void router.push(`/orders/details/${encodeURIComponent(order.id.length > 0 ? order.id : orderId)}`);
      }}
    >
      <View
        style={{
          padding: 12,
          backgroundColor: isDark ? AppColors.surfaceDark : palette.bg(Colors.white),
          borderRadius: 16,
          borderWidth: 1,
          borderColor: palette.line('#E2E8F0'),
          shadowColor: '#000000',
          shadowOpacity: 0.03,
          shadowRadius: 3,
          shadowOffset: { width: 0, height: 2 },
          elevation: 1,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
          {/* Left Restaurant Image (72x72) */}
          <View style={{ width: 72, height: 72, borderRadius: 14, overflow: 'hidden' }}>
            <SmartImage url={imageUrl} category={ImageCategory.restaurant} width={72} height={72} fit="cover" />
          </View>
          <View style={{ width: 10 }} />

          {/* Middle Details Column */}
          <View style={{ flex: 1 }}>
            <Text
              numberOfLines={1}
              style={{ fontSize: 14.5, fontWeight: '900', color: isDark ? Colors.white : palette.fg('#0F172A') }}
            >
              {restaurantName}
            </Text>
            <View style={{ height: 1 }} />
            <Text numberOfLines={1} style={{ fontSize: 10.5, color: palette.fg('#64748B'), fontWeight: '500' }}>
              {cuisine}
            </Text>
            <View style={{ height: 2 }} />
            {/* Unconstrained, this wrapped across two lines inside a narrow space. */}
            <Text numberOfLines={1} style={{ fontSize: 11, fontWeight: '800', color: palette.fg('#334155') }}>
              {orderId}
            </Text>
            <View style={{ height: 4 }} />
            <Text numberOfLines={1} style={{ fontSize: 9.5, color: palette.fg('#94A3B8'), fontWeight: '500' }}>
              {timeMeta}
            </Text>
          </View>

          <View style={{ width: 6 }} />

          {/* Right Status Badge Column */}
          <View style={{ alignItems: 'flex-end' }}>
            <View
              style={{
                paddingHorizontal: 8,
                paddingVertical: 4,
                backgroundColor: badgeBgColor,
                borderRadius: 8,
                flexDirection: 'row',
                alignItems: 'center',
              }}
            >
              <Icon name={badgeIcon} size={12} color={badgeTextColor} />
              <View style={{ width: 4 }} />
              <Text style={{ fontSize: 10, fontWeight: '900', color: badgeTextColor }}>{statusLabel}</Text>
            </View>
            <View style={{ height: 8 }} />
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text
                style={{
                  textAlign: 'right',
                  fontSize: 9.5,
                  color: palette.fg('#64748B'),
                  fontWeight: '500',
                  lineHeight: 9.5 * 1.1,
                }}
              >
                {isDelivered
                  ? `Delivered on\n${deliveredTime}`
                  : isCancelled
                    ? `Cancelled on\n${deliveredTime}`
                    : order.compactEtaLabel != null
                      ? `Arriving in\n${order.compactEtaLabel}`
                      : deliveredTime}
              </Text>
              <View style={{ width: 2 }} />
              <Icon name="chevron_right_rounded" color={palette.fg('#94A3B8')} size={16} />
            </View>
          </View>
        </View>

        <View style={{ height: 10 }} />
        <View style={{ height: 0.8, backgroundColor: palette.line('#F1F5F9') }} />
        <View style={{ height: 8 }} />

        {/* Full-width prompt to rate, on delivered orders not yet rated. Ratings
            are only accepted on delivered orders, and only once. */}
        {isDelivered && rating == null && (
          <>
            <Pressable
              onPress={async () => {
                Haptics.light();
                const rated = await RateOrderSheet.show(order);
                if (rated === true) {
                  void ref.read(ordersViewModelProvider.notifier).refresh({ isRefresh: true });
                }
              }}
            >
              <View
                style={{
                  width: '100%',
                  paddingHorizontal: 12,
                  paddingVertical: 11,
                  backgroundColor: palette.bg('#EFFCF6'),
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: withAlpha(palette.line('#16A34A'), 0.25),
                  flexDirection: 'row',
                  alignItems: 'center',
                }}
              >
                <Icon name="star_rounded" size={18} color={palette.fg('#16A34A')} />
                <View style={{ width: 8 }} />
                <Text
                  numberOfLines={1}
                  style={{ flex: 1, fontSize: 12.5, fontWeight: '800', color: palette.fg('#15803D') }}
                >
                  Rate your food & delivery experience
                </Text>
                <Icon name="chevron_right_rounded" size={18} color={palette.fg('#16A34A')} />
              </View>
            </Pressable>
            <View style={{ height: 10 }} />
          </>
        )}

        {/* Bottom Actions Row: Rating Pill & Reorder Button */}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          {rating != null ? (
            <View style={{ flexShrink: 1, flexDirection: 'row', alignItems: 'center' }}>
              <Icon name="star_border_rounded" size={13} color={palette.fg(AppColors.primary)} />
              <View style={{ width: 3 }} />
              <Text
                numberOfLines={1}
                style={{ flexShrink: 1, fontSize: 10.5, color: palette.fg('#64748B'), fontWeight: '500' }}
              >
                You rated
              </Text>
              <View style={{ width: 4 }} />
              <Icon name="star_rounded" size={12} color={palette.fg(AppColors.primary)} />
              <View style={{ width: 2 }} />
              <Text style={{ fontSize: 11, fontWeight: '900', color: palette.fg(AppColors.primary) }}>{rating}</Text>
            </View>
          ) : (
            // No "Rate Order" link here — the full-width prompt above already offers it.
            <View />
          )}

          {/* Reorder only once the order arrived; a cancelled or live one has nothing to repeat yet. */}
          {isDelivered && (
          <Pressable disabled={isReordering} onPress={onReorder}>
            <View
              style={{
                paddingHorizontal: 12,
                paddingVertical: 5,
                backgroundColor: palette.bg(Colors.white),
                borderRadius: 10,
                borderWidth: 1.2,
                borderColor: palette.line(AppColors.primary),
              }}
            >
              {isReordering ? (
                <Spinner size={13} color={AppColors.primary} />
              ) : (
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Icon name="autorenew_rounded" size={13} color={palette.fg(AppColors.primary)} />
                  <View style={{ width: 4 }} />
                  <Text style={{ fontSize: 11, fontWeight: '900', color: palette.fg(AppColors.primary) }}>Reorder</Text>
                </View>
              )}
            </View>
          </Pressable>
          )}
        </View>
      </View>
    </Pressable>
  );
}

/** 5. End of Orders History Footer Card */
function EndOfHistoryCard({ palette }: { palette: Palette }) {
  return (
    <View
      style={{
        padding: 14,
        backgroundColor: palette.bg('#F7EBE6'),
        borderRadius: 18,
        borderWidth: 1,
        borderColor: withAlpha(palette.line(AppColors.primary), 0.2),
        flexDirection: 'row',
        alignItems: 'center',
      }}
    >
      <View style={{ flex: 1, alignItems: 'center' }}>
        <Text style={{ fontSize: 12.5, fontWeight: '900', color: palette.fg('#0F172A') }}>
          That's all your orders!
        </Text>
        <View style={{ height: 2 }} />
        <Text style={{ fontSize: 10.5, color: palette.fg('#64748B'), fontWeight: '500' }}>
          You've reached the end of your order history.
        </Text>
      </View>
      <View
        style={{
          width: 36,
          height: 36,
          borderRadius: 18,
          backgroundColor: withAlpha(palette.bg(AppColors.primary), 0.15),
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name="shopping_bag_outlined" color={palette.fg(AppColors.primary)} size={18} />
      </View>
    </View>
  );
}

/** Simple Text Empty State when no orders exist (NO loader/spinner shown) */
function SimpleEmptyState({
  palette,
  selectedFilterIndex,
  title,
  message,
  actionLabel,
  onAction,
}: {
  palette: Palette;
  selectedFilterIndex: number;
  title?: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ paddingHorizontal: 32, alignItems: 'center' }}>
        <View
          style={{
            width: 60,
            height: 60,
            borderRadius: 30,
            backgroundColor: withAlpha(palette.bg(AppColors.primary), 0.1),
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="receipt_long_rounded" size={28} color={palette.fg(AppColors.primary)} />
        </View>
        <View style={{ height: 14 }} />
        <Text style={{ textAlign: 'center', fontSize: 16, fontWeight: '800', color: palette.fg('#0F172A') }}>
          {title ?? (selectedFilterIndex === 0 ? 'No orders yet' : 'No orders in this status')}
        </Text>
        <View style={{ height: 6 }} />
        <Text style={{ textAlign: 'center', fontSize: 12.5, color: palette.fg('#64748B') }}>
          {message ??
            (selectedFilterIndex === 0
              ? 'Your order history will show up here once you place an order.'
              : 'Try selecting a different order status filter.')}
        </Text>
        {(actionLabel != null || selectedFilterIndex === 0) && (
          <>
            <View style={{ height: 18 }} />
            <Pressable
              onPress={onAction ?? (() => router.go(RouteNames.home))}
              style={{
                // Theme minimumSize is (infinity, 56) → full width; padding overrides height.
                alignSelf: 'stretch',
                minHeight: 56,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: palette.bg(AppColors.primary),
                paddingHorizontal: 24,
                paddingVertical: 12,
                borderRadius: 12,
              }}
            >
              <Text style={{ color: Colors.white, fontWeight: '800', fontSize: 13, letterSpacing: 0.5 }}>
                {actionLabel ?? 'Browse Restaurants'}
              </Text>
            </Pressable>
          </>
        )}
      </View>
    </View>
  );
}

/** Filter sheet (StatefulBuilder): edits [draft] in place; pops true on Apply. */
function FilterSheet({ draft, palette }: { draft: { period: string; oldestFirst: boolean }; palette: Palette }) {
  const pop = useOverlayClose();
  const [period, setPeriod] = useState(draft.period);
  const [oldestFirst, setOldestFirst] = useState(draft.oldestFirst);
  draft.period = period;
  draft.oldestFirst = oldestFirst;

  const chip = (label: string, selected: boolean, onTap: () => void) => (
    <Pressable key={label} onPress={onTap}>
      <View
        style={{
          height: 32,
          paddingHorizontal: 12,
          borderRadius: 8,
          borderWidth: 1,
          justifyContent: 'center',
          backgroundColor: selected ? palette.bg(AppColors.primary) : palette.bg(Colors.white),
          borderColor: selected ? palette.line(AppColors.primary) : palette.line('#E2E8F0'),
        }}
      >
        <Text style={{ fontSize: 14, fontWeight: '700', color: selected ? Colors.white : palette.fg('#475569') }}>
          {label}
        </Text>
      </View>
    </Pressable>
  );
  const heading = { fontSize: 14, fontWeight: '800' as const, color: palette.fg('#0F172A') };

  return (
    <View style={{ paddingLeft: 20, paddingTop: 20, paddingRight: 20, paddingBottom: 12 }}>
      <Text style={{ fontSize: 18, fontWeight: '900', color: palette.fg('#0F172A') }}>Filter orders</Text>
      <View style={{ height: 16 }} />
      <Text style={heading}>Time period</Text>
      <View style={{ height: 8 }} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {Object.keys(PERIODS).map((label) => chip(label, period === label, () => setPeriod(label)))}
      </View>
      <View style={{ height: 16 }} />
      <Text style={heading}>Sort by</Text>
      <View style={{ height: 8 }} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 8 }}>
        {chip('Newest first', !oldestFirst, () => setOldestFirst(false))}
        {chip('Oldest first', oldestFirst, () => setOldestFirst(true))}
      </View>
      <View style={{ height: 20 }} />
      <View style={{ flexDirection: 'row' }}>
        <Pressable
          style={{
            flex: 1,
            height: 46,
            borderRadius: 23,
            borderWidth: 1,
            borderColor: palette.line('#E2E8F0'),
            alignItems: 'center',
            justifyContent: 'center',
          }}
          onPress={() => {
            setPeriod('All time');
            setOldestFirst(false);
          }}
        >
          <Text style={{ color: palette.fg('#475569'), fontSize: 16, fontWeight: '600', letterSpacing: 0.5 }}>
            Reset
          </Text>
        </Pressable>
        <View style={{ width: 12 }} />
        <Pressable
          style={{
            flex: 1,
            height: 46,
            borderRadius: 24,
            backgroundColor: palette.bg(AppColors.primary),
            alignItems: 'center',
            justifyContent: 'center',
          }}
          onPress={() => pop(true)}
        >
          <Text style={{ color: Colors.white, fontSize: 16, fontWeight: '800', letterSpacing: 0.5 }}>Apply</Text>
        </Pressable>
      </View>
    </View>
  );
}
