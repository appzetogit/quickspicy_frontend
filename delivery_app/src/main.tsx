/**
 * Port of main.dart: fonts, then the app root (QuickCommerceDeliveryApp) —
 * the router, push-tap handling, the cash-limit sheet, and the overlays that
 * sit above every route (active trip, incoming order, customer rating, no
 * network).
 */
import React, { useEffect, useRef } from 'react';
import { AppState, StyleSheet, View, type AppStateStatus } from 'react-native';
import { NavigationContainer, DefaultTheme, DarkTheme } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreenNative from 'expo-splash-screen';
import {
  useFonts,
  Poppins_100Thin,
  Poppins_200ExtraLight,
  Poppins_300Light,
  Poppins_400Regular,
  Poppins_500Medium,
  Poppins_600SemiBold,
  Poppins_700Bold,
  Poppins_800ExtraBold,
  Poppins_900Black,
} from '@expo-google-fonts/poppins';

import { useListen, useProviderRef, useWatch } from './core/state/riverpod';
import { OverlayHost } from './ui/overlay';
import { CashfreeCheckoutHost } from './core/payment/cashfree_checkout';
import { navigationRef, _onNavigationStateChange } from './ui/router';
import { useIsDarkMode } from './presentation/branding/app_theme';
import { AppNavigator, goRouterProvider } from './core/router/app_router';
import { CashLimitError } from './core/error/result';
import { showCashLimitSheet } from './features/pocket/presentation/widgets/cash_limit_sheet';
import { availabilityControllerProvider, cashLimitBlockProvider } from './features/profile/application/availability_controller';
import { authControllerProvider } from './features/auth/application/auth_controller';
import { AuthAuthenticated, type AuthState } from './features/auth/application/auth_state';
import { ChatScreen } from './features/chat/presentation/screens/chat_screen';
import messaging from '@react-native-firebase/messaging';
import { fcmServiceProvider, firebaseMessagingBackgroundHandler } from './core/services/fcm_service';
import { ensureFirebaseInitialized } from './core/services/firebase_init';
import { NewOrderOverlayBridge } from './core/services/new_order_overlay_bridge';
import { ReferralTrackingService } from './core/services/referral_tracking_service';
import { AppTheme } from './core/theme/app_theme';
import { themeModeProvider } from './core/theme/theme_mode_provider';
import { activeTripVisibilityControllerProvider } from './features/orders/application/active_trip_visibility_controller';
import { incomingOrderControllerProvider } from './features/orders/application/incoming_order_controller';
import { ordersControllerProvider } from './features/orders/application/orders_controller';
import { OrdersLoaded } from './features/orders/application/orders_state';
import { pendingCustomerRatingControllerProvider } from './features/orders/application/pending_customer_rating_controller';
import { ActiveTripScreen, activeTripNavKey } from './features/orders/presentation/screens/active_trip_screen';
import { MinimizedTripBar } from './features/orders/presentation/widgets/minimized_trip_bar';
import { IncomingOrderScreen } from './features/orders/presentation/screens/incoming_order_screen';
import { NoNetworkOverlay } from './core/presentation/widgets/no_network_overlay';
import { networkControllerProvider } from './core/services/network_controller';
import { RateCustomerScreen } from './features/orders/presentation/screens/rate_customer_screen';

type PushData = Record<string, any>;

export function main() {
  void SplashScreenNative.preventAutoHideAsync().catch(() => {});
  void ensureFirebaseInitialized();
  try {
    // Must be registered outside the React tree so it runs while the app is killed.
    messaging().setBackgroundMessageHandler(firebaseMessagingBackgroundHandler);
  } catch (e) {
    console.log(`[FCM] Background handler registration failed: ${e}`);
  }

  return function Root() {
    const [loaded, fontError] = useFonts({
      Poppins_100Thin,
      Poppins_200ExtraLight,
      Poppins_300Light,
      Poppins_400Regular,
      Poppins_500Medium,
      Poppins_600SemiBold,
      Poppins_700Bold,
      Poppins_800ExtraBold,
      Poppins_900Black,
    });
    if (fontError) console.error(`Font load failed: ${fontError}`);
    useEffect(() => {
      if (loaded) void SplashScreenNative.hideAsync().catch(() => {});
    }, [loaded]);
    if (!loaded) return null;
    return <QuickCommerceDeliveryApp />;
  };
}

/** Dart `double.tryParse('${v ?? ''}') ?? 0`. */
function _n(v: unknown): number {
  const t = `${v ?? ''}`.trim();
  if (t.length === 0) return 0;
  const n = Number(t);
  return Number.isNaN(n) ? 0 : n;
}

export function QuickCommerceDeliveryApp() {
  const ref = useProviderRef();
  const mountedRef = useRef(true);

  /** The "deposit cash first" sheet, whenever the cash limit blocks the rider:
   * refused going online, taken offline mid-shift, or the push saying so. */
  const _showCashLimit = (block: CashLimitError) => {
    if (!navigationRef.isReady()) return;
    void showCashLimitSheet(block, {
      onPayOnline: () => void ref.read(goRouterProvider).push('/wallet'),
    }).finally(() => ref.read(cashLimitBlockProvider.notifier).clear());
  };

  const _onPushForCash = (data: PushData) => {
    if (data['type']?.toString() !== 'cash_limit_reached') return;
    ref.read(cashLimitBlockProvider.notifier).show(
      new CashLimitError(`${data['body'] ?? 'Deposit your cash in hand to get orders.'}`, {
        cashInHand: _n(data['cashInHand']),
        limit: _n(data['limit']),
        minimumDeposit: _n(data['minimumDeposit']),
      }),
    );
  };

  /** A tapped chat notification opens that chat. During a trip it opens over
   * the trip screen, the way the trip's own chat button does; otherwise
   * (support replies) over whatever screen is up. */
  const _openChatFromTap = (data: PushData) => {
    // The backend's chat push is `{type: 'chat', event: 'chat_message'}`;
    // matching on type 'chat_message' alone meant a tap opened nothing.
    const type = data['type']?.toString();
    if (type !== 'chat' && type !== 'chat_message' && data['event']?.toString() !== 'chat_message') return;
    const orderId = (data['orderId'] ?? '').toString();
    // `peerRole` arrives as the reader-facing name ('customer', 'restaurant',
    // 'support'); older payloads carried the role itself.
    const roleNames: Record<string, string> = { customer: 'USER', restaurant: 'RESTAURANT', support: 'ADMIN', rider: 'DELIVERY_PARTNER' };
    // `peerRoleCode` (e.g. RESTAURANT) is the backend's exact role; preferred.
    const rawRole = (data['peerRoleCode'] ?? data['senderRole'] ?? data['peerRole'] ?? '').toString();
    const peerIdRaw = (data['peerId'] ?? '').toString();
    const role = roleNames[rawRole.toLowerCase()] ?? rawRole.toUpperCase();
    const peerRole = role.length > 0 ? role : orderId.length === 0 ? 'ADMIN' : 'USER';
    const name = (data['senderName'] ?? '').toString();

    requestAnimationFrame(() => {
      if (!mountedRef.current) return;
      const orders = ref.read(ordersControllerProvider);
      const trip = orders instanceof OrdersLoaded ? orders.currentOrder : null;
      const onTrip = trip != null && orderId.length > 0 && trip.id === orderId;
      const props = {
        peerRole,
        peerId: peerIdRaw.length > 0 ? peerIdRaw : null,
        orderId: orderId.length === 0 ? null : orderId,
        title:
          name.length > 0
            ? name
            : peerRole === 'ADMIN'
              ? 'Support'
              : peerRole === 'RESTAURANT'
                ? onTrip && trip.store.name.length > 0
                  ? trip.store.name
                  : 'Restaurant'
                : onTrip && trip.customerName.length > 0
                  ? trip.customerName
                  : 'Customer',
        subtitle: onTrip ? `Order #${trip.orderCode}` : null,
      };
      if (onTrip) {
        ref.read(activeTripVisibilityControllerProvider.notifier).show();
        // The trip screen may only now be building its navigator.
        requestAnimationFrame(() => {
          void activeTripNavKey.currentState?.push(<ChatScreen {...props} />);
        });
        return;
      }
      // RN: an ad-hoc page (Navigator.push(MaterialPageRoute(ChatScreen))) —
      // the '/chat' route takes the ChatScreen props as `extra`.
      void ref.read(goRouterProvider).push('/chat', props);
    });
  };

  /** Picks up whatever the native overlay left for us: the order the partner
   * tapped, and any they rejected while the app was not running. */
  const _consumeOverlayHandoff = async () => {
    const controller = ref.read(incomingOrderControllerProvider.notifier);
    const handoff = await NewOrderOverlayBridge.consumeLaunchOrder();
    void controller.flushOverlayRejections({ except: handoff?.orderId });
    if (handoff == null || !mountedRef.current) return;
    await controller.showById(handoff.orderId, { autoAccept: handoff.autoAccept });
  };

  useEffect(() => {
    mountedRef.current = true;
    const fcm = ref.read(fcmServiceProvider);
    // Before initialize(): a tap that launched the app is emitted from there,
    // and a broadcast stream drops what arrives before anyone listens.
    const chatTapSub = fcm.onNotificationTap.listen((data: PushData) => {
      _openChatFromTap(data);
      _onPushForCash(data);
    });
    const cashPushSub = fcm.onNotificationReceived.listen((data: PushData) => _onPushForCash(data));
    queueMicrotask(() => {
      void fcm.initialize();
      void ReferralTrackingService.initialize();
      void _consumeOverlayHandoff();
    });

    let lastState: AppStateStatus = AppState.currentState;
    const lifecycle = AppState.addEventListener('change', (next) => {
      const resumed = next === 'active' && lastState !== 'active';
      lastState = next;
      if (!resumed) return;
      // Tapping the overlay resumes an already-running app rather than
      // starting it, so the handoff has to be picked up here as well as at
      // launch.
      void _consumeOverlayHandoff();
      // Re-checks the full-screen-intent permission on every resume, not just
      // cold start — catches a rider who dismissed the Settings prompt the
      // first time or toggled it manually while the app was backgrounded.
      void ref.read(fcmServiceProvider).ensureAndroidAlertPermissions();

      // Re-register the push token on every resume: a save that failed — or a
      // token FCM rotated while the app was closed — otherwise leaves the
      // rider silently unreachable until the next relaunch. Idempotent
      // server-side ($addToSet), so repeating it is free.
      void ref.read(fcmServiceProvider).registerToken();

      // Trips can move on while the app is in the background (delivered,
      // cancelled, another order accepted from the overlay). Only once orders
      // have loaded, i.e. for a signed-in rider.
      if (ref.read(ordersControllerProvider) instanceof OrdersLoaded) {
        void ref.read(ordersControllerProvider.notifier).refreshCurrent();
        // An offer whose socket event / push was lost while backgrounded is
        // still listed; the incoming controller raises it from this refresh.
        void ref.read(ordersControllerProvider.notifier).refreshAvailable();
      }
    });

    return () => {
      mountedRef.current = false;
      chatTapSub.cancel();
      cashPushSub.cancel();
      lifecycle.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // One rider's work must not outlive their session: signing out used to leave
  // the GPS, the pings and the open trip running, and the next rider to sign in
  // on this phone went online by themselves.
  useListen(authControllerProvider, (prev: AuthState | undefined, next: AuthState) => {
    const before = prev instanceof AuthAuthenticated ? prev.user.id : null;
    const now = next instanceof AuthAuthenticated ? next.user.id : null;
    if (before === now) return;
    // refresh, not invalidate: that waits until a screen is watching, and the
    // GPS would run on until then. Availability last, it starts the others.
    ref.refresh(ordersControllerProvider);
    ref.refresh(incomingOrderControllerProvider);
    ref.refresh(pendingCustomerRatingControllerProvider);
    ref.refresh(availabilityControllerProvider);
  });

  useWatch(goRouterProvider);
  useListen(cashLimitBlockProvider, (prev: CashLimitError | null | undefined, next: CashLimitError | null) => {
    if (next != null && prev == null) _showCashLimit(next);
  });

  // themeMode → light / dark / system (resolved by the shared theme hook).
  useWatch(themeModeProvider);
  const isDarkMode = useIsDarkMode();
  const theme = isDarkMode ? AppTheme.darkTheme : AppTheme.lightTheme;
  const base = isDarkMode ? DarkTheme : DefaultTheme;
  const navTheme = {
    ...base,
    colors: {
      ...base.colors,
      background: theme.scaffoldBackgroundColor,
      primary: theme.colorScheme.primary,
      card: theme.cardColor,
      text: theme.colorScheme.onSurface,
      border: theme.dividerColor,
    },
  };

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        {/* RN: AppConstants.title (the OS task title) is app.json "name"; the
            snackbar host for appMessengerKey is <OverlayHost />. */}
        <StatusBar style={isDarkMode ? 'light' : 'dark'} />
        <View style={{ flex: 1 }}>
          <NavigationContainer
            ref={navigationRef}
            theme={navTheme}
            onReady={_onNavigationStateChange}
            onStateChange={_onNavigationStateChange}
          >
            <AppNavigator />
          </NavigationContainer>
          <_TripLayer />
          <_IncomingOrderLayer />
          <_PendingRatingLayer />
          <_NetworkLayer />
        </View>
        <OverlayHost />
        <CashfreeCheckoutHost />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function _TripLayer() {
  const ordersState = useWatch(ordersControllerProvider);
  const showTrip = useWatch(activeTripVisibilityControllerProvider);
  const signedIn = useWatch(authControllerProvider) instanceof AuthAuthenticated;
  const hasActiveOrder = ordersState instanceof OrdersLoaded && ordersState.currentOrder != null;
  // Signed out, the trip must not sit on top of the login screen.
  if (!hasActiveOrder || !signedIn) return null;
  const loaded = ordersState as OrdersLoaded;
  if (!showTrip) {
    return (
      <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
        <MinimizedTripBar
          order={loaded.currentOrder!}
          otherTrips={loaded.activeOrders.length > 1 ? loaded.activeOrders.length - 1 : 0}
        />
      </View>
    );
  }
  return (
    <View style={StyleSheet.absoluteFill}>
      <ActiveTripScreen />
    </View>
  );
}

function _IncomingOrderLayer() {
  const incomingOrder = useWatch(incomingOrderControllerProvider);
  const signedIn = useWatch(authControllerProvider) instanceof AuthAuthenticated;
  if (incomingOrder == null || !signedIn) return null;
  return (
    <View style={StyleSheet.absoluteFill}>
      <IncomingOrderScreen
        // A new offer for the same order (a later round) is a fresh card with
        // a fresh countdown.
        key={`${incomingOrder.id}:${incomingOrder.offerId ?? ''}`}
        order={incomingOrder}
      />
    </View>
  );
}

function _PendingRatingLayer() {
  const pendingRating = useWatch(pendingCustomerRatingControllerProvider);
  const signedIn = useWatch(authControllerProvider) instanceof AuthAuthenticated;
  if (pendingRating == null || !signedIn) return null;
  return (
    <View style={StyleSheet.absoluteFill}>
      <RateCustomerScreen key={pendingRating.id} order={pendingRating} />
    </View>
  );
}

function _NetworkLayer() {
  const isOnline = useWatch(networkControllerProvider);
  if (isOnline) return null;
  return (
    <View style={StyleSheet.absoluteFill}>
      <NoNetworkOverlay />
    </View>
  );
}
