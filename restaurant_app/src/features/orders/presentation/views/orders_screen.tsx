import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  FlatList,
  Pressable,
  ScrollView,
  Switch,
  View,
  useWindowDimensions,
} from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { router } from '../../../../ui/router';
import { showDialog, showSnackBar } from '../../../../ui/overlay';
import { useProviderRef, useWatch } from '../../../../core/state/riverpod';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { useAppTheme } from '../../../../presentation/branding/app_theme';
import { AppColors } from '../../../../config/theme/app_colors';
import { ApiException } from '../../../../core/network/api_exception';
import { confirmGoOffline } from '../../../../core/widgets/confirm_go_offline';
import { AppRefreshIndicator } from '../../../../core/widgets/app_refresh_indicator';
import { notificationsControllerProvider } from '../../../notifications/presentation/controllers/notifications_controller';
import { OrderModel } from '../../domain/order_model';
import { liveOrdersControllerProvider } from '../controllers/live_orders_controller';
import { LiveOrderCard } from '../widgets/live_order_card';
import { OrderRatingStrip } from '../widgets/order_rating_strip';
import { restaurantProfileControllerProvider } from '../../../restaurant_profile/presentation/controllers/restaurant_profile_controller';
import { useFloatingNavClearance } from '../../../../core/widgets/floating_nav_clearance';
import { rupees } from '../../../../core/utils/money';

const _images = {
  closeStore: require('../../../../../assets/images/close_store.gif'),
  online: require('../../../../../assets/images/online.gif'),
  cancelled: require('../../../../../assets/images/cancelled.webp'),
  newOrder: require('../../../../../assets/images/new_order.webp'),
};

class _TabConfig {
  constructor(
    readonly label: string,
    readonly icon: string,
  ) {}
}

const _tabs = [
  new _TabConfig('New Orders', 'receipt_long_outlined'),
  new _TabConfig('All', 'layers_outlined'),
  new _TabConfig('Preparing', 'soup_kitchen_outlined'),
  new _TabConfig('Ready', 'shopping_bag_outlined'),
  new _TabConfig('Out for delivery', 'delivery_dining_outlined'),
  new _TabConfig('Completed', 'check_circle_outline'),
  new _TabConfig('Cancelled', 'cancel_outlined'),
];

const _MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** DateFormat('d MMM  •  h:mm a'). */
function _formatDate(d: Date): string {
  const h = d.getHours() % 12 === 0 ? 12 : d.getHours() % 12;
  const m = String(d.getMinutes()).padStart(2, '0');
  return `${d.getDate()} ${_MONTHS[d.getMonth()]}  •  ${h}:${m} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
}

const _byNewest = (a: OrderModel, b: OrderModel) => b.createdAt.getTime() - a.createdAt.getTime();

export function OrdersScreen() {
  const ref = useProviderRef();
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  // The floating nav overlays the lists; this keeps their last row reachable.
  const navClearance = useFloatingNavClearance();
  const { width: screenWidth } = useWindowDimensions();
  const ordersAsync = useWatch(liveOrdersControllerProvider);
  const restaurant = useWatch(restaurantProfileControllerProvider).value;
  const unreadCount = useWatch(notificationsControllerProvider).value?.unreadCount ?? 0;
  const isDarkMode = theme.isDark;

  // DefaultTabController: TabBar and swipeable TabBarView share one index.
  const [tabIndex, setTabIndex] = useState(0);
  const pagerRef = useRef<FlatList<number>>(null);
  const tabBarRef = useRef<ScrollView>(null);
  const tabX = useRef<number[]>([]);

  const selectTab = (i: number) => {
    setTabIndex(i);
    pagerRef.current?.scrollToOffset({ offset: i * screenWidth, animated: true });
    tabBarRef.current?.scrollTo({ x: Math.max(0, (tabX.current[i] ?? 0) - 16), animated: true });
  };

  const onRefresh = () => ref.read(liveOrdersControllerProvider.notifier).refresh();
  const mutedText = { ...theme.textTheme.titleMedium, color: withAlpha(theme.colorScheme.onSurface, 0.6), fontWeight: '500' as const };

  const buildEmpty = (emptyText: string, emptyImage?: number | null, headerCount?: string | null) => (
    <AppRefreshIndicator
      onRefresh={onRefresh}
      child={
        <ScrollView contentContainerStyle={{ paddingBottom: navClearance }}>
          {headerCount != null ? (
            <Text
              style={[
                theme.textTheme.bodyMedium,
                { paddingLeft: 16, paddingRight: 16, paddingTop: 16, color: withAlpha(theme.colorScheme.onSurface, 0.6) },
              ]}
            >
              {headerCount}
            </Text>
          ) : null}
          <View style={{ paddingVertical: 100, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center' }}>
            {emptyImage != null ? (
              <>
                <View style={{ width: 350, height: 350, borderRadius: 175, overflow: 'hidden' }}>
                  <Image source={emptyImage} style={{ width: 350, height: 350 }} contentFit="cover" />
                </View>
                <View style={{ height: 32 }} />
              </>
            ) : null}
            <Text style={[mutedText, { textAlign: 'center' }]}>{emptyText}</Text>
          </View>
        </ScrollView>
      }
    />
  );

  const buildLiveOrderList = (orders: OrderModel[], emptyText: string, emptyImage?: number | null) => {
    if (orders.length === 0) return buildEmpty(emptyText, emptyImage);
    return (
      <AppRefreshIndicator
        onRefresh={onRefresh}
        child={
          <FlatList
            // The floating nav bar sits over the list (extendBody); its
            // height arrives as bottom padding, so the last card clears it.
            contentContainerStyle={{ paddingLeft: 16, paddingTop: 16, paddingRight: 16, paddingBottom: navClearance }}
            data={[null, ...orders]} // +1 for header
            keyExtractor={(o, i) => (o == null ? '__header' : `${o.id}_${i}`)}
            ItemSeparatorComponent={() => <View style={{ height: 16 }} />}
            renderItem={({ item }) => (item == null ? <_LiveOrderHeader /> : <LiveOrderCard order={item} />)}
          />
        }
      />
    );
  };

  const buildOrderList = (orders: OrderModel[], emptyText: string) => {
    if (orders.length === 0) return buildEmpty(emptyText);
    return (
      <AppRefreshIndicator
        onRefresh={onRefresh}
        child={
          <FlatList
            // The floating nav bar sits over the list (extendBody); its
            // height arrives as bottom padding, so the last card clears it.
            contentContainerStyle={{ paddingLeft: 16, paddingTop: 16, paddingRight: 16, paddingBottom: navClearance }}
            data={[...orders, null]} // +1 for banner
            keyExtractor={(o, i) => (o == null ? '__banner' : `${o.id}_${i}`)}
            ItemSeparatorComponent={() => <View style={{ height: 16 }} />}
            renderItem={({ item }) => (item == null ? <_DeliveryBanner /> : <_OrderCard order={item} />)}
          />
        }
      />
    );
  };

  const buildTabViews = (orders: OrderModel[]) => {
    const isOffline = restaurant?.isAcceptingOrders === false;

    const newOrders = orders
      .filter((o) => ['new', 'preparing', 'ready', 'out_for_delivery'].includes(o.restaurantBucket))
      .sort(_byNewest);
    const all = [...orders].sort(_byNewest);
    const preparing = orders.filter((o) => o.restaurantBucket === 'preparing');
    const ready = orders.filter((o) => o.restaurantBucket === 'ready');
    const outForDelivery = orders.filter((o) => o.restaurantBucket === 'out_for_delivery');
    const completed = orders.filter((o) => o.restaurantBucket === 'completed');
    const cancelled = orders.filter((o) => o.restaurantBucket === 'cancelled');

    const pages: (() => React.ReactNode)[] = [
      () =>
        buildLiveOrderList(
          newOrders,
          isOffline ? 'Make Online for New order' : 'You are Online waiting for Order',
          isOffline ? _images.closeStore : _images.online,
        ),
      () => buildOrderList(all, 'No orders yet'),
      () => buildOrderList(preparing, 'No orders being prepared'),
      () => buildOrderList(ready, 'No orders ready for pickup'),
      () => buildOrderList(outForDelivery, 'No orders out for delivery'),
      () => buildOrderList(completed, 'No completed orders yet'),
      () => buildOrderList(cancelled, 'No cancelled orders'),
    ];

    return (
      <FlatList
        ref={pagerRef}
        style={{ flex: 1 }}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        data={pages.map((_, i) => i)}
        keyExtractor={(i) => String(i)}
        initialScrollIndex={tabIndex}
        getItemLayout={(_, i) => ({ length: screenWidth, offset: screenWidth * i, index: i })}
        onMomentumScrollEnd={(e) => {
          const i = Math.round(e.nativeEvent.contentOffset.x / screenWidth);
          if (i !== tabIndex) selectTab(i);
        }}
        renderItem={({ item: i }) => <View style={{ width: screenWidth, flex: 1 }}>{pages[i]()}</View>}
      />
    );
  };

  // ---- AppBar ----
  const appBar = (
    <View style={{ paddingTop: insets.top, backgroundColor: theme.appBar.backgroundColor }}>
      <View style={{ height: 70, flexDirection: 'row', alignItems: 'center', paddingLeft: 16 }}>
        <Pressable style={{ flex: 1, paddingVertical: 8 }} onPress={() => void router.push('/restaurant-status')}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View
              style={{
                width: 45,
                height: 45,
                backgroundColor: AppColors.primary,
                borderRadius: 12,
                overflow: 'hidden',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <_StoreImage url={restaurant?.profileImage ?? ''} />
            </View>
            <View style={{ width: 12 }} />
            <View style={{ flex: 1, justifyContent: 'center' }}>
              <Text
                style={{ fontWeight: 'bold', fontSize: 16, color: isDarkMode ? Colors.white : Colors.black87 }}
                numberOfLines={1}
              >
                {`Hello, ${restaurant?.restaurantName ?? '—'} 👋`}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Icon name="location_on_outlined" size={14} color={Colors.grey} />
                <View style={{ width: 4 }} />
                <Text style={{ flex: 1, fontSize: 12, color: Colors.grey }} numberOfLines={1}>
                  {restaurant != null && restaurant.fullAddress.length > 0 ? restaurant.fullAddress : 'Address not set'}
                </Text>
              </View>
            </View>
          </View>
        </Pressable>
        <_AvailabilityToggle />
        <View style={{ width: 8 }} />
        <View style={{ alignItems: 'center', justifyContent: 'center' }}>
          <Pressable
            style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
            onPress={() => void router.push('/notifications')}
          >
            <Icon name="notifications_none" color={isDarkMode ? Colors.white : Colors.black87} />
          </Pressable>
          {unreadCount > 0 ? (
            <View
              pointerEvents="none"
              style={{
                // Sits on the bell's top-right corner (bell spans 12–36 in this 48 box) so the icon stays visible.
                position: 'absolute',
                right: 4,
                top: 4,
                height: 18,
                minWidth: 18,
                paddingHorizontal: 4,
                backgroundColor: AppColors.primary,
                borderRadius: 9,
                borderWidth: 1.5,
                borderColor: Colors.white,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ color: Colors.white, fontSize: 9, fontWeight: 'bold', lineHeight: 11 }}>
                {unreadCount > 9 ? '9+' : `${unreadCount}`}
              </Text>
            </View>
          ) : null}
        </View>
        <View style={{ width: 8 }} />
      </View>
    </View>
  );

  // ---- TabBar ----
  const tabBar = (
    <View style={{ paddingHorizontal: 16, paddingVertical: 8, backgroundColor: theme.appBar.backgroundColor }}>
      <ScrollView ref={tabBarRef} horizontal showsHorizontalScrollIndicator={false}>
        {_tabs.map((tab, i) => {
          const selected = i === tabIndex;
          const color = selected ? AppColors.primary : Colors.grey600;
          return (
            <Pressable
              key={tab.label}
              onLayout={(e) => {
                tabX.current[i] = e.nativeEvent.layout.x;
              }}
              onPress={() => selectTab(i)}
              style={{
                height: 40,
                paddingHorizontal: 12,
                flexDirection: 'row',
                alignItems: 'center',
                borderRadius: 30,
                borderWidth: 1,
                borderColor: selected ? AppColors.primary : Colors.transparent,
                backgroundColor: selected ? (isDarkMode ? AppColors.surfaceDark : Colors.white) : Colors.transparent,
              }}
            >
              <Icon name={tab.icon} size={18} color={color} />
              <View style={{ width: 6 }} />
              <Text style={{ color, fontWeight: selected ? '700' : '600', fontSize: 13 }}>{tab.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: theme.scaffoldBackgroundColor }}>
      {appBar}
      {tabBar}
      <_FssaiExpiredBanner expiry={restaurant?.fssaiExpiry ?? ''} />
      <View style={{ flex: 1 }}>
        {ordersAsync.when({
          loading: () => (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
              <ActivityIndicator color={AppColors.primary} />
            </View>
          ),
          error: (error) => (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ padding: 24, textAlign: 'center' }}>
                {error instanceof ApiException ? error.message : 'Failed to load orders.'}
              </Text>
            </View>
          ),
          data: (orders) => buildTabViews(orders),
        })}
      </View>
    </View>
  );
}

/** Shown while the profile's FSSAI expiry date is in the past; taps through to the outlet's documents. */
function _FssaiExpiredBanner({ expiry }: { expiry: string }) {
  const at = expiry === '' ? NaN : new Date(expiry).getTime();
  // Valid through the whole expiry day.
  if (!Number.isFinite(at) || at + 24 * 60 * 60 * 1000 > Date.now()) return null;
  return (
    <Pressable
      onPress={() => void router.push('/outlet-info')}
      style={{
        marginHorizontal: 16,
        marginBottom: 8,
        padding: 12,
        borderRadius: 12,
        backgroundColor: withAlpha(AppColors.error, 0.08),
        borderWidth: 1,
        borderColor: withAlpha(AppColors.error, 0.3),
        flexDirection: 'row',
        alignItems: 'center',
      }}
    >
      <Icon name="warning_amber_rounded" color={AppColors.error} size={22} />
      <View style={{ width: 10 }} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontWeight: '700', fontSize: 13, color: AppColors.error }}>FSSAI licence expired</Text>
        <Text style={{ fontSize: 12, color: Colors.grey700, paddingTop: 2 }}>
          {`Expired on ${new Date(at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}. Renew to keep receiving orders.`}
        </Text>
      </View>
      <Icon name="chevron_right" color={AppColors.error} size={20} />
    </Pressable>
  );
}

/** CachedNetworkImage with the storefront icon as placeholder / error widget. */
function _StoreImage({ url }: { url: string }) {
  const [failed, setFailed] = useState(false);
  if (url.length === 0 || failed) return <Icon name="storefront" color={Colors.white70} />;
  return (
    <Image
      source={{ uri: url }}
      style={{ width: 45, height: 45 }}
      contentFit="cover"
      cachePolicy="memory-disk"
      onError={() => setFailed(true)}
    />
  );
}

/**
 * Online/offline pill shown in the orders app bar — mirrors the switch on
 * the restaurant status screen but lives here too since this is the screen
 * restaurant owners keep open, and going offline mid-rush needs to be one
 * tap away rather than buried in settings.
 */
function _AvailabilityToggle() {
  const ref = useProviderRef();
  const [isSaving, setIsSaving] = useState(false);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const restaurant = useWatch(restaurantProfileControllerProvider).value;
  const isOnline = restaurant?.isAcceptingOrders ?? false;

  const toggle = async (value: boolean) => {
    if (!value && !(await confirmGoOffline())) return;
    if (!mountedRef.current) return;
    setIsSaving(true);
    try {
      await ref.read(restaurantProfileControllerProvider.notifier).updateAvailability(value);
    } catch (e) {
      if (mountedRef.current) {
        const message = e instanceof ApiException ? e.message : 'Failed to update status. Please try again.';
        showSnackBar({ message, backgroundColor: AppColors.error });
      }
    } finally {
      if (mountedRef.current) setIsSaving(false);
    }
  };

  return (
    <View
      style={{
        paddingLeft: 12,
        paddingRight: 4,
        backgroundColor: isOnline ? withAlpha(AppColors.success, 0.15) : withAlpha(Colors.grey, 0.15),
        borderRadius: 20,
        borderWidth: 1,
        borderColor: isOnline ? AppColors.success : Colors.grey400,
        flexDirection: 'row',
        alignItems: 'center',
      }}
    >
      <Text style={{ color: isOnline ? AppColors.success : Colors.grey600, fontWeight: 'bold', fontSize: 12 }}>
        {isOnline ? 'Online' : 'Offline'}
      </Text>
      {isSaving ? (
        <View style={{ padding: 10 }}>
          <View style={{ width: 16, height: 16, alignItems: 'center', justifyContent: 'center' }}>
            <ActivityIndicator size="small" color={AppColors.primary} />
          </View>
        </View>
      ) : (
        <Switch
          style={{ transform: [{ scale: 0.7 }] }}
          value={isOnline}
          thumbColor={Colors.white}
          trackColor={{ true: AppColors.success, false: Colors.grey400 }}
          ios_backgroundColor={Colors.grey400}
          onValueChange={(v) => void toggle(v)}
        />
      )}
    </View>
  );
}

function _confirmReject(): Promise<boolean | undefined> {
  return showDialog<boolean>({
    builder: (close) => (
      <View>
        <Text style={{ fontSize: 24 }}>Reject this order?</Text>
        <View style={{ height: 16 }} />
        <Text>The customer will be notified and refunded per policy.</Text>
        <View style={{ height: 24 }} />
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
          <Pressable style={{ paddingHorizontal: 12, paddingVertical: 10 }} onPress={() => close(false)}>
            <Text style={{ color: AppColors.primary, fontWeight: '500' }}>Cancel</Text>
          </Pressable>
          <Pressable style={{ paddingHorizontal: 12, paddingVertical: 10 }} onPress={() => close(true)}>
            <Text style={{ color: Colors.red, fontWeight: '500' }}>Reject</Text>
          </Pressable>
        </View>
      </View>
    ),
  });
}

function _OrderCard({ order }: { order: OrderModel }) {
  const ref = useProviderRef();
  const theme = useAppTheme();
  const isDarkMode = theme.isDark;
  const isCancelled = order.orderStatus === 'cancelled' || order.orderStatus === 'cancelled_by_restaurant';

  const updateStatus = async (newStatus: string) => {
    try {
      await ref.read(liveOrdersControllerProvider.notifier).updateStatus(order.id, newStatus);
    } catch (e) {
      const message = e instanceof ApiException ? e.message : 'Failed to update order. Please try again.';
      showSnackBar({ message, backgroundColor: AppColors.error });
    }
  };

  const fullButton = { width: '100%' as const, borderRadius: 30, backgroundColor: AppColors.primary, alignItems: 'center' as const, justifyContent: 'center' as const, flexDirection: 'row' as const };

  const buildActions = (): React.ReactNode => {
    switch (order.orderStatus) {
      case 'created':
        return (
          <View style={{ flexDirection: 'row' }}>
            <Pressable
              style={{
                flex: 1,
                paddingVertical: 14,
                borderRadius: 30,
                borderWidth: 1,
                borderColor: Colors.red,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
              }}
              onPress={async () => {
                const confirmed = await _confirmReject();
                if (confirmed === true) await updateStatus('cancelled_by_restaurant');
              }}
            >
              <Icon name="close" size={20} color={Colors.red} />
              <View style={{ width: 8 }} />
              <Text style={{ fontSize: 16, fontWeight: 'bold', color: Colors.red }}>Reject</Text>
            </Pressable>
            <View style={{ width: 12 }} />
            <Pressable
              style={{
                flex: 1,
                paddingVertical: 14,
                borderRadius: 30,
                backgroundColor: AppColors.primary,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
              }}
              onPress={() => void updateStatus('confirmed')}
            >
              <Icon name="check_circle" size={20} color={Colors.white} />
              <View style={{ width: 8 }} />
              <Text style={{ fontSize: 16, fontWeight: 'bold', color: Colors.white }}>Accept</Text>
            </Pressable>
          </View>
        );
      case 'confirmed':
        return (
          <Pressable style={[fullButton, { paddingVertical: 14 }]} onPress={() => void updateStatus('preparing')}>
            <Icon name="soup_kitchen" size={20} color={Colors.white} />
            <View style={{ width: 8 }} />
            <Text style={{ fontSize: 16, fontWeight: 'bold', color: Colors.white }}>Start Preparing</Text>
          </Pressable>
        );
      case 'preparing':
        return (
          <Pressable
            style={[
              fullButton,
              {
                paddingVertical: 16,
                elevation: 1,
                shadowColor: Colors.black,
                shadowOpacity: 0.15,
                shadowRadius: 1.5,
                shadowOffset: { width: 0, height: 1 },
              },
            ]}
            onPress={() => void updateStatus('ready_for_pickup')}
          >
            <Text style={{ fontSize: 16, fontWeight: 'bold', color: Colors.white }}>Mark Ready for Pickup</Text>
          </Pressable>
        );
      case 'ready_for_pickup':
        return (
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Icon
              name={order.dispatchStatus === 'unassigned' ? 'hourglass_top' : 'delivery_dining'}
              size={20}
              color={Colors.grey}
            />
            <View style={{ width: 8 }} />
            <Text style={{ flex: 1, fontSize: 14, color: Colors.grey }}>
              {order.riderAccepted
                ? order.riderName.length > 0
                  ? `Delivery partner: ${order.riderName}`
                  : 'Delivery partner assigned'
                : 'Assigning delivery partner…'}
            </Text>
            {order.dispatchStatus === 'unassigned' ? (
              <Pressable
                style={{ paddingHorizontal: 12, paddingVertical: 10 }}
                onPress={async () => {
                  try {
                    await ref.read(liveOrdersControllerProvider.notifier).resendNotification(order.id);
                    showSnackBar({ message: 'Notified delivery partners again.' });
                  } catch (e) {
                    const message = e instanceof ApiException ? e.message : 'Failed to resend notification.';
                    showSnackBar({ message, backgroundColor: AppColors.error });
                  }
                }}
              >
                <Text style={{ fontWeight: 'bold', color: AppColors.primary }}>Resend</Text>
              </Pressable>
            ) : null}
          </View>
        );
      case 'reached_pickup':
      case 'picked_up':
      case 'reached_drop':
        return <Text style={{ fontSize: 14, color: Colors.grey }}>{`On the way — ${order.dispatchStatus}`}</Text>;
      case 'delivered':
        return (
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Icon name="check_circle" size={20} color={Colors.green} />
            <View style={{ width: 8 }} />
            <Text style={{ color: Colors.green, fontWeight: 'bold', fontSize: 14 }}>Delivered</Text>
          </View>
        );
      case 'cancelled':
      case 'cancelled_by_restaurant':
        return (
          <View
            style={{
              width: '100%',
              paddingVertical: 12,
              paddingHorizontal: 16,
              backgroundColor: '#FFF0F0',
              borderRadius: 12,
              flexDirection: 'row',
              alignItems: 'center',
            }}
          >
            <Icon name="cancel_outlined" color={Colors.red} size={20} />
            <View style={{ width: 8 }} />
            <Text style={{ color: Colors.red, fontWeight: 'bold', fontSize: 15 }}>Cancelled</Text>
          </View>
        );
      default:
        return (
          <Text style={{ color: AppColors.error, fontSize: 14 }}>
            {order.cancellationReason.length > 0 ? `Cancelled: ${order.cancellationReason}` : 'Cancelled'}
          </Text>
        );
    }
  };

  const surface = isCancelled ? Colors.grey100 : AppColors.primarySurface;
  const accent = isCancelled ? Colors.grey : AppColors.primary;

  return (
    <View
      style={{
        borderRadius: 24,
        shadowColor: isDarkMode ? Colors.black : Colors.grey,
        shadowOpacity: isDarkMode ? 0.2 : 0.05,
        shadowRadius: 5,
        shadowOffset: { width: 0, height: 4 },
        elevation: 5,
        backgroundColor: isDarkMode ? AppColors.surfaceDark : Colors.white,
      }}
    >
      <View style={{ borderRadius: 24, overflow: 'hidden', backgroundColor: isDarkMode ? AppColors.surfaceDark : Colors.white }}>
        <Pressable
          onPress={() => void router.push(`/order-details/${order.id}`)}
          android_ripple={{ color: withAlpha(AppColors.primary, 0.08) }}
          style={{ padding: 20 }}
        >
          {/* Row 1: ID, Badge, Date */}
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ padding: 10, backgroundColor: surface, borderRadius: 12 }}>
              <Icon name="receipt_long" color={accent} size={20} />
            </View>
            <View style={{ width: 12 }} />
            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>
              <Text
                style={{ flexShrink: 1, fontWeight: '900', fontSize: 16, color: isDarkMode ? Colors.white : Colors.black87 }}
                numberOfLines={1}
              >
                {order.displayId}
              </Text>
              {order.restaurantBucket === 'new' ? (
                <>
                  <View style={{ width: 8 }} />
                  <View
                    style={{
                      paddingHorizontal: 8,
                      paddingVertical: 4,
                      backgroundColor: AppColors.primarySurface,
                      borderRadius: 6,
                    }}
                  >
                    <Text style={{ color: AppColors.primary, fontSize: 10, fontWeight: 'bold' }}>NEW</Text>
                  </View>
                </>
              ) : null}
            </View>
            <View style={{ width: 8 }} />
            <Text style={{ color: Colors.grey, fontSize: 12, fontWeight: '500' }}>{_formatDate(order.createdAt)}</Text>
          </View>
          {order.etaLabel != null && order.orderStatus !== 'created' ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8 }}>
              <Icon name="access_time" size={14} color={AppColors.primary} />
              <View style={{ width: 4 }} />
              <Text style={{ color: AppColors.primary, fontSize: 12, fontWeight: '600' }}>{order.etaLabel}</Text>
            </View>
          ) : null}
          <View style={{ height: 16 }} />

          {/* Row 2: Customer info */}
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View
              style={{
                width: 44,
                height: 44,
                borderRadius: 22,
                backgroundColor: surface,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon name="person" color={accent} size={24} />
            </View>
            <View style={{ width: 12 }} />
            <View style={{ flex: 1, alignItems: 'flex-start' }}>
              <Text style={{ fontSize: 15, color: isDarkMode ? Colors.white : Colors.black87, fontWeight: 'bold' }}>
                {order.customerName}
              </Text>
            </View>
          </View>

          <View style={{ height: 16 }} />
          <_DashedDivider />
          <View style={{ height: 16 }} />

          {/* Row 3: Order Amount & Illustration */}
          <View
            style={{
              paddingHorizontal: 16,
              paddingVertical: 12,
              backgroundColor: isCancelled ? '#FFF0F0' : '#F0F8F1',
              borderRadius: 12,
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <View style={{ alignItems: 'flex-start' }}>
              <Text style={{ fontSize: 12, color: Colors.grey, fontWeight: '500' }}>Your earning</Text>
              <View style={{ height: 4 }} />
              <Text style={{ fontWeight: '900', fontSize: 24, color: Colors.black87 }}>
                {`₹${rupees(order.finance.netPayout)}`}
              </Text>
            </View>
            <Image
              source={isCancelled ? _images.cancelled : _images.newOrder}
              style={{ height: 60, width: 60 }}
              contentFit="contain"
            />
          </View>

          <OrderRatingStrip order={order} />
          <View style={{ height: 16 }} />
          {/* Actions */}
          {buildActions()}
        </Pressable>
      </View>
    </View>
  );
}

// Unused in the Dart source too (kept for parity).
function _CountdownText({ deadline, onExpired }: { deadline: Date; onExpired: () => void }) {
  const [remaining, setRemaining] = useState(() => deadline.getTime() - Date.now());
  const hasExpired = useRef(false);
  const onExpiredRef = useRef(onExpired);
  onExpiredRef.current = onExpired;

  useEffect(() => {
    const timer = setInterval(() => {
      const next = deadline.getTime() - Date.now();
      if (next < 0) {
        clearInterval(timer);
        if (!hasExpired.current) {
          hasExpired.current = true;
          onExpiredRef.current();
        }
      }
      setRemaining(next);
    }, 1000);
    return () => clearInterval(timer);
  }, [deadline]);

  if (remaining < 0) {
    return <Text style={{ color: AppColors.error, fontWeight: 'bold', fontSize: 18 }}>Expired</Text>;
  }
  const minutes = String(Math.floor(remaining / 60000) % 60).padStart(2, '0');
  const seconds = String(Math.floor(remaining / 1000) % 60).padStart(2, '0');
  return (
    <Text
      style={{
        color: remaining < 60000 ? AppColors.error : AppColors.primary,
        fontWeight: '900',
        fontSize: 18,
      }}
    >
      {`${minutes}:${seconds}`}
    </Text>
  );
}

function _DashedDivider() {
  const theme = useAppTheme();
  const [boxWidth, setBoxWidth] = useState(0);
  const dashWidth = 6.0;
  const dashHeight = 1.0;
  const dashCount = Math.floor(boxWidth / (2 * dashWidth));
  return (
    <View
      onLayout={(e) => setBoxWidth(e.nativeEvent.layout.width)}
      style={{ flexDirection: 'row', justifyContent: 'space-between', height: dashHeight }}
    >
      {Array.from({ length: dashCount }, (_, i) => (
        <View
          key={i}
          style={{ width: dashWidth, height: dashHeight, backgroundColor: theme.isDark ? Colors.grey800 : '#E0E0E0' }}
        />
      ))}
    </View>
  );
}

function _DeliveryBanner() {
  const theme = useAppTheme();
  return (
    <View
      style={{
        marginTop: 8,
        marginBottom: 32,
        padding: 16,
        backgroundColor: withAlpha(AppColors.primary, 0.05),
        borderRadius: 16,
        borderWidth: 1,
        borderColor: withAlpha(AppColors.primary, 0.1),
        flexDirection: 'row',
        alignItems: 'center',
      }}
    >
      <View style={{ padding: 8, backgroundColor: withAlpha(AppColors.primary, 0.1), borderRadius: 999 }}>
        <Icon name="delivery_dining" color={AppColors.primary} size={32} />
      </View>
      <View style={{ width: 16 }} />
      <View style={{ flex: 1, alignItems: 'flex-start' }}>
        <Text style={{ color: AppColors.primary, fontWeight: 'bold', fontSize: 16 }}>Delivering happiness</Text>
        <View style={{ height: 4 }} />
        <Text style={{ color: theme.isDark ? Colors.white54 : Colors.black54, fontSize: 12 }}>
          Fast  •  Reliable  •  Always
        </Text>
      </View>
    </View>
  );
}

function _LiveOrderHeader() {
  return (
    <View style={{ paddingBottom: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
      <View style={{ flex: 1, alignItems: 'flex-start' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Icon name="sensors" color={AppColors.primary} size={20} />
          <View style={{ width: 8 }} />
          <Text style={{ fontSize: 18, fontWeight: '900', color: Colors.black87 }}>Live Order Status</Text>
        </View>
        <View style={{ height: 4 }} />
        <Text style={{ fontSize: 13, color: Colors.grey600 }}>Track all accepted orders in real-time</Text>
      </View>
      <View
        style={{
          paddingHorizontal: 12,
          paddingVertical: 8,
          backgroundColor: Colors.white,
          borderRadius: 20,
          borderWidth: 1,
          borderColor: Colors.grey300,
          flexDirection: 'row',
          alignItems: 'center',
        }}
      >
        <Icon name="refresh" size={16} color={Colors.grey600} />
        <View style={{ width: 8 }} />
        <View style={{ alignItems: 'flex-start' }}>
          <Text style={{ fontSize: 10, color: Colors.grey500 }}>Last updated</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text style={{ fontSize: 11, fontWeight: 'bold', color: Colors.black87 }}>Live</Text>
            <View style={{ width: 4 }} />
            <_BlinkingDot />
          </View>
        </View>
      </View>
    </View>
  );
}

function _BlinkingDot() {
  const opacity = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    // AnimationController(800ms)..repeat(reverse: true), linear.
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 800, easing: Easing.linear, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0, duration: 800, easing: Easing.linear, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);
  return (
    <Animated.View style={{ opacity }}>
      <Icon name="circle" size={6} color={Colors.green600} />
    </Animated.View>
  );
}
