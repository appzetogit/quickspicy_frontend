/**
 * Port of core/router/app_router.dart. Same paths, same builders, rendered with
 * React Navigation (native stack). Navigate with `router` from src/ui/router.tsx
 * exactly like go_router.
 *
 * RN notes:
 *  * `/main` is the router's shell (`SHELL`, tab 0) so `router.go('/wallet')`
 *    etc. land on top of MainScreen, as go_router's pages did over /main.
 *  * `redirect` + `refreshListenable` are applied by [AppNavigator]: on every
 *    location change and every [RouterNotifier] notification.
 *  * `AppAnalytics.observers` (FirebaseAnalyticsObserver) → a screen_view per
 *    route in [RouteScreen].
 */
import React, { useEffect } from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { CommonActions } from '@react-navigation/native';
import analytics from '@react-native-firebase/analytics';
import { Provider, useWatch } from '../state/riverpod';
import {
  RouteStateProvider,
  SHELL,
  _resolveRoute,
  matchLocation,
  navigationRef,
  registerRoutes,
  router,
  stackRoutes,
  tabRoutes,
  useCurrentPath,
  type GoRouter,
  type GoRouterState,
  type RouteDef,
} from '../../ui/router';
import { _authRoutes, _prelaunchRoutes, routerNotifierProvider, type RouterNotifier } from './router_notifier';

import { PocketScreen } from '../../features/pocket/presentation/screens/pocket_screen';
import { SplashScreen } from '../../features/splash/presentation/screens/splash_screen';
import { MainScreen } from '../../features/main/presentation/screens/main_screen';
import { DriverDetailsScreen } from '../../features/profile/presentation/screens/driver_details_screen';
import { DriverIdCardScreen } from '../../features/profile/presentation/screens/driver_id_card_screen';
import { NotificationsScreen } from '../../features/notifications/presentation/screens/notifications_screen';
import { ReferEarnScreen } from '../../features/refer_earn/presentation/screens/refer_earn_screen';
import { ReferralTicketResultScreen } from '../../features/refer_earn/presentation/screens/referral_ticket_result_screen';
import { PhoneLoginScreen } from '../../features/auth/presentation/screens/phone_login_screen';
import { OtpVerifyScreen } from '../../features/auth/presentation/screens/otp_verify_screen';
import { RegistrationScreen } from '../../features/auth/presentation/screens/registration_screen';
import { AccountStatusScreen } from '../../features/auth/presentation/screens/account_status_screen';
import { ProfileScreen } from '../../features/profile/presentation/screens/profile_screen';
import { OrderDetailScreen } from '../../features/orders/presentation/screens/order_detail_screen';
import { OrderDeliveredScreen } from '../../features/orders/presentation/screens/order_delivered_screen';
import { EarningsScreen } from '../../features/earnings/presentation/screens/earnings_screen';
import { IncentivesScreen } from '../../features/earnings/presentation/screens/incentives_screen';
import { DeliveryOrder } from '../../features/orders/data/models/delivery_order';
import { TripDetailScreen } from '../../features/history/presentation/screens/trip_detail_screen';
import { HistoryScreen } from '../../features/history/presentation/screens/history_screen';
import { HelpScreen } from '../../features/support/presentation/screens/help_screen';
import { SupportTicketScreen } from '../../features/support/presentation/screens/support_ticket_screen';
import { AppPermissionsScreen } from '../../features/onboarding/presentation/screens/app_permissions_screen';
import { EditProfileScreen } from '../../features/profile/presentation/screens/edit_profile_screen';
import { ChatScreen, type ChatScreenProps } from '../../features/chat/presentation/screens/chat_screen';
import { DeliveryReadinessScreen } from '../../features/profile/presentation/screens/delivery_readiness_screen';
import { RatingsFeedbackScreen } from '../../features/profile/presentation/screens/ratings_feedback_screen';

export const appRoutes: RouteDef[] = [
  { name: 'splash', path: '/', build: () => <SplashScreen /> },
  { name: 'appPermissions', path: '/app-permissions', build: () => <AppPermissionsScreen /> },
  { name: 'main', path: '/main', tab: 0, build: () => <MainScreen /> },
  {
    name: 'driverDetails',
    path: '/driver-details',
    build: (s) => <DriverDetailsScreen section={typeof s.extra === 'string' ? s.extra : undefined} />,
  },
  { name: 'driverIdCard', path: '/driver-id-card', build: () => <DriverIdCardScreen /> },
  { name: 'notifications', path: '/notifications', build: () => <NotificationsScreen /> },
  { name: 'referEarn', path: '/refer-earn', build: () => <ReferEarnScreen /> },
  { name: 'referEarnTicket', path: '/refer-earn/ticket', build: () => <ReferralTicketResultScreen /> },
  { name: 'phoneLogin', path: '/phone-login', build: () => <PhoneLoginScreen /> },
  {
    name: 'otpVerify',
    path: '/otp-verify',
    build: (s) => <OtpVerifyScreen phone={typeof s.extra === 'string' ? s.extra : ''} />,
  },
  {
    name: 'register',
    path: '/register',
    build: (s) => <RegistrationScreen phone={typeof s.extra === 'string' ? s.extra : ''} />,
  },
  // Where a partner lands the moment registration succeeds: the backend
  // creates them with status 'pending', so `_applyPartnerStatus` emits
  // AuthPendingApproval and RouterNotifier redirects here.
  { name: 'accountStatus', path: '/account-status', build: () => <AccountStatusScreen /> },
  { name: 'ratings', path: '/ratings', build: () => <RatingsFeedbackScreen /> },
  { name: 'editProfile', path: '/edit-profile', build: () => <EditProfileScreen /> },
  // The wallet: balance, cash in hand from COD orders and depositing it,
  // withdrawals, and the wallet history.
  { name: 'wallet', path: '/wallet', build: () => <PocketScreen /> },
  { name: 'earnings', path: '/earnings', build: () => <EarningsScreen /> },
  { name: 'incentives', path: '/incentives', build: () => <IncentivesScreen /> },
  // Profile is tab 3 of MainScreen, but the bottom bars on the wallet and
  // history screens navigate to it by path, so it is registered standalone too.
  { name: 'profile', path: '/profile', build: () => <ProfileScreen /> },
  { name: 'history', path: '/history', build: () => <HistoryScreen /> },
  { name: 'orderDetails', path: '/order-details', build: () => <OrderDetailScreen /> },
  {
    name: 'orderDelivered',
    path: '/order-delivered',
    build: (s) => <OrderDeliveredScreen order={s.extra instanceof DeliveryOrder ? s.extra : null} />,
  },
  {
    name: 'tripDetails',
    path: '/trip-details',
    build: (s) => (
      <TripDetailScreen
        trip={s.extra != null && typeof s.extra === 'object' ? (s.extra as Record<string, any>) : {}}
      />
    ),
  },
  { name: 'help', path: '/help', build: () => <HelpScreen /> },
  { name: 'helpTicket', path: '/help/ticket', build: () => <SupportTicketScreen /> },
  // Ad-hoc Navigator.push pages in Dart; extra carries the ChatScreen props.
  { name: 'chat', path: '/chat', build: (s) => <ChatScreen {...(s.extra as ChatScreenProps)} /> },
  { name: 'deliveryReadiness', path: '/delivery-readiness', build: () => <DeliveryReadinessScreen /> },
  // RN: go_router's errorBuilder ("Route not found: …") has no equivalent;
  // an unknown location is logged by `router` and ignored.
];

registerRoutes(appRoutes);

/** The app's router. `ref.read(goRouterProvider).push(...)` → `router.push(...)`. */
export const goRouterProvider = Provider<GoRouter>((ref) => {
  // Creating the notifier subscribes it to auth changes (refreshListenable).
  ref.watch(routerNotifierProvider);
  return router;
});

/** Renders a route from its navigation params ({ location, extra, __rid }). */
export function RouteScreen({ route, def }: { route: any; def: RouteDef }) {
  const params = route?.params ?? {};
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

  useEffect(() => {
    // screen_view for Firebase / Google Analytics.
    void analytics()
      .logScreenView({ screen_name: def.path, screen_class: def.name })
      .catch(() => {});
    const rid = params.__rid;
    return () => _resolveRoute(rid, undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <RouteStateProvider value={state}>{def.build(state)}</RouteStateProvider>;
}

/** The shell screen: /main. */
function MainShell(props: { route: any }) {
  const def = tabRoutes()[0];
  return <RouteScreen route={{ params: props.route?.params?.params ?? props.route?.params }} def={def} />;
}

function _isStandalone(path: string) {
  return _prelaunchRoutes.has(path) || _authRoutes.has(path);
}

/** go_router `go` for the splash / auth screens: they replace everything. */
function _resetTo(name: string, params: any) {
  navigationRef.dispatch(CommonActions.reset({ index: 0, routes: [{ name, params }] }));
}

function _applyRedirect(notifier: RouterNotifier) {
  if (!navigationRef.isReady()) return;
  const path = router.currentPath;
  const m = matchLocation(path);
  if (!m) return;
  const target = notifier.redirect(m.state);
  if (target != null && target !== path) {
    if (_isStandalone(target)) {
      const t = matchLocation(target);
      if (t) _resetTo(t.def.name, { location: target });
    } else {
      router.go(target);
    }
    return;
  }
  // `router.go` keeps /main under every page; the splash and auth screens
  // must not sit on a live MainScreen.
  const root = navigationRef.getRootState();
  if (_isStandalone(path) && root && root.routes.length > 1 && root.routes[0].name === SHELL) {
    const leaf: any = navigationRef.getCurrentRoute();
    if (leaf) _resetTo(leaf.name, leaf.params);
  }
}

const Stack = createNativeStackNavigator();

export function AppNavigator() {
  const notifier = useWatch(routerNotifierProvider);
  const path = useCurrentPath();

  useEffect(() => {
    const t = setTimeout(() => _applyRedirect(notifier), 0);
    return () => clearTimeout(t);
  }, [path, notifier]);

  useEffect(() => notifier.addListener(() => setTimeout(() => _applyRedirect(notifier), 0)), [notifier]);

  return (
    <Stack.Navigator initialRouteName="splash" screenOptions={{ headerShown: false, animation: 'slide_from_right' }}>
      {stackRoutes().map((def) => (
        <Stack.Screen key={def.name} name={def.name}>
          {(props) => <RouteScreen route={props.route} def={def} />}
        </Stack.Screen>
      ))}
      <Stack.Screen name={SHELL} component={MainShell} options={{ animation: 'fade' }} />
    </Stack.Navigator>
  );
}
