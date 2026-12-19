/**
 * Port of app_router.dart. Same paths, same builders, rendered with React
 * Navigation (native stack + a bottom-tab shell). Navigate with `router` from
 * src/ui/router.tsx exactly like go_router.
 */
import React, { useEffect } from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { analytics } from '../../platform/analytics/app_analytics';
import { ForceLightTheme } from '../branding/app_theme';
import {
  RouteStateProvider,
  SHELL,
  _resolveRoute,
  buildLocation,
  matchLocation,
  registerRoutes,
  router,
  stackRoutes,
  type GoRouterState,
  type RouteDef,
} from '../../ui/router';
import { ProviderScope, useWatch } from '../../core/state/riverpod';

import { RouteNames } from './route_names';
import { SplashScreen } from '../splash/splash_screen';
import { LoginScreen } from '../auth/screens/login_screen';
import { authViewModelProvider } from '../auth/viewmodels/auth_viewmodel';
import { OtpScreen } from '../auth/screens/otp_screen';
import { ProfileSetupScreen } from '../auth/screens/profile_setup_screen';
import { MainAppShell } from '../main/main_app_shell';
import { HomeScreen } from '../home/home_screen';
import { CartScreen } from '../cart/cart_screen';
import { Store99Screen } from '../restaurant/screens/store99_screen';
import { NotificationsScreen } from '../notifications/notifications_screen';
import { ProfileScreen } from '../profile/profile_screen';
import { FoodDetailLoaderScreen } from '../restaurant/screens/food_detail_loader_screen';
import { FoodDetailScreen } from '../restaurant/screens/food_detail_screen';
import { RestaurantDetailLoaderScreen } from '../restaurant/screens/restaurant_detail_loader_screen';
import { RestaurantScreen } from '../restaurant/screens/restaurant_screen';
import { SearchScreen } from '../search/screens/search_screen';
import { AddressModel } from '../../data/models/address_model';
import { AddAddressScreen } from '../address/screens/add_address_screen';
import { AllOffersScreen } from '../offers/screens/all_offers_screen';
import { FavoritesScreen } from '../favorites/favorites_screen';
import { OrdersScreen } from '../orders/screens/orders_screen';
import { CmsPageScreen } from '../cms/screens/cms_page_screen';
import { OrderDetailsScreen } from '../orders/screens/order_details_screen';
import { OrderTrackingScreen } from '../orders/screens/order_tracking_screen';
import { OrderSuccessScreen } from '../orders/screens/order_success_screen';
import { OrderCancelledScreen } from '../orders/screens/order_cancelled_screen';
import { OrderDeliveredScreen } from '../orders/screens/order_delivered_screen';
import { ReferralScreen } from '../referral/screens/referral_screen';
import { ReferralTicketResultScreen } from '../referral/screens/referral_ticket_result_screen';
import { WalletScreen } from '../wallet/screens/wallet_screen';
import { ChatScreen, ChatArgs } from '../chat/screens/chat_screen';
import { HomeFilterScreen, HomeFilterArgs } from '../home/screens/home_filter_screen';
import { AllCategoriesScreen } from '../home/screens/all_categories_screen';
import { ReorderScreen } from '../orders/screens/reorder_screen';
import { WebViewScreen } from '../common/webview_screen';
import { EditProfileScreen } from '../profile/screens/edit_profile_screen';
import { RestaurantModel } from '../../data/models/restaurant_model';
import { FoodModel } from '../../data/models/food_model';
import type { CartItemModel } from '../../data/models/cart_item_model';
import { CartViewModel, cartViewModelProvider } from '../cart/viewmodels/cart_viewmodel';
import { CheckoutViewModel, checkoutViewModelProvider } from '../checkout/viewmodels/checkout_viewmodel';
import { CheckoutScreen } from '../checkout/screens/checkout_screen';
import { OrderBillScreen } from '../orders/screens/order_bill_screen';
import { RestaurantInfoScreen } from '../restaurant/screens/restaurant_info_screen';

/** Profile tab guard: a signed-out visitor is sent to log in. */
function ProfileRoute(_: { state: GoRouterState }) {
  const auth = useWatch(authViewModelProvider);
  const guest = auth.hasValue && auth.value == null;
  useEffect(() => {
    // No `from`: logging in from the account tab lands on home (QA #197).
    if (guest) router.go(RouteNames.login);
  }, [guest]);
  if (guest) return null;
  return <ProfileScreen />;
}

function foodBuilder(state: GoRouterState) {
  const extraFood = state.extra instanceof FoodModel ? state.extra : null;
  const q = state.uri.queryParameters;
  const foodId = q['id'] ?? q['productId'] ?? '';
  const restaurantId = q['restaurantId'] ?? q['rId'] ?? '';
  if (extraFood) return <FoodDetailScreen food={extraFood} />;
  return <FoodDetailLoaderScreen foodId={foodId} restaurantId={restaurantId} />;
}

function restaurantBuilder(state: GoRouterState, id: string) {
  const restaurant = state.extra instanceof RestaurantModel ? state.extra : null;
  if (restaurant) return <RestaurantScreen restaurant={restaurant} />;
  return <RestaurantDetailLoaderScreen restaurantId={id} />;
}

export const appRoutes: RouteDef[] = [
  { name: 'splash', path: RouteNames.splash, build: () => <SplashScreen /> },
  {
    name: 'login',
    path: RouteNames.login,
    build: (s) => {
      const fromPath = s.uri.queryParameters['from'] ?? (typeof s.extra === 'string' ? s.extra : undefined);
      return (
        <ForceLightTheme>
          <LoginScreen fromPath={fromPath} />
        </ForceLightTheme>
      );
    },
  },
  {
    name: 'otp',
    path: RouteNames.otp,
    build: (s) => {
      const extra = (s.extra ?? {}) as Record<string, any>;
      const phone = extra['phone']?.toString() ?? s.uri.queryParameters['phone'] ?? '';
      const fromPath = extra['from']?.toString() ?? s.uri.queryParameters['from'];
      return (
        <ForceLightTheme>
          <OtpScreen phoneNumber={phone} devOtp={extra['devOtp']?.toString()} fromPath={fromPath} />
        </ForceLightTheme>
      );
    },
  },
  {
    name: 'profileSetup',
    path: RouteNames.profileSetup,
    build: (s) => (
      <ProfileSetupScreen
        redirectTo={(s.extra as any)?.['from']?.toString() ?? s.uri.queryParameters['from'] ?? RouteNames.home}
      />
    ),
  },
  {
    name: 'restaurantDetail',
    path: RouteNames.restaurantDetail,
    build: (s) => restaurantBuilder(s, s.uri.queryParameters['id'] ?? s.uri.queryParameters['restaurantId'] ?? ''),
  },
  {
    name: 'restaurantDetailId',
    path: `${RouteNames.restaurantDetail}/:id`,
    build: (s) => restaurantBuilder(s, s.pathParameters['id'] ?? ''),
  },
  { name: 'foodDetail', path: RouteNames.foodDetail, build: foodBuilder },
  { name: 'food', path: '/food', build: foodBuilder },
  { name: 'checkout', path: RouteNames.checkout, build: () => <CheckoutScreen /> },
  { name: 'notifications', path: RouteNames.notifications, build: () => <NotificationsScreen /> },
  {
    name: 'orderDetails',
    path: '/orders/details/:id',
    build: (s) => {
      const q = s.uri.queryParameters;
      const isNewOrder = q['isNewOrder'] === 'true' || q['showCelebration'] === 'true';
      return <OrderDetailsScreen orderId={s.pathParameters['id'] ?? ''} isNewOrder={isNewOrder} />;
    },
  },
  {
    name: 'orderTracking',
    path: '/orders/track/:id',
    build: (s) => (
      <OrderTrackingScreen
        orderId={s.pathParameters['id'] ?? ''}
        isNewOrder={s.uri.queryParameters['isNewOrder'] === 'true'}
      />
    ),
  },
  {
    name: 'orderDelivered',
    path: '/orders/delivered/:id',
    build: (s) => <OrderDeliveredScreen orderId={s.pathParameters['id'] ?? ''} />,
  },
  {
    name: 'orderCancelled',
    path: '/orders/cancelled/:id',
    build: (s) => <OrderCancelledScreen orderId={s.pathParameters['id'] ?? ''} message={s.extra?.message} />,
  },
  {
    name: 'chat',
    path: RouteNames.chat,
    build: (s) => {
      const args: ChatArgs =
        s.extra instanceof ChatArgs
          ? s.extra
          : new ChatArgs({ orderId: '', peerName: 'Support', peerRole: 'ADMIN', ...(s.extra ?? {}) });
      return <ChatScreen args={args} />;
    },
  },
  {
    // "20% off" offer cards: restaurants whose offers give at least that much.
    name: 'discount',
    path: '/discount/:pct',
    build: (s) => {
      const pct = parseInt(s.pathParameters['pct'] ?? '', 10) || 0;
      return (
        <HomeFilterScreen
          args={
            new HomeFilterArgs({
              title: `${pct}% off & more`,
              emptyMessage: `No restaurants with ${pct}% off or more near you right now.`,
              emptyIcon: 'local_offer_outlined',
              matches: (r: RestaurantModel) =>
                r.offerBadges.some((badge: string) => {
                  const m = /(\d{1,2})\s*%/.exec(badge);
                  return m != null && (parseInt(m[1], 10) || 0) >= pct;
                }),
            })
          }
        />
      );
    },
  },
  { name: 'reorder', path: RouteNames.reorder, build: () => <ReorderScreen /> },
  { name: 'homeFilter', path: RouteNames.homeFilter, build: (s) => <HomeFilterScreen args={s.extra as HomeFilterArgs} /> },
  { name: 'allCategories', path: RouteNames.allCategories, build: () => <AllCategoriesScreen /> },
  {
    name: 'orderSuccess',
    path: '/orders/success/:id',
    build: (s) => <OrderSuccessScreen orderId={s.pathParameters['id'] ?? ''} />,
  },
  { name: 'referral', path: RouteNames.referral, build: () => <ReferralScreen /> },
  { name: 'referralTicket', path: RouteNames.referralTicket, build: () => <ReferralTicketResultScreen /> },
  { name: 'favorites', path: RouteNames.favorites, build: () => <FavoritesScreen /> },
  {
    name: 'addAddress',
    path: RouteNames.addAddress,
    // extra: true when adding the address of someone the customer is ordering
    // for; 'current' to open filled at the phone's position; an AddressModel
    // to edit that address.
    build: (s) => (
      <AddAddressScreen
        forSomeoneElse={s.extra === true}
        startAtCurrentLocation={s.extra === 'current'}
        editing={s.extra instanceof AddressModel ? s.extra : undefined}
      />
    ),
  },
  { name: 'cart', path: RouteNames.cart, build: () => <CartScreen /> },
  {
    name: 'store99',
    path: RouteNames.store99,
    build: (s) => {
      const mp = parseFloat(s.uri.queryParameters['maxPrice'] ?? '');
      return <Store99Screen maxPrice={Number.isNaN(mp) ? undefined : mp} />;
    },
  },
  {
    // RN: pushed with Navigator.push(MaterialPageRoute) in the Dart app.
    name: 'orderBill',
    path: '/orders/bill/:id',
    build: (s) => (
      <OrderBillScreen orderId={s.pathParameters['id'] ?? ''} orderNumber={s.uri.queryParameters['orderNumber'] ?? ''} />
    ),
  },
  {
    // RN: pushed with Navigator.push(MaterialPageRoute, rootNavigator: true) in the Dart app.
    name: 'restaurantInfo',
    path: '/restaurant-info/:id',
    build: (s) => (
      <RestaurantInfoScreen restaurantId={s.pathParameters['id'] ?? ''} name={s.uri.queryParameters['name'] ?? ''} />
    ),
  },
  { name: 'wallet', path: RouteNames.wallet, build: () => <WalletScreen /> },
  {
    name: 'webView',
    path: RouteNames.webView,
    build: (s) => {
      const extra = (s.extra ?? {}) as Record<string, any>;
      const title = extra['title']?.toString() ?? s.uri.queryParameters['title'] ?? 'Web View';
      const url = extra['url']?.toString() ?? s.uri.queryParameters['url'] ?? '';
      return <WebViewScreen title={title} url={url} />;
    },
  },
  { name: 'about', path: RouteNames.about, build: () => <CmsPageScreen pageKey="about" fallbackTitle="About Quick Spicy" /> },
  {
    name: 'helpSupport',
    path: RouteNames.helpSupport,
    build: () => <CmsPageScreen pageKey="support" fallbackTitle="Help & Support" />,
  },
  {
    name: 'privacyPolicy',
    path: RouteNames.privacyPolicy,
    build: () => <CmsPageScreen pageKey="privacy" fallbackTitle="Privacy Policy" />,
  },
  {
    name: 'termsConditions',
    path: RouteNames.termsConditions,
    build: () => <CmsPageScreen pageKey="terms" fallbackTitle="Terms & Conditions" />,
  },
  { name: 'editProfile', path: RouteNames.editProfile, build: () => <EditProfileScreen /> },
  {
    name: 'buyAgain',
    path: RouteNames.buyAgain,
    build: (s) => (
      <ProviderScope
        overrides={[
          cartViewModelProvider.overrideWith(
            () => new CartViewModel({ initialItems: s.extra as CartItemModel[], syncEnabled: false }),
          ),
          checkoutViewModelProvider.overrideWith(() => new CheckoutViewModel()),
        ]}
      >
        <CartScreen />
      </ProviderScope>
    ),
  },

  // ---- Bottom-nav shell branches ----
  { name: 'tab_home', path: RouteNames.home, tab: 0, build: () => <HomeScreen /> },
  {
    name: 'tab_search',
    path: RouteNames.search,
    tab: 1,
    build: (s) => {
      // Both spellings are in use by callers.
      const query =
        typeof s.extra === 'string' ? s.extra : (s.uri.queryParameters['q'] ?? s.uri.queryParameters['query']);
      return <SearchScreen initialQuery={query} />;
    },
  },
  { name: 'tab_orders', path: RouteNames.orders, tab: 2, build: () => <OrdersScreen /> },
  { name: 'tab_offers', path: RouteNames.allOffers, tab: 3, build: () => <AllOffersScreen /> },
  { name: 'tab_profile', path: RouteNames.profile, tab: 4, build: (s) => <ProfileRoute state={s} /> },
];

registerRoutes(appRoutes);

/** Renders a route from its navigation params ({ location, extra, __rid }). */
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

  useEffect(() => {
    analytics.logScreenView(def.path);
    const rid = params.__rid;
    return () => _resolveRoute(rid, undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <RouteStateProvider value={state}>{def.build(state)}</RouteStateProvider>;
}

const Stack = createNativeStackNavigator();

export function AppNavigator() {
  return (
    <Stack.Navigator initialRouteName="splash" screenOptions={{ headerShown: false, animation: 'slide_from_right' }}>
      {stackRoutes().map((def) => (
        <Stack.Screen key={def.name} name={def.name}>
          {(props) => <RouteScreen route={props.route} def={def} />}
        </Stack.Screen>
      ))}
      <Stack.Screen name={SHELL} component={MainAppShell} options={{ animation: 'fade' }} />
    </Stack.Navigator>
  );
}
