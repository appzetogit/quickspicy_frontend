/**
 * Port of main_app_shell.dart — the bottom-nav shell (go_router's
 * StatefulShellRoute.indexedStack) built on a bottom-tab navigator.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Animated, BackHandler, Easing, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { createBottomTabNavigator, type BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useIsFocused } from '@react-navigation/native';
import { FloatingCartsDock } from '../cart/widgets/floating_carts_dock';
import { socketConnectionProvider, orderSocketEventsProvider } from '../../di/socket_providers';
import { themeColorProvider } from '../branding/theme_color_provider';
import { OfflineBanner } from '../common_widgets/offline_banner';
import { ServicePausedBanner } from '../common_widgets/service_paused_banner';
import { activeOrderViewModelProvider } from '../orders/viewmodels/active_order_viewmodel';
import { FloatingActiveOrderCard } from '../orders/widgets/floating_active_order_card';
import { CustomBottomNav } from './widgets/custom_bottom_nav';
import { cartViewModelProvider } from '../cart/viewmodels/cart_viewmodel';
import { RouteNames } from '../navigation/route_names';
import { showExitConfirmationDialog } from '../common_widgets/exit_confirmation_dialog';
import { LocationRequiredView } from '../home/widgets/location_access_prompt';
import { deliveryPointProvider, userLocationProvider } from '../home/viewmodels/user_location_provider';
import { nothingServedHereProvider } from '../home/viewmodels/home_viewmodel';
import { leaveCancelledOrder } from '../orders/utils/cancelled_order_exit';
import { useListen, useWatch } from '../../core/state/riverpod';
import { router, tabRoutes, useCurrentPath } from '../../ui/router';
import { useBottomNavVisible } from '../../ui/bottom_nav_visibility';
import { RouteScreen } from '../navigation/app_router';
import { useAppTheme } from '../branding/app_theme';
import { seasonalThemeProvider } from '../branding/seasonal_theme_provider';
import { NewYearHeaderFx } from '../home/widgets/new_year_fx';

const Tab = createBottomTabNavigator();

export function MainAppShell() {
  // A saved delivery address is as good as GPS; the app is only blocked when
  // there is no way at all to place the customer.
  useWatch(userLocationProvider);
  const deliveryPoint = useWatch(deliveryPointProvider);
  // Keeps the single app-wide socket connection alive for the session.
  useWatch(socketConnectionProvider);
  useWatch(themeColorProvider);

  // An order called off elsewhere opens the cancellation screen, whatever the
  // customer is doing.
  useListen(orderSocketEventsProvider, (_prev, next) => {
    const message = next.value;
    if (message == null || !message.isCancelled) return;
    leaveCancelledOrder({ orderId: message.orderId ?? '', message: message.message, status: message.orderStatus });
  });
  // The same news from the order poll: the socket was down, or the app was in
  // the background when it happened.
  useListen(activeOrderViewModelProvider, (_prev, next) => {
    const order = next.cancelledOrder;
    if (order == null) return;
    leaveCancelledOrder({ orderId: order.id, message: order.cancellationReason, status: order.orderStatus });
  });

  const theme = useAppTheme();
  if (deliveryPoint == null) return <LocationRequiredView />;

  return (
    <View style={{ flex: 1, backgroundColor: theme.scaffoldBackgroundColor }}>
      <Tab.Navigator
        backBehavior="none"
        screenOptions={{ headerShown: false, lazy: true }}
        tabBar={(props) => <ShellBottomBar {...props} />}
      >
        {tabRoutes().map((def) => (
          <Tab.Screen key={def.name} name={def.name}>
            {(p) => <RouteScreen route={p.route} def={def} />}
          </Tab.Screen>
        ))}
      </Tab.Navigator>
      <ShellBackHandler />
      <TabsNewYearFx />
    </View>
  );
}

/**
 * The New Year theme's fireworks and confetti over the top of every other tab
 * too (Home draws its own, with the year board, in its header).
 */
function TabsNewYearFx() {
  const newYear = useWatch(seasonalThemeProvider) === 'newyear';
  const isHome = useCurrentPath() === RouteNames.home;
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  if (!newYear || isHome) return null;
  const height = insets.top + width * 0.55;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height }}>
      <NewYearHeaderFx width={width} height={height} />
    </View>
  );
}

/** PopScope(canPop: false): back on a non-home tab goes Home; on Home asks to exit. */
function ShellBackHandler() {
  const focused = useIsFocused();
  const path = useCurrentPath();
  useEffect(() => {
    if (!focused) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (path !== RouteNames.home) {
        router.goBranch(0);
      } else {
        void showExitConfirmationDialog().then((shouldExit) => {
          if (shouldExit === true) BackHandler.exitApp();
        });
      }
      return true;
    });
    return () => sub.remove();
  }, [focused, path]);
  return null;
}

/** Column(OfflineBanner, CustomBottomNav) plus the floating cart bar / active order card above it. */
function ShellBottomBar({ state, navigation }: BottomTabBarProps) {
  const currentPath = useCurrentPath();
  const activeOrder = useWatch(activeOrderViewModelProvider).activeOrder;
  const cartState = useWatch(cartViewModelProvider);
  const hasCartItems = cartState.allCarts.length > 0;
  const [dockHeight, setDockHeight] = useState(56);
  const nothingServedHere = useWatch(nothingServedHereProvider);

  const screensWithCartBar = new Set<string>([RouteNames.home, RouteNames.allOffers]);
  const isCartBarVisible = hasCartItems && !nothingServedHere && screensWithCartBar.has(currentPath);
  const bottomOffset = 16;
  const isHome = currentPath === RouteNames.home;
  const targetBottom = isHome ? (isCartBarVisible ? bottomOffset + dockHeight + 12 : 16) : -120;

  const animBottom = useRef(new Animated.Value(targetBottom)).current;
  const animOpacity = useRef(new Animated.Value(isHome ? 1 : 0)).current;
  useEffect(() => {
    Animated.parallel([
      Animated.timing(animBottom, { toValue: targetBottom, duration: 300, easing: Easing.inOut(Easing.ease), useNativeDriver: false }),
      Animated.timing(animOpacity, { toValue: isHome ? 1 : 0, duration: 300, easing: Easing.inOut(Easing.ease), useNativeDriver: false }),
    ]).start();
  }, [targetBottom, isHome, animBottom, animOpacity]);

  const [barHeight, setBarHeight] = useState(0);

  const onTap = (index: number) => {
    const route = state.routes[index];
    const isFocused = state.index === index;
    // Lets tab screens using useScrollToTop() scroll back to the top on re-tap.
    const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
    if (!isFocused && !event.defaultPrevented) {
      const def = tabRoutes()[index];
      navigation.navigate(route.name, { location: def.path });
    }
  };

  const hideBar = nothingServedHere && isHome;

  // Home hides the bar while scrolling down; it collapses to zero height so the
  // page gets the room, and every other tab always shows it.
  const navWanted = useBottomNavVisible() || !isHome;
  const navAnim = useRef(new Animated.Value(1)).current;
  // On Home the bar floats over the page (its footer leaves the room) and only
  // the bar moves, on the native thread: giving the page the bar's room on each
  // hide/show re-laid out the whole page in the middle of a scroll.
  useEffect(() => {
    Animated.timing(navAnim, {
      toValue: navWanted ? 1 : 0,
      duration: 220,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [navWanted, navAnim]);

  return (
    <View>
      {/* Floating layer sits directly above the bar, like the Scaffold body's Stack. */}
      <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { top: undefined, bottom: hideBar || !navWanted ? 0 : barHeight, height: 0 }]}>
        {isCartBarVisible && (
          <FloatingCartsDock bottom={bottomOffset} onHeight={setDockHeight} />
        )}
        {activeOrder != null && (
          <Animated.View
            pointerEvents={isHome ? 'auto' : 'none'}
            style={{ position: 'absolute', left: 16, right: 16, bottom: animBottom, opacity: animOpacity }}
          >
            <FloatingActiveOrderCard order={activeOrder} isCompact={isCartBarVisible} />
          </Animated.View>
        )}
      </View>
      {!hideBar && (
        // Slides down out of view rather than collapsing, so its own size never
        // changes; the floating cards above follow it down.
        <Animated.View
          style={{
            transform: [{ translateY: navAnim.interpolate({ inputRange: [0, 1], outputRange: [barHeight, 0] }) }],
            marginTop: isHome ? -barHeight : 0,
          }}
        >
          <View onLayout={(e) => setBarHeight(e.nativeEvent.layout.height)}>
            <OfflineBanner />
            <ServicePausedBanner />
            <CustomBottomNav currentIndex={state.index} onTap={onTap} />
          </View>
        </Animated.View>
      )}
    </View>
  );
}
