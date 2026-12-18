/**
 * Port of app.dart — the app root.
 */
import React, { useEffect } from 'react';
import { AppState, View } from 'react-native';
import { NavigationContainer, DefaultTheme, DarkTheme } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { StatusBar } from 'expo-status-bar';
import { AppColors } from './config/theme/app_colors';
import { themeModeProvider } from './config/theme/theme_mode_provider';
import { AppNavigator, goRouterProvider } from './config/router/app_router';
import { AppAnalytics } from './core/services/app_analytics';
import { fcmServiceProvider } from './core/services/fcm_service';
import { networkControllerProvider } from './core/services/network_controller';
import { useProviderRef, useWatch } from './core/state/riverpod';
import { NoNetworkOverlay } from './core/widgets/no_network_overlay';
import { incomingOrderHandoffProvider } from './features/orders/presentation/controllers/incoming_order_handoff';
import { liveOrdersControllerProvider } from './features/orders/presentation/controllers/live_orders_controller';
import { useAppTheme } from './presentation/branding/app_theme';
import { OverlayHost } from './ui/overlay';
import { CashfreeCheckoutHost } from './core/payment/cashfree_checkout';
import { navigationRef, _onNavigationStateChange } from './ui/router';

export function FoodUserApplication() {
  const ref = useProviderRef();

  /**
   * Picks up whatever the native card left for us: the order the restaurant
   * tapped, and any they rejected while the app was not running.
   */
  const consumeOverlayHandoff = () => ref.read(incomingOrderHandoffProvider.notifier).consume();

  useEffect(() => {
    // A cold start from the lock-screen card's ACCEPT or REJECT lands here —
    // the extras are on the launch intent and nothing else will read them.
    queueMicrotask(() => void consumeOverlayHandoff());

    let last = AppState.currentState;
    const sub = AppState.addEventListener('change', (state) => {
      const resumed = state === 'active' && last !== 'active';
      last = state;
      // Coming back from background/lock screen is exactly when a push could
      // have been missed (OS throttling, no connectivity, app killed) — refresh
      // straight from the API so no order is ever silently missed.
      if (resumed) {
        void ref.read(liveOrdersControllerProvider.notifier).refresh();

        // Tapping the card resumes an already-running app rather than starting
        // it, so the handoff has to be picked up here as well as at launch.
        void consumeOverlayHandoff();

        // Re-register the push token on every resume.
        //
        // Registration used to happen only at launch and at login, so a token
        // that failed to save — or that FCM rotated while the app was closed —
        // left the restaurant silently unreachable until someone happened to
        // relaunch.
        //
        // The call is cheap, idempotent server-side ($addToSet), and reports its
        // own failures, so running it on every resume costs nothing and closes
        // the window to a single resume.
        void ref.read(fcmServiceProvider).saveTokenToServer();
      }
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useWatch(goRouterProvider);
  useWatch(themeModeProvider);
  const theme = useAppTheme();
  const isOnline = useWatch(networkControllerProvider);

  const base = theme.isDark ? DarkTheme : DefaultTheme;
  const navTheme = {
    ...base,
    colors: { ...base.colors, background: theme.scaffoldBackgroundColor, primary: AppColors.primary },
  };

  const onStateChange = () => {
    _onNavigationStateChange();
    // screen_view for Firebase / Google Analytics.
    const name = navigationRef.getCurrentRoute()?.name;
    if (name != null) for (const observer of AppAnalytics.observers) observer(name);
  };

  // RN: the 1.2 text-scale clamp (MediaQuery.withClampedTextScaling) is
  // applied by ui/Text on every label.
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <StatusBar style={theme.isDark ? 'light' : 'dark'} />
        <View style={{ flex: 1 }}>
          <NavigationContainer
            ref={navigationRef}
            theme={navTheme}
            onReady={_onNavigationStateChange}
            onStateChange={onStateChange}
          >
            <AppNavigator />
          </NavigationContainer>
          {isOnline ? null : <NoNetworkOverlay />}
        </View>
        <OverlayHost />
        <CashfreeCheckoutHost />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
