/**
 * Port of food_user_application.dart — the app root.
 */
import React, { useEffect } from 'react';
import { BackHandler, Linking, Pressable, View } from 'react-native';
import { NavigationContainer, DefaultTheme, DarkTheme } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { StatusBar } from 'expo-status-bar';
import { openPushLink as openLink } from './presentation/notifications/open_push_link';
import { AppColors } from './presentation/branding/app_colors';
import { useAppTheme } from './presentation/branding/app_theme';
import { themeColorProvider } from './presentation/branding/theme_color_provider';
import { seasonalThemeProvider } from './presentation/branding/seasonal_theme_provider';
import { AppNavigator } from './presentation/navigation/app_router';
import { RouteNames } from './presentation/navigation/route_names';
import { pushServiceProvider } from './di/push_providers';
import { askStartupLocation } from './presentation/home/widgets/location_access_prompt';
import { PushDeepLink } from './platform/notifications/push_service';
import { leaveCancelledOrder } from './presentation/orders/utils/cancelled_order_exit';
import { authViewModelProvider } from './presentation/auth/viewmodels/auth_viewmodel';
import { read, useListen, useWatch } from './core/state/riverpod';
import { OverlayHost, showDialog } from './ui/overlay';
import { CashfreeCheckoutHost } from './platform/payment/cashfree_checkout';
import { Text } from './ui/Text';
import { OrderRewardWatcher } from './presentation/offers/widgets/order_reward_popup';
import { navigationRef, router, _onNavigationStateChange } from './ui/router';

function showPermissionExplanationDialog() {
  void showDialog({
    builder: (close) => (
      <View>
        <Text style={{ fontSize: 22, marginBottom: 16 }}>Notifications Disabled</Text>
        <Text style={{ fontSize: 14, marginBottom: 24 }}>
          Notifications are required to receive real-time updates about your food orders (Order Accepted, Out for
          Delivery, Delivered, etc.). Please enable notifications in App Settings.
        </Text>
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center' }}>
          <Pressable onPress={() => close()} style={{ padding: 10 }}>
            <Text style={{ color: AppColors.primary, fontWeight: '500' }}>Later</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              close();
              void Linking.openSettings();
            }}
            style={{
              backgroundColor: AppColors.primary,
              paddingHorizontal: 20,
              paddingVertical: 10,
              borderRadius: 20,
              marginLeft: 8,
            }}
          >
            <Text style={{ color: '#FFFFFF', fontWeight: '500' }}>Open Settings</Text>
          </Pressable>
        </View>
      </View>
    ),
  });
}

/** Routes an order push; a link that cold-starts the app waits until Splash is gone. */
function handleDeepLink(link: PushDeepLink) {
  if (router.currentPath === RouteNames.splash) {
    const t = setInterval(() => {
      if (router.currentPath === RouteNames.splash) return;
      clearInterval(t);
      setTimeout(() => openLink(link), 16);
    }, 100);
    return;
  }
  openLink(link);
}

/**
 * Incoming links → in-app routes:
 *   https://<host>/food-detail?id=…   → /food-detail?id=…
 *   mintofood://food-detail?id=…      → /food-detail?id=…  (custom scheme: first segment sits in the host slot)
 */
function handleIncomingUrl(url: string | null) {
  if (!url) return;
  const m = /^([a-z][a-z0-9+.-]*):\/\/([^/?#]*)([^#]*)/i.exec(url);
  if (!m) return;
  const [, scheme, host, rest] = m;
  const s = scheme.toLowerCase();
  const path = s === 'https' || s === 'http' ? rest : s === 'mintofood' ? `/${host}${rest}` : '';
  if (!path || path === '/') return;
  const go = () => {
    if (router.currentPath === RouteNames.splash) {
      setTimeout(go, 200);
      return;
    }
    void router.push(path);
  };
  go();
}

export function FoodUserApplication() {
  useEffect(() => {
    // HomeFirstBackButtonDispatcher: when nothing can pop, back goes Home
    // instead of closing the app. Registered first → consulted last.
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (router.canPop()) return false;
      if (router.currentPath !== RouteNames.home && router.currentPath !== RouteNames.splash) {
        router.go(RouteNames.home);
        return true;
      }
      return false;
    });

    void (async () => {
      const pushService = read(pushServiceProvider);
      // Every permission dialog waits until the splash is gone — notifications first, then location —
      // but not for push setup below (token fetch + server save take seconds).
      void (async () => {
        while (router.currentPath === RouteNames.splash) await new Promise((r) => setTimeout(r, 200));
        await pushService.askPermission(showPermissionExplanationDialog);
        await askStartupLocation();
      })();
      await pushService.initialize({ onDeepLink: handleDeepLink, askPermission: false });
      const user = read(authViewModelProvider).value ?? null;
      await pushService.performAppStartCheck({ isLoggedIn: user != null, user });
    })();

    // A cancellation push while the app is open: the same screen the socket
    // opens, for when the socket is down. Whichever comes first wins.
    const pushSub = read(pushServiceProvider).onForeground.listen((message) => {
      const link = PushDeepLink.fromData({ ...(message.data ?? {}) });
      const orderId = link.trackableOrderId ?? '';
      if (!link.isOrderCancelledForCustomer || orderId.length === 0) return;
      const body = message.notification?.body ?? message.data?.['body'];
      leaveCancelledOrder({ orderId, message: typeof body === 'string' ? body : null, status: link.orderStatus });
    });

    void Linking.getInitialURL().then(handleIncomingUrl);
    const sub = Linking.addEventListener('url', (e) => handleIncomingUrl(e.url));
    return () => {
      sub.remove();
      pushSub.cancel();
      back.remove();
    };
  }, []);

  // Register the device against the account on login; unregister on logout.
  useListen(authViewModelProvider, (previous, next) => {
    const was = previous?.value?.id;
    const now = next.value?.id;
    if (was === now && now != null) return;
    const push = read(pushServiceProvider);
    if (now != null) void push.registerToken({ user: next.value });
    else if (previous?.value != null && now == null) void push.unregisterToken();
  });

  // go_router refreshListenable: a session that died in place while on the
  // account tab sends the customer to login.
  useListen(authViewModelProvider, (previous, next) => {
    const wasSignedIn = previous?.value != null;
    const isSignedIn = next.value != null;
    if (wasSignedIn && !isSignedIn && router.currentPath === RouteNames.profile) {
      // No `from`: logging back in always lands on home (QA #197).
      setTimeout(() => router.go(RouteNames.login), 0);
    }
  });

  useWatch(themeColorProvider);
  // Loads the admin's seasonal theme, which may change the colour above.
  useWatch(seasonalThemeProvider);
  const theme = useAppTheme();
  const base = theme.isDark ? DarkTheme : DefaultTheme;
  const navTheme = {
    ...base,
    colors: { ...base.colors, background: theme.scaffoldBackgroundColor, primary: AppColors.primary },
  };

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <StatusBar style={theme.isDark ? 'light' : 'dark'} />
        <NavigationContainer
          ref={navigationRef}
          theme={navTheme}
          onReady={_onNavigationStateChange}
          onStateChange={_onNavigationStateChange}
        >
          <AppNavigator />
        </NavigationContainer>
        <OrderRewardWatcher />
        <OverlayHost />
        <CashfreeCheckoutHost />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
