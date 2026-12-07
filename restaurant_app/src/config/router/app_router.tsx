/**
 * Port of app_router.dart. Same paths, same builders, same redirect rules,
 * rendered with React Navigation (native stack + a bottom-tab shell).
 * Navigate with `router` from src/ui/router.tsx exactly like go_router.
 */
import React, { useEffect } from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { AppAnalytics } from '../../core/services/app_analytics';
import { Provider, useRead, useWatch } from '../../core/state/riverpod';
import {
  RouteStateProvider,
  SHELL,
  _resolveRoute,
  matchLocation,
  navigationRef,
  registerRoutes,
  router,
  stackRoutes,
  type GoRouter,
  type GoRouterState,
  type RouteDef,
} from '../../ui/router';
import { SplashScreen } from '../../features/splash/presentation/views/splash_screen';
import { MainLayoutScreen } from '../../features/main_layout/presentation/views/main_layout_screen';
import { OrdersScreen } from '../../features/orders/presentation/views/orders_screen';
import { InventoryScreen } from '../../features/inventory/presentation/views/inventory_screen';
import { PayoutsScreen } from '../../features/payouts/presentation/views/payouts_screen';
import { SubscriptionScreen } from '../../features/payouts/presentation/views/subscription_screen';
import { ExploreScreen } from '../../features/explore/presentation/views/explore_screen';
import { NotificationsScreen } from '../../features/notifications/presentation/views/notifications_screen';
import { RestaurantStatusScreen } from '../../features/profile/presentation/views/restaurant_status_screen';
import { OutletTimingsScreen } from '../../features/profile/presentation/views/outlet_timings_screen';
import { OnboardingScreen } from '../../features/onboarding/presentation/views/onboarding_screen';
import { LoginScreen } from '../../features/auth/presentation/views/login_screen';
import { DeliverySettingsScreen } from '../../features/explore/presentation/views/delivery_settings_screen';
import { OrderHistoryScreen } from '../../features/orders/presentation/views/order_history_screen';
import { OrderDetailsScreen } from '../../features/orders/presentation/views/order_details_screen';
import { ComplaintsScreen } from '../../features/explore/presentation/views/complaints_screen';
import { SupportScreen } from '../../features/explore/presentation/views/support_screen';
import { FeedbackScreen } from '../../features/explore/presentation/views/feedback_screen';
import { OutletInfoScreen } from '../../features/profile/presentation/views/outlet_info_screen';
import { MenuCategoriesScreen } from '../../features/inventory/presentation/views/menu_categories_screen';
import { OffersScreen } from '../../features/explore/presentation/views/offers_screen';
import { CreateCouponScreen } from '../../features/explore/presentation/views/create_coupon_screen';
import { BankDetailsScreen } from '../../features/profile/presentation/views/bank_details_screen';
import { ChatScreen, type ChatScreenProps } from '../../features/chat/presentation/screens/chat_screen';
import { EarningHistoryScreen } from '../../features/payouts/presentation/views/earning_history_screen';
import { authControllerProvider } from '../../features/auth/presentation/controllers/auth_controller';
import { AuthAuthenticated, AuthInitial, type AuthState } from '../../features/auth/presentation/controllers/auth_state';
import { ApplicationStatusScreen } from '../../features/auth/presentation/views/application_status_screen';
import { RegistrationScreen } from '../../features/registration/presentation/views/registration_screen';
import { RegistrationSuccessScreen } from '../../features/registration/presentation/views/registration_success_screen';

const _publicRoutes = new Set<string>([
  '/',
  '/onboarding',
  '/login',
  '/register',
  '/register/success',
  '/application-status',
]);

/**
 * Public so cross-cutting concerns (e.g. FCM notification-tap navigation)
 * can push routes without needing a component of their own.
 * RN: the NavigationContainer ref; the per-branch navigator keys have no
 * equivalent (tabs keep their own state).
 */
export const rootNavigatorKey = navigationRef;

/** go_router `redirect`: where [location] must go instead, or null to stay. */
function _redirect(authState: AuthState, location: string): string | null {
  if (authState instanceof AuthAuthenticated) {
    if (location === '/login' || location === '/onboarding' || location === '/') {
      return '/orders';
    }
    return null;
  }

  // Still reading the saved session (a cold start from a new-order push
  // or the recents list): wait on the splash, which routes once it knows.
  // Sending these to /login flashed the login screen for a moment before
  // the session loaded and bounced it to Orders.
  if (authState instanceof AuthInitial) {
    return _publicRoutes.has(location) ? null : '/';
  }

  // Not authenticated — block deep links straight into dashboard routes;
  // the explicit navigation calls in splash/login/registration handle the
  // rest of the state machine.
  if (!_publicRoutes.has(location)) {
    return '/login';
  }
  return null;
}

/**
 * The router, with go_router's `refreshListenable`: re-runs the redirect on
 * the current location whenever auth state changes — without recreating the
 * navigation stack.
 */
export const goRouterProvider = Provider<GoRouter>((ref) => {
  ref.listen(authControllerProvider, (_previous, next) => {
    const target = _redirect(next, router.currentPath);
    if (target != null && target !== router.currentPath) router.go(target);
  });
  return router;
});

export const appRoutes: RouteDef[] = [
  { name: 'splash', path: '/', build: () => <SplashScreen /> },
  { name: 'onboarding', path: '/onboarding', build: () => <OnboardingScreen /> },
  { name: 'login', path: '/login', build: () => <LoginScreen /> },
  {
    name: 'register',
    path: '/register',
    build: (s) => <RegistrationScreen initialPhone={typeof s.extra === 'string' ? s.extra : ''} />,
  },
  { name: 'registerSuccess', path: '/register/success', build: () => <RegistrationSuccessScreen /> },
  {
    name: 'applicationStatus',
    path: '/application-status',
    build: (s) => {
      const extra = (s.extra ?? null) as Record<string, any> | null;
      return (
        <ApplicationStatusScreen
          status={extra?.['status']?.toString() ?? 'pending'}
          message={extra?.['message']?.toString() ?? 'Your restaurant registration is pending approval.'}
        />
      );
    },
  },

  // ---- StatefulShellRoute.indexedStack branches ----
  { name: 'tab_orders', path: '/orders', tab: 0, build: () => <OrdersScreen /> },
  { name: 'tab_inventory', path: '/inventory', tab: 1, build: () => <InventoryScreen /> },
  {
    name: 'tab_payouts',
    path: '/payouts',
    tab: 2,
    build: (s) => <PayoutsScreen initialTab={typeof s.extra === 'string' ? s.extra : 'invoices'} />,
  },
  { name: 'tab_explore', path: '/explore', tab: 3, build: () => <ExploreScreen /> },

  { name: 'notifications', path: '/notifications', build: () => <NotificationsScreen /> },
  { name: 'restaurantStatus', path: '/restaurant-status', build: () => <RestaurantStatusScreen /> },
  { name: 'outletTimings', path: '/outlet-timings', build: () => <OutletTimingsScreen /> },
  { name: 'deliverySettings', path: '/delivery-settings', build: () => <DeliverySettingsScreen /> },
  { name: 'orderHistory', path: '/order-history', build: () => <OrderHistoryScreen /> },
  {
    name: 'orderDetails',
    path: '/order-details/:id',
    build: (s) => <OrderDetailsScreen orderId={s.pathParameters['id'] ?? ''} />,
  },
  {
    name: 'complaints',
    path: '/complaints',
    build: (s) => <ComplaintsScreen initialTab={typeof s.extra === 'string' ? s.extra : 'complaints'} />,
  },
  { name: 'support', path: '/support', build: () => <SupportScreen /> },
  { name: 'feedback', path: '/feedback', build: () => <FeedbackScreen /> },
  { name: 'outletInfo', path: '/outlet-info', build: () => <OutletInfoScreen /> },
  { name: 'menuCategories', path: '/menu-categories', build: () => <MenuCategoriesScreen /> },
  { name: 'offers', path: '/offers', build: () => <OffersScreen /> },
  { name: 'createCoupon', path: '/create-coupon', build: () => <CreateCouponScreen /> },
  {
    name: 'editCoupon',
    path: '/edit-coupon/:id',
    build: (s) => <CreateCouponScreen offerId={s.pathParameters['id']} />,
  },
  { name: 'bankDetails', path: '/bank-details', build: () => <BankDetailsScreen /> },

  // ---- Ad-hoc Navigator.push pages in Flutter ----
  {
    name: 'chat',
    path: '/chat',
    build: (s) => {
      const p = (s.extra ?? {}) as Partial<ChatScreenProps>;
      return (
        <ChatScreen
          peerRole={p.peerRole ?? 'ADMIN'}
          peerId={p.peerId ?? null}
          orderId={p.orderId ?? null}
          title={p.title ?? 'Support'}
          subtitle={p.subtitle ?? null}
        />
      );
    },
  },
  { name: 'earningHistory', path: '/earning-history', build: () => <EarningHistoryScreen /> },
  { name: 'subscription', path: '/subscription', build: () => <SubscriptionScreen /> },
];

registerRoutes(appRoutes);

/** Renders a route from its navigation params ({ location, extra, __rid }), after the redirect. */
export function RouteScreen({ route, def }: { route: any; def: RouteDef }) {
  const params = route.params ?? {};
  const location: string = params.location ?? def.path;
  const m = matchLocation(location);
  const state: GoRouterState = {
    ...(m?.state ?? {
      location,
      uri: { path: def.path, queryParameters: {} },
      pathParameters: {},
      matchedLocation: def.path,
    }),
    extra: params.extra,
  } as GoRouterState;

  const readP = useRead();
  // The redirect is checked when a route is entered; auth changes while it
  // is open are handled by goRouterProvider's listener.
  const [target] = React.useState(() => _redirect(readP(authControllerProvider), state.matchedLocation));
  const redirected = target != null && target !== state.matchedLocation;

  useEffect(() => {
    if (redirected) {
      router.go(target!);
      return;
    }
    // screen_view for Firebase / Google Analytics.
    for (const observer of AppAnalytics.observers) observer(def.path);
    const rid = params.__rid;
    return () => _resolveRoute(rid, undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (redirected) return null;
  return <RouteStateProvider value={state}>{def.build(state)}</RouteStateProvider>;
}

/**
 * The shell is only shown to an approved restaurant.
 * RN: `router.go` keeps non-standalone routes on top of the shell, so a
 * signed-out stack ([shell, /onboarding]) would otherwise mount the
 * dashboard (and its API calls and prompts) underneath.
 */
function ShellGate() {
  const authState = useWatch(authControllerProvider);
  if (!(authState instanceof AuthAuthenticated)) return null;
  return <MainLayoutScreen />;
}

const Stack = createNativeStackNavigator();

export function AppNavigator() {
  // Keeps the refreshListenable alive for the app's lifetime.
  useWatch(goRouterProvider);
  return (
    <Stack.Navigator initialRouteName="splash" screenOptions={{ headerShown: false, animation: 'slide_from_right' }}>
      {stackRoutes().map((def) => (
        <Stack.Screen key={def.name} name={def.name}>
          {(props) => <RouteScreen route={props.route} def={def} />}
        </Stack.Screen>
      ))}
      <Stack.Screen name={SHELL} component={ShellGate} options={{ animation: 'fade' }} />
    </Stack.Navigator>
  );
}

