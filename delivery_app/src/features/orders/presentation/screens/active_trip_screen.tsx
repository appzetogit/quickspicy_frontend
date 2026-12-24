import React, { createContext, useContext, useEffect, useReducer, useRef, useState } from 'react';
import {
  Animated,
  BackHandler,
  FlatList,
  Linking,
  PanResponder,
  type PanResponderGestureState,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  ActivityIndicator,
  useWindowDimensions,
  type LayoutChangeEvent,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import MapView, { Marker, Polyline, PROVIDER_GOOGLE, type LatLng } from 'react-native-maps';
import Svg, { Circle, Path } from 'react-native-svg';
import { Image } from 'expo-image';
import * as Clipboard from 'expo-clipboard';
import ConfettiCannon from 'react-native-confetti-cannon';
import { Text } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { w, h, sp, r, sw } from '../../../../ui/screen_util';
import { router } from '../../../../ui/router';
import { showDialog, showModalBottomSheet, showSnackBar, useOverlayClose } from '../../../../ui/overlay';
import { Colors, withAlpha, lerpColor } from '../../../../presentation/branding/app_colors';
import { useAppTheme } from '../../../../presentation/branding/app_theme';
import { useProviderRef, useWatch, useListen } from '../../../../core/state/riverpod';
import { indianPhone } from '../../../../core/utils/indian_phone';
import type { Result, AppError } from '../../../../core/error/result';
import { HapticService } from '../../../../core/services/haptic_service';
import { locationServiceProvider } from '../../../../core/services/location_service';
import { MapLauncher } from '../../../../core/utils/map_launcher';
import { AppConstants } from '../../../../core/constants/app_constants';
import { MapStyles } from '../../../../core/constants/map_styles';
import { decodePolyline } from '../../../../core/utils/polyline_decoder';
import { roadFactor, straightLineKm } from '../../../../core/utils/geo_distance';
import { AppColors } from '../../../../core/theme/app_colors';
import { showOtpBottomSheet } from '../widgets/otp_bottom_sheet';
import { activeTripVisibilityControllerProvider } from '../../application/active_trip_visibility_controller';
import { ordersControllerProvider } from '../../application/orders_controller';
import { OrdersLoaded, type OrdersState } from '../../application/orders_state';
import { ChatScreen } from '../../../chat/presentation/screens/chat_screen';
import { ChatUnreadBadge, chatUnreadProvider } from '../../../chat/presentation/widgets/chat_unread_badge';
import { chatRepositoryProvider } from '../../../chat/data/chat_repository';
import { approxDriveMins, formatClock, formatEtaMins, type DeliveryOrder } from '../../data/models/delivery_order';
import { ordersRepositoryProvider, type LiveAt } from '../../data/orders_repository';
import { reachMeters } from '../../data/orders_repository';
import { CollectPaymentSheet } from '../widgets/collect_payment_sheet';
import { showOrderProductsSheet } from '../widgets/order_products_sheet';
import { ReassignRequestSheet, reassignRequestedOrdersProvider } from '../widgets/reassign_request_sheet';
import { TripSwitcherBar } from '../widgets/trip_switcher_bar';
import { TripExtraActions } from '../widgets/trip_extra_actions';
import { OrderDeliveredScreen } from './order_delivered_screen';

// ---------------------------------------------------------------------------
// Nested navigator
// ---------------------------------------------------------------------------

/** The trip overlay's own navigator (Flutter `Navigator(key: activeTripNavKey)`). */
export interface ActiveTripNavigatorState {
  /** Pushes [page] over the trip screen; resolves when it is popped. */
  push(page: React.ReactNode): Promise<void>;
  pop(): void;
  canPop(): boolean;
}

/**
 * Full-screen "active trip" map view, stacked over the app by [main.tsx]'s
 * overlay builder whenever there is an active order and the trip hasn't
 * been minimized. Mirrors [IncomingOrderScreen]'s overlay pattern so it
 * works regardless of the current router location, and automatically
 * reappears if the app is relaunched mid-delivery.
 *
 * `activeTripNavKey.currentState?.push(<ChatScreen .../>)` mirrors the Dart
 * GlobalKey<NavigatorState> usage.
 */
export const activeTripNavKey: { currentState: ActiveTripNavigatorState | null } = { currentState: null };

const ActiveTripNavigatorContext = createContext<ActiveTripNavigatorState | null>(null);

/** `Navigator.of(context)` for pages pushed inside the trip overlay (e.g. ChatScreen's back button). */
export function useActiveTripNavigator(): ActiveTripNavigatorState | null {
  return useContext(ActiveTripNavigatorContext);
}

interface PushedPage {
  id: number;
  node: React.ReactNode;
  resolve: () => void;
}

let nextPageId = 1;

export function ActiveTripScreen() {
  const ref = useProviderRef();
  const [pages, setPages] = useState<PushedPage[]>([]);
  const pagesRef = useRef<PushedPage[]>([]);
  pagesRef.current = pages;

  const navRef = useRef<ActiveTripNavigatorState>({
    push: (node) =>
      new Promise<void>((resolve) => {
        setPages((p) => [...p, { id: nextPageId++, node, resolve }]);
      }),
    pop: () => {
      const top = pagesRef.current[pagesRef.current.length - 1];
      if (!top) return;
      setPages((p) => p.filter((x) => x.id !== top.id));
      top.resolve();
    },
    canPop: () => pagesRef.current.length > 0,
  });

  useEffect(() => {
    activeTripNavKey.currentState = navRef.current;
    // PopScope(canPop: false): a back press pops a pushed page, otherwise it
    // minimizes the trip instead of leaving the screen.
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (navRef.current.canPop()) {
        navRef.current.pop();
        return true;
      }
      ref.read(activeTripVisibilityControllerProvider.notifier).hide();
      return true;
    });
    return () => {
      sub.remove();
      if (activeTripNavKey.currentState === navRef.current) activeTripNavKey.currentState = null;
    };
  }, []);

  return (
    <ActiveTripNavigatorContext.Provider value={navRef.current}>
      <View style={StyleSheet.absoluteFill}>
        <ActiveTripScaffold nav={navRef.current} />
        {pages.map((p) => (
          <View key={p.id} style={[StyleSheet.absoluteFill, { backgroundColor: Colors.white }]}>
            {p.node}
          </View>
        ))}
      </View>
    </ActiveTripNavigatorContext.Provider>
  );
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Flutter BoxShadow → iOS shadow + Android elevation. */
function shadow(color: string, alpha: number, blur: number, dy: number): ViewStyle {
  return {
    shadowColor: color,
    shadowOpacity: alpha,
    shadowRadius: blur / 2,
    shadowOffset: { width: 0, height: dy },
    elevation: blur / 2,
  };
}

const EARTH_RADIUS_M = 6378137.0;
const toRad = (d: number) => (d * Math.PI) / 180;

/** Geolocator.distanceBetween (haversine, metres). */
function distanceBetween(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return EARTH_RADIUS_M * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** Geolocator.bearingBetween (initial bearing, degrees -180..180). */
function bearingBetween(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const dLng = toRad(lng2 - lng1);
  const y = Math.sin(dLng) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(dLng);
  return (Math.atan2(y, x) * 180) / Math.PI;
}

/** The fields of a geolocator Position this screen reads. */
interface TripPosition {
  latitude: number;
  longitude: number;
  heading: number;
  headingAccuracy?: number;
  mocked?: boolean;
  receivedAt?: number;
}

let mutedGreyStyle: any[] | undefined;
try {
  mutedGreyStyle = JSON.parse(MapStyles.mutedGrey);
} catch {
  mutedGreyStyle = undefined;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formattedOrderTime(date: Date | null | undefined): string {
  if (date == null) return '—';
  const hr = date.getHours();
  const hour = hr > 12 ? hr - 12 : hr === 0 ? 12 : hr;
  const minute = String(date.getMinutes()).padStart(2, '0');
  const ampm = hr >= 12 ? 'PM' : 'AM';
  return `${String(hour).padStart(2, '0')}:${minute} ${ampm}`;
}

/**
 * "Today" / "Yesterday" / "12 Sep" under the order time. It used to say
 * "Today" for every order, including ones placed before midnight.
 */
function orderDayLabel(date: Date | null | undefined): string {
  if (date == null) return '';
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const days = Math.round((today.getTime() - day.getTime()) / 86400000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return `${date.getDate()} ${MONTHS[date.getMonth()]}`;
}

type TripAction = { label: string; icon: string; action: () => Promise<void> };

/** A position older than this no longer says where the rider is. */
const REACH_FIX_MAX_AGE_MS = 45_000;
/** How often to ask for a new position while the rider stands still. */
const REACH_REFRESH_MS = 10_000;
const FAKE_GPS_MESSAGE = 'Turn off the fake GPS app to continue';

/** Mutable per-screen fields (the Dart State's instance fields). */
interface TripFields {
  routePoints: LatLng[];
  /** Road route restaurant → customer (the delivery leg), drawn during pickup too. */
  legPoints: LatLng[];
  /** Order id the delivery leg was fetched for. */
  legOrderId: string | null;
  routeDestination: LatLng | null;
  /** Road km per straight-line km on the current leg (see roadFactor). */
  roadFactor: number;
  etaMins: number | null;
  routeKey: string | null;
  routeRefreshTimer: ReturnType<typeof setInterval> | null;
  routeFetchInFlight: boolean;
  lastOrder: DeliveryOrder | null;
  // The order this screen last drew; its per-trip state resets on a switch.
  shownOrderId: string | null;
  currentHeading: number;
  previousPos: TripPosition | null;
  streamPos: TripPosition | null;
  isCompleting: boolean;
  isActionLoading: boolean;
  trafficEnabled: boolean;
  isSheetExpanded: boolean;
}

// ---------------------------------------------------------------------------
// Scaffold
// ---------------------------------------------------------------------------

function ActiveTripScaffold({ nav }: { nav: ActiveTripNavigatorState }) {
  const ref = useProviderRef();
  const insets = useSafeAreaInsets();
  const mapRef = useRef<MapView | null>(null);
  const confettiRef = useRef<ConfettiCannon | null>(null);
  const mountedRef = useRef(true);
  const [, rerender] = useReducer((x: number) => x + 1, 0);
  // The store pin's photo has drawn; the marker can stop re-snapshotting.
  const [pinPhotoReady, setPinPhotoReady] = useState(false);
  const locationService = ref.read(locationServiceProvider);

  const s = useRef<TripFields>({
    routePoints: [],
    legPoints: [],
    legOrderId: null,
    routeDestination: null,
    roadFactor: 1,
    etaMins: null,
    routeKey: null,
    routeRefreshTimer: null,
    routeFetchInFlight: false,
    lastOrder: null,
    shownOrderId: null,
    currentHeading: 0.0,
    previousPos: null,
    streamPos: (locationService.lastPosition as TripPosition | null | undefined) ?? null,
    isCompleting: false,
    isActionLoading: false,
    trafficEnabled: false,
    isSheetExpanded: false,
  }).current;

  const setState = (fn: () => void) => {
    fn();
    if (mountedRef.current) rerender();
  };

  // ---- lifecycle -----------------------------------------------------------

  useEffect(() => {
    mountedRef.current = true;
    const positionSub = locationService.positionStream.listen((p: TripPosition) => onPositionUpdate(p));
    return () => {
      mountedRef.current = false;
      if (s.routeRefreshTimer) clearInterval(s.routeRefreshTimer);
      positionSub.cancel();
    };
  }, []);

  // On the way to a stop, keep the position live even when the rider stands
  // still (the stream waits for 15 m of movement), so "Reached" unlocks at the
  // door and locks again when location is switched off.
  useEffect(() => {
    const refresh = () => {
      const phase = s.lastOrder?.currentPhase;
      if (phase !== 'en_route_to_pickup' && phase !== 'en_route_to_delivery') return;
      if (Date.now() - (s.streamPos?.receivedAt ?? 0) < REACH_REFRESH_MS) return;
      // Redraws either way: with no new fix the old one may have just expired.
      void locationService.freshPosition().then(() => setState(() => {}));
    };
    refresh();
    const timer = setInterval(refresh, REACH_REFRESH_MS);
    return () => clearInterval(timer);
  }, []);

  // ---- position / route ------------------------------------------------------

  /**
   * Straight-line km from the rider to the next stop only: the restaurant
   * until pickup, the customer after it. Goes by the order's phase, so it
   * switches at pickup without waiting for the new route. Null with no GPS fix.
   */
  const distanceToDestinationKm = (order: DeliveryOrder): number | null => {
    const pos = locationService.lastPosition as TripPosition | null | undefined;
    const stop = order.activeDestination;
    const to = stop != null ? { latitude: stop.lat, longitude: stop.lng } : s.routeDestination;
    if (pos == null || to == null) return null;
    return straightLineKm(pos, to);
  };

  /** The same distance by road, for display; moves with every GPS fix. */
  const remainingRoadKm = (order: DeliveryOrder): number | null => {
    const km = distanceToDestinationKm(order);
    return km == null ? null : km * s.roadFactor;
  };

  /**
   * Why "Reached" is locked on this leg, or null when the rider may tap it.
   * It unlocks only within [reachMeters] of the restaurant / customer by the
   * live GPS, and the server checks the same position again. A place with no
   * pin is not checked by the server either, so it is not locked here.
   */
  const reachLock = (order: DeliveryOrder): string | null => {
    const phase = order.currentPhase;
    if (phase !== 'en_route_to_pickup' && phase !== 'en_route_to_delivery') return null;
    const dest = phase === 'en_route_to_pickup' ? order.store.location : order.deliveryAddress.location;
    if (dest == null) return null;
    const pos = s.streamPos;
    if (pos == null || Date.now() - (pos.receivedAt ?? 0) > REACH_FIX_MAX_AGE_MS) return 'Waiting for your GPS location…';
    if (pos.mocked) return FAKE_GPS_MESSAGE;
    const m = distanceBetween(pos.latitude, pos.longitude, dest.lat, dest.lng);
    const limit = phase === 'en_route_to_pickup' ? reachMeters.restaurant : reachMeters.customer;
    return m > limit ? `You are ${Math.round(m)} m away · unlocks within ${limit} m` : null;
  };

  /**
   * The "Reached" tap: takes the position at this moment, not the last one
   * seen, refuses a fake one and sends it for the server to check.
   */
  async function reach(send: (at: LiveAt) => Promise<Result<DeliveryOrder, AppError>>): Promise<void> {
    if (s.isActionLoading) return;
    setState(() => (s.isActionLoading = true));
    const pos = await locationService.freshPosition();
    setState(() => (s.isActionLoading = false));
    if (pos == null) {
      showSnack('Could not get your location. Turn on GPS and try again.');
      return;
    }
    if (pos.mocked) {
      showSnack(FAKE_GPS_MESSAGE);
      return;
    }
    await runAction(() => send({ lat: pos.latitude, lng: pos.longitude }));
  }

  /**
   * Arrival clock time, or `—` while the route call has not answered. The
   * fallback used to be a flat 15 minutes, which read as a real ETA.
   */
  const formattedEstimatedArrival = (order: DeliveryOrder): string => {
    const eta = legEta(order);
    if (eta == null) return '—';
    const clock = formatClock(new Date(Date.now() + eta.mins * 60000));
    return eta.approx ? `~${clock}` : clock;
  };

  /**
   * Minutes to the current stop. Once the food is on board: the server's
   * delivery ETA (estimatedDeliveryAt / etaMinutes) — the same figure the
   * customer, the offer card and Order Details show. Otherwise the routed
   * figure; else the straight-line distance at city speed, marked "~". Null
   * only with no route, no ETA and no GPS fix.
   */
  const legEta = (order: DeliveryOrder): { mins: number; approx: boolean } | null => {
    const serverEta = order.isPickupPhase ? null : order.eta;
    if (serverEta != null && !serverEta.approx) return serverEta;
    if (s.etaMins != null) return { mins: Math.round(s.etaMins), approx: false };
    if (serverEta != null) return serverEta;
    const km = distanceToDestinationKm(order);
    return km == null ? null : { mins: approxDriveMins(km), approx: true };
  };

  const legEtaText = (order: DeliveryOrder): string => {
    const eta = legEta(order);
    return eta == null ? '—' : formatEtaMins(eta.mins, eta.approx);
  };

  function onPositionUpdate(position: TripPosition) {
    s.streamPos = position;
    if (s.routePoints.length === 0 && !s.routeFetchInFlight && s.lastOrder != null) {
      void fetchRoute(s.lastOrder, targetFor(s.lastOrder));
    }

    const hasDeviceHeading = (position.headingAccuracy ?? -1) >= 0 && position.heading >= 0;
    let nextHeading: number | null = null;
    if (hasDeviceHeading) {
      nextHeading = position.heading;
    } else if (s.previousPos != null) {
      const distance = distanceBetween(
        s.previousPos.latitude,
        s.previousPos.longitude,
        position.latitude,
        position.longitude,
      );
      if (distance > 1.5) {
        nextHeading = bearingBetween(
          s.previousPos.latitude,
          s.previousPos.longitude,
          position.latitude,
          position.longitude,
        );
      }
    }
    if (nextHeading != null) s.currentHeading = nextHeading;
    s.previousPos = position;
    // StreamBuilder: the map redraws on every fix.
    if (mountedRef.current) rerender();
  }

  /**
   * The restaurant → customer road route, fetched once per order. Uses the
   * same `/orders/:id/route` call with the restaurant as the origin, so the
   * whole trip (rider → restaurant → customer) is visible from accept on.
   */
  async function fetchDeliveryLeg(order: DeliveryOrder): Promise<void> {
    if (s.legOrderId === order.id) return;
    const from = order.store.location;
    if (from == null || order.deliveryAddress.location == null) return;
    s.legOrderId = order.id;
    const result: Result<Record<string, any>, AppError> = await ref
      .read(ordersRepositoryProvider)
      .getRoute(order.id, { lat: from.lat, lng: from.lng, target: 'customer' });
    if (!mountedRef.current || s.legOrderId !== order.id) return;
    result.when({
      success: (data: Record<string, any>) => {
        const encoded = data['polyline'] as string | null | undefined;
        const points = encoded != null && encoded.length > 0 ? decodePolyline(encoded) : [];
        if (points.length === 0) console.log('[trip-route] delivery leg returned no polyline');
        setState(() => (s.legPoints = points));
      },
      failure: (e: AppError) => {
        console.log(`[trip-route] delivery leg fetch failed: ${e.message}`);
        s.legOrderId = null; // retried on the next route refresh
      },
    });
  }

  function maybeFetchRoute(order: DeliveryOrder) {
    s.lastOrder = order;
    void fetchDeliveryLeg(order);
    const target = targetFor(order);
    const key = `${order.id}::${target}`;
    if (key === s.routeKey) return;
    s.routeKey = key;
    // A new leg (or order): the last one's route says nothing about this one.
    s.roadFactor = 1;
    s.routeDestination = null;
    s.etaMins = null;
    void fetchRoute(order, target);

    if (s.routeRefreshTimer) clearInterval(s.routeRefreshTimer);
    s.routeRefreshTimer = setInterval(() => {
      const ordersState = ref.read(ordersControllerProvider);
      if (ordersState instanceof OrdersLoaded && ordersState.hasActiveOrder) {
        void fetchRoute(ordersState.currentOrder!, target);
      }
    }, 30000);
  }

  function targetFor(order: DeliveryOrder): string {
    const navigateToStore = order.currentPhase === 'en_route_to_pickup' || order.currentPhase === 'at_pickup';
    return navigateToStore ? 'restaurant' : 'customer';
  }

  async function fetchRoute(order: DeliveryOrder, target: string): Promise<void> {
    const pos = locationService.lastPosition as TripPosition | null | undefined;
    if (pos == null || s.routeFetchInFlight) return;
    // `grep '\[trip-route\]'`. Every way this can fail — no GPS fix, a route
    // call that errors, a 200 carrying an empty polyline — used to look the
    // same from the outside: a map with no line on it. The empty-polyline case
    // is the one that actually happened, and it was a backend config gap, not
    // anything this screen did.
    const log = (m: string) => console.log(`[trip-route] ${m}`);
    s.routeFetchInFlight = true;
    const result: Result<Record<string, any>, AppError> = await ref
      .read(ordersRepositoryProvider)
      .getRoute(order.id, { lat: pos.latitude, lng: pos.longitude, target });
    s.routeFetchInFlight = false;
    if (!mountedRef.current) return;
    // The rider switched trips (or the phase moved on) while this was in
    // flight, and the fetch for the new route was skipped as "in flight". This
    // answer is for a route no longer on screen; fetch the one that is.
    if (s.routeKey !== `${order.id}::${target}`) {
      const latest = s.lastOrder;
      if (latest != null) void fetchRoute(latest, targetFor(latest));
      return;
    }
    result.when({
      success: (data: Record<string, any>) => {
        const encoded = data['polyline'] as string | null | undefined;
        const points: LatLng[] = encoded != null && encoded.length > 0 ? decodePolyline(encoded) : [];
        if (points.length === 0) {
          log(
            `target=${target} returned no polyline (origin=${JSON.stringify(data['origin'])}, ` +
              `destination=${JSON.stringify(data['destination'])})`,
          );
        } else {
          log(`target=${target} ${points.length} points, ` + `${data['distanceKm']} km, ${data['durationMins']} min`);
        }
        const destLoc = target === 'restaurant' ? order.store.location : order.deliveryAddress.location;
        const destination: LatLng | null =
          destLoc != null
            ? { latitude: destLoc.lat, longitude: destLoc.lng }
            : points.length > 0
              ? points[points.length - 1]
              : null;
        setState(() => {
          s.routePoints = points;
          s.routeDestination = destination;
          s.roadFactor = destination == null ? 1 : roadFactor(data['distanceKm'], straightLineKm(pos, destination));
          const d = data['durationMins'];
          s.etaMins = typeof d === 'number' ? d : null;
        });
        if (destination != null && mapRef.current != null) {
          mapRef.current.fitToCoordinates([{ latitude: pos.latitude, longitude: pos.longitude }, destination], {
            edgePadding: { top: 80, right: 80, bottom: 80, left: 80 },
            animated: true,
          });
        }
      },
      failure: (e: AppError) => log(`target=${target} fetch failed: ${e.message}`),
    });
  }

  // ---- actions ---------------------------------------------------------------

  // App-global, so shown even if the trip screen has gone (e.g. 403 "Accept
  // this order before starting the trip", drop-OTP "N attempts left").
  const showSnack = (message: string) => {
    showSnackBar({ message });
  };

  async function runAction(call: () => Promise<Result<DeliveryOrder, AppError>>): Promise<void> {
    if (s.isActionLoading) return;
    setState(() => (s.isActionLoading = true));
    const result = await call();
    if (mountedRef.current) setState(() => (s.isActionLoading = false));
    result.when({ success: () => {}, failure: (error: AppError) => showSnack(error.message) });
  }

  function actionFor(order: DeliveryOrder): TripAction | null {
    const controller = ref.read(ordersControllerProvider.notifier);
    switch (order.currentPhase) {
      case 'en_route_to_pickup':
        return {
          label: 'Reached Restaurant',
          icon: 'storefront_outlined',
          action: () => reach((at) => controller.reachedPickup(order.id, at)),
        };
      case 'at_pickup':
        return { label: 'Confirm Pickup', icon: 'check_circle_outline', action: () => confirmPickup(order) };
      case 'en_route_to_delivery':
        return {
          label: 'Reached Customer',
          icon: 'flag_outlined',
          action: () => reach((at) => controller.reachedDrop(order.id, at)),
        };
      case 'at_drop':
        if (order.dropOtpRequired && !order.dropOtpVerified) {
          return { label: 'Verify OTP', icon: 'verified_user_outlined', action: () => promptDropOtp(order) };
        }
        if (!order.isPaid) {
          return { label: 'Collect payment', icon: 'payments_outlined', action: () => showCollectPaymentSheet(order) };
        }
        return { label: 'Complete delivery', icon: 'done_all_rounded', action: () => completeDelivery(order) };
      default:
        return null;
    }
  }

  async function confirmPickup(order: DeliveryOrder): Promise<void> {
    // The server refuses a pickup until the restaurant has accepted the order;
    // say so up front rather than after the checklist.
    if (order.orderStatus === 'created' || order.orderStatus === 'pending_payment') {
      showSnack('Waiting for the restaurant to accept this order. You can pick up once it does.');
      return;
    }
    const confirmed = await showOrderProductsSheet({ order, checklist: true });
    if (confirmed !== true) return;
    await runAction(() => ref.read(ordersControllerProvider.notifier).confirmPickup(order.id));
  }

  /**
   * After a delivery completes: whether the rider still carries another
   * order (the controller has already put it on screen).
   */
  function hasOtherOpenTrips(): boolean {
    const ordersState = ref.read(ordersControllerProvider);
    return ordersState instanceof OrdersLoaded && ordersState.hasActiveOrder;
  }

  async function completeDelivery(order: DeliveryOrder): Promise<void> {
    if (s.isCompleting) return;
    setState(() => (s.isCompleting = true));

    confettiRef.current?.start();
    await new Promise((res) => setTimeout(res, 2000));

    if (!mountedRef.current) return;
    const result = await ref.read(ordersControllerProvider.notifier).completeOrder(order.id);
    result.when({
      success: () => {
        // Still carrying other orders: the trip screen has already moved on
        // to the next one, and that is where the rider needs to be.
        if (hasOtherOpenTrips()) return;
        ref.read(activeTripVisibilityControllerProvider.notifier).show();
        if (mountedRef.current) {
          ref.read(activeTripVisibilityControllerProvider.notifier).hide();
          router.go('/order-delivered', order);
        }
      },
      failure: (error: AppError) => {
        showSnack(error.message);
        if (mountedRef.current) setState(() => (s.isCompleting = false));
      },
    });
  }

  async function promptDropOtp(order: DeliveryOrder): Promise<void> {
    const controller = ref.read(ordersControllerProvider.notifier);
    const otp = await showOtpBottomSheet({ customerName: order.customerName });
    if (otp == null || otp.length !== 4) return;
    const result = await controller.verifyDropOtp(order.id, otp);
    result.when<void | Promise<void>>({
      success: async (updatedOrder: DeliveryOrder) => {
        if (!updatedOrder.isPaid) {
          if (mountedRef.current) await showCollectPaymentSheet(updatedOrder);
          return;
        }
        if (s.isCompleting) return;
        setState(() => (s.isCompleting = true));

        confettiRef.current?.start();
        await new Promise((res) => setTimeout(res, 2000));

        if (mountedRef.current) {
          const completeResult = await ref.read(ordersControllerProvider.notifier).completeOrder(order.id);
          completeResult.when({
            success: () => {
              if (hasOtherOpenTrips()) return;
              ref.read(activeTripVisibilityControllerProvider.notifier).hide();
              router.go('/main');
            },
            failure: (error: AppError) => {
              showSnack(error.message);
              if (mountedRef.current) setState(() => (s.isCompleting = false));
            },
          });
        }
      },
      failure: (error: AppError) => showSnack(error.message),
    });
  }

  async function showCollectPaymentSheet(order: DeliveryOrder): Promise<void> {
    const collected = await showModalBottomSheet<boolean>({
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: () => <CollectPaymentSheet order={order} />,
    });
    if (collected === true && mountedRef.current) {
      await completeDelivery(order);
    }
  }

  async function showReassignSheet(order: DeliveryOrder): Promise<void> {
    const sent = await showModalBottomSheet<boolean>({
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: () => <ReassignRequestSheet order={order} />,
    });
    if (sent === true && mountedRef.current) {
      showSnack('Request sent. Keep going until the admin reassigns the order.');
    }
  }

  /**
   * An order has two threads for the rider: the customer and the restaurant.
   * The unread badge counts both, so the button asks which one — it used to
   * open the customer thread only, and restaurant messages were unreachable.
   */
  async function openChat(order: DeliveryOrder) {
    const peer = await showModalBottomSheet<'USER' | 'RESTAURANT'>({
      backgroundColor: Colors.white,
      borderRadius: r(20),
      builder: (close) => <ChatPeerSheet order={order} onPick={close} />,
    });
    if (peer == null || !mountedRef.current) return;
    // Back from the chat, the count drops to what is still unread.
    const recount = () => ref.invalidate(chatUnreadProvider(order.id));
    const isStore = peer === 'RESTAURANT';
    void nav
      .push(
        <ChatScreen
          peerRole={peer}
          peerId={isStore ? null : order.customerId}
          orderId={order.id}
          title={
            isStore
              ? order.store.name.length > 0
                ? order.store.name
                : 'Restaurant'
              : order.customerName.length > 0
                ? order.customerName
                : 'Customer'
          }
          subtitle={`Order #${order.orderCode}`}
        />,
      )
      .then(() => recount());
  }

  function openRestaurantGallery(order: DeliveryOrder) {
    const images = order.store.allImages;
    if (images.length === 0) return;
    void showDialog({
      barrierColor: Colors.black87,
      useDefaultContainer: false,
      builder: () => <RestaurantGalleryViewer images={images} restaurantName={order.store.name} />,
    });
  }

  async function dial(phone: string): Promise<void> {
    if (phone.length === 0) return;
    const uri = `tel:${indianPhone(phone)}`;
    if (await Linking.canOpenURL(uri)) {
      await Linking.openURL(uri);
    }
  }

  const hide = () => ref.read(activeTripVisibilityControllerProvider.notifier).hide();

  // ---- build -----------------------------------------------------------------

  const ordersState = useWatch(ordersControllerProvider);
  const reassignRequested = useWatch(reassignRequestedOrdersProvider);

  useListen(ordersControllerProvider, (_previous: OrdersState | undefined, next: OrdersState) => {
    if (next instanceof OrdersLoaded && next.hasActiveOrder) {
      maybeFetchRoute(next.currentOrder!);
    }
  });

  const currentOrder = ordersState instanceof OrdersLoaded && ordersState.hasActiveOrder ? ordersState.currentOrder : null;

  // addPostFrameCallback((_) => _maybeFetchRoute(order)) on every build.
  useEffect(() => {
    if (currentOrder != null) maybeFetchRoute(currentOrder);
  });

  if (!(ordersState instanceof OrdersLoaded) || !ordersState.hasActiveOrder || currentOrder == null) {
    return null;
  }
  const order = currentOrder;

  // Another of the rider's orders came on screen (a switch, or the one shown
  // was delivered): nothing drawn for the previous one carries over.
  if (s.shownOrderId !== order.id) {
    if (s.shownOrderId != null) {
      s.isCompleting = false;
      s.isActionLoading = false;
      s.routePoints = [];
      s.routeDestination = null;
      s.etaMins = null;
      s.legPoints = [];
      s.legOrderId = null;
    }
    s.shownOrderId = order.id;
  }

  // Which screen _buildPhaseScreen picks: the delivered screen only when the
  // phase is neither at_pickup nor en_route_to_delivery.
  const isDeliveredScreen =
    order.currentPhase !== 'at_pickup' &&
    order.currentPhase !== 'en_route_to_delivery' &&
    (order.currentPhase === 'delivered' || order.orderStatus === 'delivered');
  // Carrying several orders: the switcher sits above whichever screen the
  // shown order is on, and that screen gives up the status-bar inset to it.
  // The tree keeps the same shape either way, so the map underneath is not
  // rebuilt from scratch when a second order is accepted.
  const showSwitcher = ordersState.activeOrders.length > 1 && !isDeliveredScreen;
  const topInset = showSwitcher ? 0 : insets.top;

  // ---- reusable pieces ---------------------------------------------------------

  /**
   * The overlays that sit on top of the map — a distance/ETA readout and the
   * map controls. Both used to be opaque white cards big enough to hide a
   * quarter of the route between them, so they are compact and translucent:
   * the rider can read them and still see what is underneath.
   */
  const mapInfoPill = (distance: string, eta: string) => (
    <View
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          alignSelf: 'flex-start',
          paddingHorizontal: w(11),
          paddingVertical: h(7),
          backgroundColor: withAlpha(Colors.white, 0.88),
          borderRadius: r(20),
        },
        shadow(Colors.black, 0.08, 8, 2),
      ]}
    >
      <Icon name="near_me_rounded" color={AppColors.primaryDark} size={sp(14)} />
      <View style={{ width: w(5) }} />
      <Text style={{ fontWeight: '800', fontSize: sp(12), color: Colors.black87 }}>{distance}</Text>
      <View style={{ width: w(1), height: h(11), marginHorizontal: w(8), backgroundColor: Colors.grey300 }} />
      <Icon name="schedule_rounded" color={Colors.grey600} size={sp(13)} />
      <View style={{ width: w(5) }} />
      <Text style={{ fontWeight: '800', fontSize: sp(12), color: Colors.black87 }}>{eta}</Text>
    </View>
  );

  /**
   * Icon-only so it stays out of the way. [label] is the tooltip, which is
   * also what a screen reader announces — dropping the printed caption must
   * not drop the name.
   */
  const mapControlButton = ({
    icon,
    label,
    onTap,
    active = false,
  }: {
    icon: string;
    label: string;
    onTap: () => void;
    active?: boolean;
  }) => (
    // RN: no Material tooltip; the label is the accessibility label.
    <Pressable onPress={onTap} accessibilityRole="button" accessibilityLabel={label}>
      <View
        style={[
          {
            width: r(38),
            height: r(38),
            borderRadius: r(19),
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: withAlpha(Colors.white, 0.88),
          },
          shadow(Colors.black, 0.08, 8, 2),
        ]}
      >
        <Icon name={icon} color={active ? AppColors.primaryDark : Colors.black87} size={sp(19)} />
      </View>
    </Pressable>
  );

  const backButton = (bordered: boolean) => (
    <Pressable
      onPress={() => {
        HapticService.light();
        hide();
      }}
    >
      <View
        style={[
          {
            width: r(40),
            height: r(40),
            borderRadius: r(20),
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: Colors.white,
          },
          bordered ? { borderWidth: 1, borderColor: Colors.grey200 } : null,
          bordered ? shadow(Colors.black, 0.06, 8, 2) : shadow(Colors.black, 0.08, 10, 2),
        ]}
      >
        <Icon name="arrow_back" color={Colors.black87} size={sp(20)} />
      </View>
    </Pressable>
  );

  const headerCircleAction = (icon: string, iconSize: number, label: string, onTap: () => void) => (
    <Pressable onPress={onTap} style={{ alignItems: 'center' }}>
      <View
        style={[
          {
            width: r(40),
            height: r(40),
            borderRadius: r(20),
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: Colors.white,
            borderWidth: 1,
            borderColor: Colors.grey200,
          },
          shadow(Colors.black, 0.06, 8, 2),
        ]}
      >
        <Icon name={icon} color={AppColors.primaryDark} size={iconSize} />
      </View>
      <View style={{ height: h(3) }} />
      <Text style={{ fontSize: sp(11), color: Colors.grey700, fontWeight: '500' }}>{label}</Text>
    </Pressable>
  );

  const headerRow = (title: string, subtitle: string, subtitleSize: number, bordered: boolean, callPhone: string) => (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      {backButton(bordered)}
      <View style={{ width: w(12) }} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontWeight: '800', fontSize: sp(18), color: Colors.black87, lineHeight: sp(18) * 1.1 }}>
          {title}
        </Text>
        <View style={{ height: h(2) }} />
        <Text style={{ fontSize: sp(subtitleSize), color: Colors.grey600 }}>{subtitle}</Text>
      </View>
      {headerCircleAction('call_outlined', sp(19), 'Call', () => void dial(callPhone))}
      <View style={{ width: w(12) }} />
      <ChatUnreadBadge
        orderId={order.id}
        child={headerCircleAction('chat_bubble_outline_rounded', sp(18), 'Chat', () => openChat(order))}
      />
    </View>
  );

  /**
   * Low-emphasis "ask admin to reassign" link, shown only while the order is
   * accepted but not yet picked up and no request was sent for it already.
   * Deliberately placed below the main action so it is not hit by mistake.
   */
  const buildReassignLink = () => {
    if (!order.canRequestReassignment || reassignRequested.has(order.id)) {
      return null;
    }
    return (
      <View style={{ paddingTop: h(18), alignItems: 'center' }}>
        <Pressable
          disabled={s.isActionLoading}
          onPress={() => {
            HapticService.light();
            void showReassignSheet(order);
          }}
          style={{ flexDirection: 'row', alignItems: 'center', minHeight: 40, paddingLeft: 12, paddingRight: 16 }}
        >
          <Icon name="swap_horiz_rounded" color={Colors.grey600} size={sp(16)} />
          <View style={{ width: 8 }} />
          <Text
            style={{
              fontSize: sp(12),
              fontWeight: '600',
              color: Colors.grey600,
              textDecorationLine: 'underline',
              textDecorationColor: Colors.grey400,
            }}
          >
            Can't do this order? Ask admin to reassign
          </Text>
        </Pressable>
      </View>
    );
  };

  const buildStoreAvatar = (photoUrl: string | null | undefined) => {
    if (photoUrl != null && photoUrl.length > 0) {
      const resolved = AppConstants.resolveMediaUrl(photoUrl);
      if (resolved.length > 0) {
        return <StoreAvatarImage uri={resolved} />;
      }
    }
    return <DefaultGoldenAvatar />;
  };

  const viewDetailsButton = () => (
    <Pressable
      onPress={() => {
        HapticService.light();
        void showOrderProductsSheet({ order });
      }}
      style={{
        borderWidth: 1,
        borderColor: AppColors.primaryDark,
        borderRadius: r(10),
        paddingHorizontal: w(10),
        paddingVertical: h(6),
      }}
    >
      <Text style={{ color: AppColors.primaryDark, fontWeight: '700', fontSize: sp(11) }}>View Details</Text>
    </Pressable>
  );

  const pill = (text: string) => (
    <View
      style={{
        alignSelf: 'flex-start',
        paddingHorizontal: w(8),
        paddingVertical: h(3),
        backgroundColor: AppColors.primaryLight,
        borderRadius: r(4),
      }}
    >
      <Text style={{ color: AppColors.primaryDark, fontWeight: '800', fontSize: sp(9), letterSpacing: 0.5 }}>
        {text}
      </Text>
    </View>
  );

  const circleIcon = (icon: string, pad: number, size: number) => (
    <View
      style={{
        padding: pad,
        borderRadius: 999,
        backgroundColor: AppColors.primaryLight,
        alignSelf: 'flex-start',
      }}
    >
      <Icon name={icon} color={AppColors.primaryDark} size={size} />
    </View>
  );

  const summaryCard = (
    cardStyle: ViewStyle,
    icon: string,
    label: string,
    value: string,
    sub: string,
    opts: { fit?: boolean; extra?: React.ReactNode } = {},
  ) => (
    <View style={[{ flex: 1, padding: r(10), borderRadius: r(14) }, cardStyle]}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        {circleIcon(icon, r(4), sp(12))}
        <View style={{ width: w(4) }} />
        <Text style={{ fontSize: sp(10), color: Colors.grey600 }}>{label}</Text>
      </View>
      <View style={{ height: h(6) }} />
      {opts.fit ? (
        // Shrinks to fit rather than cutting the id short.
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          style={{ fontWeight: '800', fontSize: sp(13), color: Colors.black87 }}
        >
          {value}
        </Text>
      ) : (
        <Text numberOfLines={1} style={{ fontWeight: '800', fontSize: sp(13), color: Colors.black87 }}>
          {value}
        </Text>
      )}
      {opts.extra}
      <View style={{ height: h(2) }} />
      <Text style={{ fontSize: sp(10), color: Colors.grey500 }}>{sub}</Text>
    </View>
  );

  // Mounted only while a delivery completes: idle, the cannon leaves its
  // pieces parked at the bottom of the screen (the coloured blob under
  // "Running late").
  const confetti = !s.isCompleting ? null : (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <ConfettiCannon
        ref={confettiRef}
        count={25}
        origin={{ x: sw() / 2, y: 0 }}
        autoStart
        fadeOut
        // ConfettiController(duration: 2s), gravity 0.2 → slow fall.
        explosionSpeed={350}
        fallSpeed={2000}
      />
    </View>
  );

  // ---- map ------------------------------------------------------------------------

  const buildMap = () => {
    const pos = s.streamPos;
    // Rider fix first, then the order's own destination, then the store's
    // coordinates. The last resort used to be a fixed Mumbai point
    // (19.1136, 72.8697), which put a rider anywhere else on the map in
    // the wrong city until their first GPS fix landed.
    const storeLocation = order.store.location;
    const dropLocation = order.deliveryAddress.location;
    const initialTarget: LatLng | null =
      pos != null
        ? { latitude: pos.latitude, longitude: pos.longitude }
        : (s.routeDestination ??
          (storeLocation != null
            ? { latitude: storeLocation.lat, longitude: storeLocation.lng }
            : dropLocation != null
              ? { latitude: dropLocation.lat, longitude: dropLocation.lng }
              : null));
    const isPickupPhase = targetFor(order) === 'restaurant';
    const hasGalleryImages = order.store.allImages.length > 0;

    // Nothing real to centre on yet: say so rather than open the map on
    // an arbitrary city.
    if (initialTarget == null) return <AwaitingLocationMap />;

    return (
      <MapView
        ref={mapRef}
        style={StyleSheet.absoluteFill}
        provider={PROVIDER_GOOGLE}
        initialCamera={{ center: initialTarget, zoom: 15, heading: 0, pitch: 0 }}
        // Pickup and drop a few metres apart would zoom past the street level
        // into blank grey blocks.
        maxZoomLevel={18}
        showsTraffic={s.trafficEnabled}
        showsUserLocation={false}
        showsMyLocationButton={false}
        zoomControlEnabled={false}
        showsCompass={false}
        toolbarEnabled={false}
        customMapStyle={mutedGreyStyle}
      >
        {s.routeDestination != null ? (
          <Marker
            identifier="trip_destination"
            coordinate={s.routeDestination}
            // A remote photo draws after the first snapshot of the marker view.
            tracksViewChanges={isPickupPhase && order.store.displayImage != null && !pinPhotoReady}
            anchor={{ x: 0.5, y: 1 }}
            onPress={
              isPickupPhase && hasGalleryImages
                ? () => {
                    HapticService.light();
                    openRestaurantGallery(order);
                  }
                : undefined
            }
          >
            <CutleryMarker photo={isPickupPhase ? order.store.displayImage : null} onPhotoLoaded={() => setPinPhotoReady(true)} />
          </Marker>
        ) : null}
        {pos != null ? (
          <Marker
            identifier="delivery_partner"
            coordinate={{ latitude: pos.latitude, longitude: pos.longitude }}
            anchor={{ x: 0.5, y: 0.5 }}
            rotation={s.currentHeading}
            flat
          >
            <RiderNavigationMarker />
          </Marker>
        ) : null}
        {/* Delivery leg (restaurant → customer): shown while heading to the
            restaurant, lighter so the leg being ridden now stands out. Once
            picked up, the live rider → customer route below replaces it. */}
        {isPickupPhase && s.legPoints.length > 1 ? (
          <Polyline
            coordinates={s.legPoints}
            strokeColor={withAlpha(AppColors.primary, 0.45)}
            strokeWidth={5}
            lineDashPattern={[12, 8]}
            zIndex={1}
          />
        ) : null}
        {isPickupPhase && s.legPoints.length > 1 && dropLocation != null ? (
          <Marker
            identifier="trip_customer"
            coordinate={{ latitude: dropLocation.lat, longitude: dropLocation.lng }}
            anchor={{ x: 0.5, y: 0.5 }}
          >
            <View
              style={{
                width: 16,
                height: 16,
                borderRadius: 8,
                backgroundColor: AppColors.primary,
                borderWidth: 3,
                borderColor: Colors.white,
              }}
            />
          </Marker>
        ) : null}
        {/* Live leg: white casing under a brand-colour line so the road route
            reads clearly over the muted map style (and the traffic layer). */}
        {s.routePoints.length > 1 ? (
          <Polyline coordinates={s.routePoints} strokeColor={Colors.white} strokeWidth={9} zIndex={2} />
        ) : null}
        {s.routePoints.length > 1 ? (
          <Polyline coordinates={s.routePoints} strokeColor={AppColors.primary} strokeWidth={5} zIndex={3} />
        ) : null}
      </MapView>
    );
  };

  // ---- phase screens ------------------------------------------------------------

  const buildBottomCard = (isPickupPhase: boolean, sheet: SheetScrollProps) => {
    const action = actionFor(order);
    const lock = reachLock(order);
    const name = isPickupPhase
      ? order.store.name.length > 0
        ? order.store.name
        : 'Pickup store'
      : order.customerName;
    const address = isPickupPhase
      ? order.store.address.length > 0
        ? order.store.address
        : 'Address not provided'
      : order.deliveryAddress.fullAddress;
    const destLat = isPickupPhase ? order.store.location?.lat : order.deliveryAddress.location?.lat;
    const destLng = isPickupPhase ? order.store.location?.lng : order.deliveryAddress.location?.lng;

    const itemCount = order.items.reduce((sum, i) => sum + i.quantity, 0);
    const greyCard: ViewStyle = { backgroundColor: '#F8F9FA' };
    const outlinedTile: ViewStyle = {
      paddingHorizontal: w(10),
      paddingVertical: h(10),
      backgroundColor: Colors.white,
      borderRadius: r(14),
      borderWidth: 1,
      borderColor: Colors.grey200,
      alignItems: 'center',
      ...shadow(Colors.black, 0.04, 6, 2),
    };

    return (
      <SheetCard>
        <ScrollView
          {...sheet}
          contentContainerStyle={{
            paddingLeft: w(16),
            paddingTop: h(10),
            paddingRight: w(16),
            paddingBottom: h(16) + insets.bottom,
          }}
        >
          {/* Top Drag Handle Bar */}
          <View style={{ alignItems: 'center' }}>
            <View style={{ width: w(38), height: h(4), backgroundColor: Colors.grey300, borderRadius: r(2) }} />
          </View>
          <View style={{ height: h(14) }} />

          {/* 1. Restaurant / Customer Profile Header */}
          <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
            {buildStoreAvatar(isPickupPhase ? order.store.displayImage : order.customerPhoto)}
            <View style={{ width: w(12) }} />
            <View style={{ flex: 1 }}>
              {pill(isPickupPhase ? 'PICKUP FROM' : 'DELIVER TO')}
              <View style={{ height: h(4) }} />
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Text
                  numberOfLines={1}
                  style={{ flexShrink: 1, fontWeight: '800', fontSize: sp(16), color: Colors.black87 }}
                >
                  {name}
                </Text>
                <View style={{ width: w(4) }} />
                <Icon name="verified_rounded" color={AppColors.primaryDark} size={sp(16)} />
              </View>
              <View style={{ height: h(2) }} />
              <Text
                numberOfLines={2}
                style={{ fontSize: sp(12), color: Colors.grey600, lineHeight: sp(12) * 1.2 }}
              >
                {address}
              </Text>
            </View>
            <View style={{ width: w(8) }} />
            {viewDetailsButton()}
          </View>
          <View style={{ height: h(16) }} />

          {/* 2. Order Summary 3-Grid Cards Row */}
          <View style={{ flexDirection: 'row' }}>
            {summaryCard(
              greyCard,
              'shopping_bag_outlined',
              'Order ID',
              order.orderCode.length > 0 ? `#${order.orderCode}` : '—',
              // The Dart showed a made-up "2 Items" when the count was 0.
              `${itemCount} Items`,
              {
                fit: true,
                extra: order.isQuickDelivery ? (
                  <>
                    <View style={{ height: h(3) }} />
                    <View
                      style={{
                        alignSelf: 'flex-start',
                        paddingHorizontal: w(6),
                        paddingVertical: h(2),
                        backgroundColor: '#FFF3E0',
                        borderRadius: 5,
                        borderWidth: 1,
                        borderColor: '#F57C00',
                      }}
                    >
                      <Text style={{ fontSize: sp(9.5), fontWeight: '900', color: '#E65100' }}>⚡ QUICK</Text>
                    </View>
                  </>
                ) : null,
              },
            )}
            <View style={{ width: w(8) }} />
            {summaryCard(
              greyCard,
              'access_time_rounded',
              'Order Time',
              formattedOrderTime(order.placedAt),
              orderDayLabel(order.placedAt),
            )}
            <View style={{ width: w(8) }} />
            {summaryCard(
              greyCard,
              'bookmark_outline_rounded',
              'Payment',
              order.isPaid ? 'Prepaid' : 'COD',
              order.isPaid ? 'Online' : 'Cash',
            )}
          </View>
          <View style={{ height: h(14) }} />

          {/* 4. Action Buttons Row (Call Restaurant / Customer, Message, CTA) */}
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Pressable onPress={() => void dial(isPickupPhase ? (order.store.phone ?? '') : order.customerPhone)}>
              <View style={outlinedTile}>
                {circleIcon('phone_outlined', r(6), sp(16))}
                <View style={{ height: h(4) }} />
                <Text style={{ fontWeight: '700', fontSize: sp(10), color: Colors.black87 }}>
                  {isPickupPhase ? 'Call Restaurant' : 'Call Customer'}
                </Text>
              </View>
            </Pressable>
            <View style={{ width: w(8) }} />
            <ChatUnreadBadge
              orderId={order.id}
              child={
                <Pressable onPress={() => openChat(order)}>
                  <View style={[outlinedTile, { paddingHorizontal: w(12) }]}>
                    {circleIcon('chat_bubble_outline_rounded', r(6), sp(16))}
                    <View style={{ height: h(4) }} />
                    <Text style={{ fontWeight: '700', fontSize: sp(10), color: Colors.black87 }}>Message</Text>
                  </View>
                </Pressable>
              }
            />
            <View style={{ width: w(8) }} />
            <Pressable
              style={{ flex: 1 }}
              disabled={s.isActionLoading || lock != null}
              onPress={() => {
                HapticService.light();
                void action?.action();
              }}
            >
              <View
                style={[
                  {
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingHorizontal: w(14),
                    paddingVertical: h(10),
                    backgroundColor: lock != null ? Colors.grey500 : AppColors.primaryDark,
                    borderRadius: r(14),
                  },
                  lock != null ? null : shadow(AppColors.primaryDark, 0.3, 10, 4),
                ]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: '800', fontSize: sp(14), color: Colors.white }}>
                    {action?.label ?? (isPickupPhase ? 'Reached Restaurant' : 'Reached Customer')}
                  </Text>
                  <View style={{ height: h(2) }} />
                  <Text style={{ fontSize: sp(10), color: withAlpha(Colors.white, 0.8) }}>
                    {lock ?? (isPickupPhase ? 'Verify & pick up order' : 'Deliver to customer')}
                  </Text>
                </View>
                <Icon name="chevron_right_rounded" color={Colors.white} size={sp(24)} />
              </View>
            </Pressable>
          </View>
          <View style={{ height: h(14) }} />

          {/* 5. Bottom Estimated Arrival Drawer Bar */}
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              paddingHorizontal: w(14),
              paddingVertical: h(10),
              backgroundColor: Colors.white,
              borderRadius: r(16),
              borderWidth: 1,
              borderColor: Colors.grey200,
            }}
          >
            <Pressable
              onPress={() => {
                HapticService.light();
                setState(() => (s.isSheetExpanded = !s.isSheetExpanded));
              }}
            >
              <View style={{ padding: r(8), backgroundColor: Colors.grey100, borderRadius: 999 }}>
                <Icon
                  name={s.isSheetExpanded ? 'keyboard_arrow_down_rounded' : 'keyboard_arrow_up_rounded'}
                  color={Colors.black87}
                  size={sp(20)}
                />
              </View>
            </Pressable>
            <View style={{ width: w(12) }} />
            <View>
              <Text style={{ fontSize: sp(11), color: Colors.grey600 }}>Estimated arrival</Text>
              <Text style={{ fontWeight: '900', fontSize: sp(17), color: Colors.black87 }}>
                {formattedEstimatedArrival(order)}
              </Text>
            </View>
            <View style={{ flex: 1 }} />
            <Pressable
              onPress={async () => {
                if (destLat == null || destLng == null) {
                  showSnack('Location not available');
                  return;
                }
                const opened = await MapLauncher.launchGoogleMaps(destLat, destLng);
                if (!opened && mountedRef.current) {
                  showSnack('Could not open a maps app on this phone');
                }
              }}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: 40,
                minWidth: 64,
                borderWidth: 1,
                borderColor: AppColors.primaryDark,
                borderRadius: r(10),
                paddingHorizontal: w(10),
                paddingVertical: h(8),
              }}
            >
              <Icon name="navigation_outlined" color={AppColors.primaryDark} size={sp(16)} />
              <View style={{ width: 8 }} />
              <Text style={{ color: AppColors.primaryDark, fontWeight: '700', fontSize: sp(12) }}>Open in Maps</Text>
            </Pressable>
          </View>

          {/* 6. Ask admin to reassign (pre-pickup only) */}
          {buildReassignLink()}
          <TripExtraActions order={order} disabled={s.isActionLoading} />
        </ScrollView>
      </SheetCard>
    );
  };

  const buildNavigateScreen = () => {
    const isPickupPhase = targetFor(order) === 'restaurant';
    const distKm = remainingRoadKm(order);
    return (
      // resizeToAvoidBottomInset: false — the OTP sheet's keyboard must not
      // squeeze the map and trip card underneath.
      <View style={{ flex: 1, backgroundColor: Colors.white }}>
        {/* 1. Map Layer */}
        <View style={StyleSheet.absoluteFill}>{buildMap()}</View>

        {/* 2. Top Header Navigation Bar */}
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, paddingTop: topInset }}>
          <View style={{ paddingHorizontal: w(16), paddingVertical: h(8) }}>
            {headerRow(
              isPickupPhase ? 'Go to Restaurant' : 'Go to Customer',
              isPickupPhase ? 'Pick up the order' : 'Deliver the order',
              13,
              false,
              isPickupPhase ? (order.store.phone ?? '') : order.customerPhone,
            )}
            <View style={{ height: h(12) }} />
            {/* 3 & 4. Map overlays — distance/ETA on the left, the map
                controls on the right. Sitting at the end of the header column
                they always land just under whatever the header measures. */}
            <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
              {mapInfoPill(
                distKm == null ? '—' : `${distKm.toFixed(1)} km`,
                legEtaText(order),
              )}
              <View style={{ flex: 1 }} />
              <View>
                {mapControlButton({
                  icon: 'my_location_rounded',
                  label: 'Re-center',
                  onTap: () => {
                    HapticService.light();
                    const pos = locationService.lastPosition as TripPosition | null | undefined;
                    if (pos != null && mapRef.current != null) {
                      mapRef.current.animateCamera({
                        center: { latitude: pos.latitude, longitude: pos.longitude },
                      });
                    }
                  },
                })}
                <View style={{ height: h(8) }} />
                {mapControlButton({
                  icon: 'traffic_rounded',
                  label: 'Live traffic',
                  active: s.trafficEnabled,
                  onTap: () => {
                    HapticService.light();
                    setState(() => (s.trafficEnabled = !s.trafficEnabled));
                  },
                })}
              </View>
            </View>
          </View>
        </View>

        {/* 5. Bottom Sheet Overlay */}
        <DraggableDetailSheet builder={(sheet) => buildBottomCard(isPickupPhase, sheet)} />

        {/* Confetti Overlay */}
        {confetti}
      </View>
    );
  };

  const buildStepper = (activeStep: number, onTheWay: boolean) => {
    const steps = onTheWay
      ? ['Picked up', 'On the Way', 'Arrived', 'Delivered']
      : ['Go to Restaurant', 'Restaurant Pickup', 'On the Way', 'Deliver Order'];
    return (
      <View style={{ paddingLeft: w(16), paddingTop: h(4), paddingRight: w(16), paddingBottom: h(10) }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          {Array.from({ length: 7 }, (_, i) => {
            if (i % 2 === 1) {
              const stepBefore = Math.floor(i / 2) + 1;
              const isDone = stepBefore < activeStep;
              return (
                <View
                  key={i}
                  style={{
                    flex: 1,
                    height: h(2),
                    marginHorizontal: w(2),
                    backgroundColor: isDone ? AppColors.primaryDark : Colors.grey300,
                  }}
                />
              );
            }
            const stepNum = Math.floor(i / 2) + 1;
            const isDone = stepNum < activeStep;
            const isActive = stepNum === activeStep;
            const doneFill = onTheWay ? AppColors.primaryDark : AppColors.primaryLight;
            return (
              <View
                key={i}
                style={{
                  width: r(26),
                  height: r(26),
                  borderRadius: r(13),
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: isDone ? doneFill : isActive ? AppColors.primaryDark : Colors.white,
                  borderWidth: 1.5,
                  borderColor: isDone || isActive ? AppColors.primaryDark : Colors.grey300,
                }}
              >
                {isDone ? (
                  <Icon name="check" size={sp(14)} color={onTheWay ? Colors.white : AppColors.primaryDark} />
                ) : (
                  <Text
                    style={{ fontSize: sp(11), fontWeight: '700', color: isActive ? Colors.white : Colors.grey500 }}
                  >
                    {`${stepNum}`}
                  </Text>
                )}
              </View>
            );
          })}
        </View>
        <View style={{ height: h(6) }} />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {steps.map((label, index) => {
            const stepNum = index + 1;
            const isActive = stepNum === activeStep;
            const isDone = stepNum < activeStep;
            const color = onTheWay
              ? isActive || isDone
                ? AppColors.primaryDark
                : Colors.grey500
              : isActive
                ? AppColors.primaryDark
                : isDone
                  ? Colors.black87
                  : Colors.grey500;
            const bold = onTheWay ? isActive || isDone : isActive;
            return (
              <View key={index} style={{ width: w(75) }}>
                <Text style={{ textAlign: 'center', fontSize: sp(9.5), fontWeight: bold ? '700' : '500', color }}>
                  {label}
                </Text>
              </View>
            );
          })}
        </View>
      </View>
    );
  };

  const buildVegBadge = (isVeg: boolean) => {
    const c = isVeg ? '#2E7D32' : '#C62828';
    return (
      <View
        style={{
          width: r(14),
          height: r(14),
          padding: r(2),
          borderWidth: 1.5,
          borderColor: c,
          borderRadius: r(3),
        }}
      >
        <View style={{ flex: 1, backgroundColor: c, borderRadius: 999 }} />
      </View>
    );
  };

  const buildAtPickupScreen = () => {
    // This is the screen a rider reads while standing at the counter, so it
    // shows the order the backend sent and nothing else. It used to substitute
    // a two-item sample basket (Chicken Biryani ₹189 + Mirchi Ka Salan ₹49,
    // ₹238 total, stock Unsplash photos) whenever `order.items` came back
    // empty — a rider could have collected the wrong goods on it.
    const storeName = order.store.name.length > 0 ? order.store.name : 'Pickup store';
    const storeAddress = order.store.address.length > 0 ? order.store.address : 'Address not provided';
    const orderCode = order.orderCode.length > 0 ? `#${order.orderCode}` : '—';
    const itemsList = order.items;
    const totalBill = order.total;
    const riderEarning = order.riderEarning;
    const whiteCard: ViewStyle = { backgroundColor: Colors.white, ...shadow(Colors.black, 0.03, 6, 2) };

    const guideStep = (icon: string, title: string, body: string) => (
      <View style={{ flex: 1, alignItems: 'center' }}>
        <View style={{ padding: r(8), borderRadius: 999, backgroundColor: AppColors.primaryLight }}>
          <Icon name={icon} color={AppColors.primaryDark} size={sp(18)} />
        </View>
        <View style={{ height: h(6) }} />
        <Text style={{ fontWeight: '700', fontSize: sp(11), color: AppColors.primaryDark }}>{title}</Text>
        <View style={{ height: h(2) }} />
        <Text style={{ textAlign: 'center', fontSize: sp(9), color: Colors.grey600 }}>{body}</Text>
      </View>
    );

    return (
      <View style={{ flex: 1, backgroundColor: '#F8F9FA' }}>
        {/* Top Sticky Header */}
        <View style={{ backgroundColor: Colors.white, paddingTop: topInset }}>
          <View style={{ paddingHorizontal: w(16), paddingVertical: h(8) }}>
            {headerRow('Restaurant Pickup', 'Pick up the order from the restaurant', 12, true, order.store.phone ?? '')}
          </View>
          {buildStepper(2, false)}
        </View>
        {/* Scrollable Content */}
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: r(16) }}>
          {/* 1. Restaurant Header Card */}
          <View
            style={[
              {
                flexDirection: 'row',
                alignItems: 'flex-start',
                padding: r(16),
                backgroundColor: Colors.white,
                borderRadius: r(20),
              },
              shadow(Colors.black, 0.04, 10, 2),
            ]}
          >
            {buildStoreAvatar(order.store.displayImage)}
            <View style={{ width: w(12) }} />
            <View style={{ flex: 1 }}>
              {pill('PICKUP FROM')}
              <View style={{ height: h(4) }} />
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Text
                  numberOfLines={1}
                  style={{ flexShrink: 1, fontWeight: '800', fontSize: sp(16), color: Colors.black87 }}
                >
                  {storeName}
                </Text>
                <View style={{ width: w(4) }} />
                <Icon name="verified_rounded" color={AppColors.primaryDark} size={sp(16)} />
              </View>
              <View style={{ height: h(2) }} />
              <Text numberOfLines={2} style={{ fontSize: sp(12), color: Colors.grey600, lineHeight: sp(12) * 1.2 }}>
                {storeAddress}
              </Text>
            </View>
            {/* No "View Details" here: the "Items to pick up" header below
                opens the same sheet, and two of them read as a duplicate. */}
          </View>
          <View style={{ height: h(14) }} />

          {/* 2. Order Summary 3-Grid Cards */}
          <View style={{ flexDirection: 'row' }}>
            {summaryCard(
              whiteCard,
              'access_time_rounded',
              'Order Time',
              formattedOrderTime(order.placedAt),
              // The Dart printed a fixed "Today" here; the day comes from the order.
              orderDayLabel(order.placedAt),
            )}
            <View style={{ width: w(8) }} />
            {summaryCard(whiteCard, 'tag_rounded', 'Order ID', orderCode, `${itemsList.length} Items`, { fit: true })}
            <View style={{ width: w(8) }} />
            {summaryCard(
              whiteCard,
              'account_balance_wallet_outlined',
              'Payment',
              order.isPaid ? 'Prepaid' : 'COD',
              order.isPaid ? 'Online' : 'Cash',
            )}
          </View>
          <View style={{ height: h(14) }} />

          {/* 4. Items to pick up Section */}
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={{ fontWeight: '800', fontSize: sp(15), color: Colors.black87 }}>
              {`Items to pick up (${itemsList.length})`}
            </Text>
            <Pressable
              onPress={() => {
                HapticService.light();
                void showOrderProductsSheet({ order });
              }}
              style={{ flexDirection: 'row', alignItems: 'center' }}
            >
              <Text style={{ color: AppColors.primaryDark, fontWeight: '700', fontSize: sp(12) }}>View Details</Text>
              <Icon name="chevron_right_rounded" color={AppColors.primaryDark} size={sp(18)} />
            </Pressable>
          </View>
          <View style={{ height: h(10) }} />
          <View
            style={{
              padding: r(12),
              backgroundColor: Colors.white,
              borderRadius: r(16),
              borderWidth: 1,
              borderColor: Colors.grey200,
            }}
          >
            {itemsList.map((item, i) => (
              <React.Fragment key={i}>
                {i > 0 ? (
                  <View style={{ height: h(20), justifyContent: 'center' }}>
                    <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: Colors.grey100 }} />
                  </View>
                ) : null}
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <FoodImage url={item.image} />
                  <View style={{ width: w(12) }} />
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                      {buildVegBadge(item.isVeg)}
                      <View style={{ width: w(6) }} />
                      <Text
                        numberOfLines={1}
                        style={{ flex: 1, fontWeight: '700', fontSize: sp(14), color: Colors.black87 }}
                      >
                        {item.name}
                      </Text>
                    </View>
                    <View style={{ height: h(4) }} />
                    <Text style={{ fontSize: sp(12), color: Colors.grey600 }}>
                      {item.variantName ? `${item.variantName} · Qty ${item.quantity}` : `Qty ${item.quantity}`}
                    </Text>
                  </View>
                  <Text style={{ fontWeight: '800', fontSize: sp(14), color: Colors.black87 }}>
                    {`₹${(item.lineTotal > 0 ? item.lineTotal : item.price * item.quantity).toFixed(2)}`}
                  </Text>
                </View>
              </React.Fragment>
            ))}
          </View>
          <View style={{ height: h(12) }} />

          {/* 5. Total Bill & Rider Earnings Summary Card */}
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              padding: r(14),
              backgroundColor: Colors.white,
              borderRadius: r(16),
              borderWidth: 1,
              borderColor: Colors.grey200,
            }}
          >
            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ padding: r(8), borderRadius: 999, backgroundColor: AppColors.primaryLight }}>
                <Icon name="bookmark_outline_rounded" color={AppColors.primaryDark} size={sp(18)} />
              </View>
              <View style={{ width: w(10) }} />
              <View>
                <Text style={{ fontSize: sp(11), color: Colors.grey600 }}>Total Bill</Text>
                <View style={{ height: h(2) }} />
                <Text style={{ fontWeight: '900', fontSize: sp(18), color: Colors.black87 }}>
                  {`₹${totalBill.toFixed(2)}`}
                </Text>
              </View>
            </View>
            <View style={{ width: w(1), height: h(40), backgroundColor: Colors.grey200 }} />
            <View style={{ flex: 1, paddingLeft: w(14) }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Text style={{ fontSize: sp(11), color: Colors.grey600 }}>You will earn</Text>
                <View style={{ width: w(4) }} />
                <Icon name="info_outline_rounded" size={sp(13)} color={Colors.grey500} />
              </View>
              <View style={{ height: h(2) }} />
              <Text style={{ fontWeight: '900', fontSize: sp(18), color: AppColors.primaryDark }}>
                {`₹${riderEarning.toFixed(2)}`}
              </Text>
            </View>
          </View>
          <View style={{ height: h(16) }} />

          {/* 6. Before you pick up Guide Box */}
          <View style={{ padding: r(14), backgroundColor: tintBg(), borderRadius: r(16) }}>
            <Text style={{ fontWeight: '800', fontSize: sp(13), color: Colors.grey800 }}>Before you pick up</Text>
            <View style={{ height: h(12) }} />
            <View style={{ flexDirection: 'row' }}>
              {guideStep('shopping_bag_outlined', 'Verify items', 'Check items &\nquantities')}
              {guideStep('assignment_outlined', 'Confirm order', 'Confirm with restaurant\nstaff')}
              {guideStep('work_outline_rounded', 'Ensure packaging', 'Ensure order is\nproperly packed')}
            </View>
          </View>
          <View style={{ height: h(20) }} />

          {/* 7. Main Confirm Pickup CTA Button */}
          <CtaButton
            disabled={s.isActionLoading}
            onPress={() => {
              HapticService.light();
              void confirmPickup(order);
            }}
          >
            <View
              style={{
                width: r(38),
                height: r(38),
                borderRadius: r(19),
                backgroundColor: Colors.white,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon name="fact_check_outlined" color={AppColors.primaryDark} size={sp(20)} />
            </View>
            <View style={{ width: w(14) }} />
            <View style={{ flex: 1, justifyContent: 'center' }}>
              <Text style={{ fontWeight: '800', fontSize: sp(16), color: Colors.white }}>Confirm Pickup</Text>
              <Text style={{ fontSize: sp(11), color: withAlpha(Colors.white, 0.8) }}>I have picked up the order</Text>
            </View>
            <View
              style={{
                width: r(36),
                height: r(36),
                borderRadius: r(18),
                backgroundColor: Colors.white,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon name="chevron_right_rounded" color={AppColors.primaryDark} size={sp(24)} />
            </View>
          </CtaButton>

          {/* 8. Ask admin to reassign (pre-pickup only), kept well below the
              Confirm Pickup button. */}
          <View style={{ height: h(12) }} />
          {buildReassignLink()}
          <TripExtraActions order={order} disabled={s.isActionLoading} />
          <View style={{ height: h(20) }} />
        </ScrollView>
      </View>
    );
  };

  const buildOnTheWayScreen = () => {
    const dropLock = reachLock(order);
    const storeName = order.store.name.length > 0 ? order.store.name : 'Pickup store';
    const storeAddress = order.store.address.length > 0 ? order.store.address : 'Address not provided';
    const customerName = order.customerName.length > 0 ? order.customerName : 'Customer';
    const customerAddress =
      order.deliveryAddress.fullAddress.length > 0 ? order.deliveryAddress.fullAddress : 'Address not provided';
    const orderCode = order.orderCode.length > 0 ? `#${order.orderCode}` : '—';

    const itemsSummaryStr =
      order.items.length > 0 ? order.items.map((e) => e.name).join(', ') : 'No item details available';
    const itemsCount = order.items.length;

    const riderEarning = order.riderEarning;
    const remainingKm = remainingRoadKm(order);
    const remainingKmText = remainingKm == null ? '—' : `${remainingKm.toFixed(1)} km`;
    const etaTimeStr = formattedEstimatedArrival(order);
    const note = order.deliveryInstructions?.trim() ?? '';

    const smallCall = (phone: string) => (
      <Pressable onPress={() => void dial(phone)}>
        <View
          style={[
            {
              width: r(36),
              height: r(36),
              borderRadius: r(18),
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: Colors.white,
              borderWidth: 1,
              borderColor: Colors.grey200,
            },
            shadow(Colors.black, 0.04, 6, 2),
          ]}
        >
          <Icon name="call_outlined" color={AppColors.primaryDark} size={sp(16)} />
        </View>
      </Pressable>
    );

    const headerStat = (icon: string, label: string, value: React.ReactNode, padLeft: boolean, expandValue = false) => (
      <View style={{ flex: 1, paddingLeft: padLeft ? w(8) : 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          {circleIcon(icon, r(6), sp(14))}
          <View style={{ width: w(6) }} />
          <View style={expandValue ? { flex: 1 } : undefined}>
            <Text style={{ fontSize: sp(9), fontWeight: '700', color: Colors.grey500 }}>{label}</Text>
            <View style={{ height: h(2) }} />
            {value}
          </View>
        </View>
      </View>
    );

    const tripStat = (icon: string, label: string, value: string, sub: string) => (
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ padding: r(8), borderRadius: 999, backgroundColor: AppColors.primaryLight }}>
          <Icon name={icon} color={AppColors.primaryDark} size={sp(16)} />
        </View>
        <View style={{ width: w(8) }} />
        <View>
          <Text style={{ fontSize: sp(10), color: Colors.grey600 }}>{label}</Text>
          <Text style={{ fontWeight: '900', fontSize: sp(15), color: Colors.black87 }}>{value}</Text>
          <Text style={{ fontSize: sp(9), color: Colors.grey500 }}>{sub}</Text>
        </View>
      </View>
    );

    const vDivider = <View style={{ width: w(1), height: h(28), backgroundColor: Colors.grey200 }} />;

    return (
      <View style={{ flex: 1, backgroundColor: Colors.white }}>
        {/* 1. Map Layer (Showing Route to Customer) */}
        <View style={StyleSheet.absoluteFill}>{buildMap()}</View>

        {/* 2. Top Navigation Bar with Stepper. The overlays ride under the
            header in one column, so they cannot land on the stepper. */}
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0 }}>
          <View style={{ backgroundColor: Colors.white, paddingTop: topInset }}>
            <View style={{ paddingHorizontal: w(16), paddingVertical: h(8) }}>
              {headerRow('On the Way', 'Delivering to customer', 12, true, order.customerPhone)}
            </View>
            {buildStepper(2, true)}
          </View>
          <View style={{ height: h(10) }} />
          <View style={{ paddingHorizontal: w(16), flexDirection: 'row', alignItems: 'flex-start' }}>
            {mapInfoPill(remainingKmText, legEtaText(order))}
            <View style={{ flex: 1 }} />
            <View>
              {mapControlButton({
                icon: 'navigation_outlined',
                label: 'View route in Maps',
                onTap: async () => {
                  HapticService.light();
                  const lat = order.deliveryAddress.location?.lat;
                  const lng = order.deliveryAddress.location?.lng;
                  if (lat == null || lng == null) {
                    showSnack('Customer location not available');
                    return;
                  }
                  const opened = await MapLauncher.launchGoogleMaps(lat, lng);
                  if (!opened && mountedRef.current) {
                    showSnack('Could not open a maps app on this phone');
                  }
                },
              })}
              <View style={{ height: h(8) }} />
              {mapControlButton({
                icon: 'traffic_rounded',
                label: 'Live traffic',
                active: s.trafficEnabled,
                onTap: () => {
                  HapticService.light();
                  setState(() => (s.trafficEnabled = !s.trafficEnabled));
                },
              })}
            </View>
          </View>
        </View>

        {/* 5. Bottom Sheet Card Overlay */}
        <DraggableDetailSheet
          builder={(sheet) => (
            <SheetCard>
              <ScrollView
                {...sheet}
                contentContainerStyle={{
                  paddingLeft: w(16),
                  paddingTop: h(10),
                  paddingRight: w(16),
                  paddingBottom: h(16) + insets.bottom,
                }}
              >
                {/* Drag handle */}
                <View style={{ alignItems: 'center' }}>
                  <View style={{ width: w(38), height: h(4), backgroundColor: Colors.grey300, borderRadius: r(2) }} />
                </View>
                <View style={{ height: h(12) }} />

                {/* Order ID, Order Time, Payment Header Grid */}
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  {headerStat(
                    'assignment_outlined',
                    'ORDER ID',
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                      <Text
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        style={{ flexShrink: 1, fontWeight: '900', fontSize: sp(13), color: Colors.black87 }}
                      >
                        {orderCode}
                      </Text>
                      <View style={{ width: w(4) }} />
                      <Pressable
                        onPress={() => {
                          void Clipboard.setStringAsync(orderCode);
                          HapticService.light();
                          showSnack('Order ID copied to clipboard');
                        }}
                      >
                        <Icon name="copy_rounded" color={AppColors.primaryDark} size={sp(13)} />
                      </Pressable>
                    </View>,
                    false,
                    true,
                  )}
                  {vDivider}
                  {headerStat(
                    'access_time_rounded',
                    'ORDER TIME',
                    <Text style={{ fontWeight: '900', fontSize: sp(13), color: Colors.black87 }}>
                      {formattedOrderTime(order.placedAt)}
                    </Text>,
                    true,
                  )}
                  {vDivider}
                  {headerStat(
                    'account_balance_wallet_outlined',
                    'PAYMENT',
                    <Text style={{ fontWeight: '900', fontSize: sp(13), color: Colors.black87 }}>
                      {order.isPaid ? 'Prepaid' : 'COD'}
                    </Text>,
                    true,
                  )}
                </View>
                <View style={{ height: h(24), justifyContent: 'center' }}>
                  <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: Colors.grey200 }} />
                </View>

                {/* Trip Route Card (Pickup -> Deliver To) */}
                <View
                  style={{
                    padding: r(14),
                    backgroundColor: Colors.white,
                    borderRadius: r(18),
                    borderWidth: 1,
                    borderColor: Colors.grey200,
                  }}
                >
                  {/* Pickup Store Section */}
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    {buildStoreAvatar(order.store.displayImage)}
                    <View style={{ width: w(12) }} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: AppColors.primaryDark, fontWeight: '800', fontSize: sp(9) }}>
                        PICKUP FROM
                      </Text>
                      <View style={{ height: h(2) }} />
                      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                        <Text
                          numberOfLines={1}
                          style={{ flexShrink: 1, fontWeight: '800', fontSize: sp(15), color: Colors.black87 }}
                        >
                          {storeName}
                        </Text>
                        <View style={{ width: w(4) }} />
                        <Icon name="verified_rounded" color={AppColors.primaryDark} size={sp(15)} />
                      </View>
                      <View style={{ height: h(2) }} />
                      <Text numberOfLines={1} style={{ fontSize: sp(11), color: Colors.grey600 }}>
                        {storeAddress}
                      </Text>
                    </View>
                    <View style={{ width: w(8) }} />
                    {smallCall(order.store.phone ?? '')}
                  </View>

                  {/* Dotted Vertical Line Divider */}
                  <View style={{ paddingLeft: w(24), paddingTop: h(4), paddingBottom: h(4), alignItems: 'flex-start' }}>
                    <DottedLine height={h(20)} />
                  </View>

                  {/* Deliver To Customer Section */}
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <View
                      style={{
                        width: r(52),
                        height: r(52),
                        borderRadius: r(26),
                        backgroundColor: AppColors.primaryDark,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Icon name="home_rounded" color={Colors.white} size={sp(26)} />
                    </View>
                    <View style={{ width: w(12) }} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: AppColors.primaryDark, fontWeight: '800', fontSize: sp(9) }}>
                        DELIVER TO
                      </Text>
                      <View style={{ height: h(2) }} />
                      <Text numberOfLines={1} style={{ fontWeight: '800', fontSize: sp(15), color: Colors.black87 }}>
                        {customerName}
                      </Text>
                      <View style={{ height: h(2) }} />
                      <Text numberOfLines={1} style={{ fontSize: sp(11), color: Colors.grey600 }}>
                        {customerAddress}
                      </Text>
                      {/* The customer's note for the rider, written at checkout ("ring the bell"). */}
                      {note.length > 0 ? (
                        <>
                          <View style={{ height: h(6) }} />
                          <View
                            style={{
                              alignSelf: 'stretch',
                              paddingHorizontal: w(8),
                              paddingVertical: h(6),
                              backgroundColor: '#FFF7E6',
                              borderRadius: r(8),
                            }}
                          >
                            <Text style={{ fontSize: sp(11), fontWeight: '700', color: '#92400E' }}>
                              {`Note: ${note}`}
                            </Text>
                          </View>
                        </>
                      ) : null}
                    </View>
                    <View style={{ width: w(8) }} />
                    {smallCall(order.customerPhone)}
                  </View>
                </View>
                <View style={{ height: h(12) }} />

                {/* Order Items Summary Banner Card */}
                <Pressable
                  onPress={() => {
                    HapticService.light();
                    void showOrderProductsSheet({ order });
                  }}
                >
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      paddingHorizontal: w(14),
                      paddingVertical: h(12),
                      backgroundColor: tintBg(),
                      borderRadius: r(14),
                    }}
                  >
                    <View style={{ padding: r(8), borderRadius: 999, backgroundColor: AppColors.primaryLight }}>
                      <Icon name="local_mall_outlined" color={AppColors.primaryDark} size={sp(18)} />
                    </View>
                    <View style={{ width: w(10) }} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontWeight: '800', fontSize: sp(13), color: Colors.black87 }}>
                        {`Order Items (${itemsCount})`}
                      </Text>
                      <View style={{ height: h(2) }} />
                      <Text numberOfLines={1} style={{ fontSize: sp(11), color: Colors.grey600 }}>
                        {itemsSummaryStr}
                      </Text>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                      <Text style={{ color: AppColors.primaryDark, fontWeight: '700', fontSize: sp(11) }}>
                        View Details
                      </Text>
                      <Icon name="chevron_right_rounded" color={AppColors.primaryDark} size={sp(16)} />
                    </View>
                  </View>
                </Pressable>
                <View style={{ height: h(14) }} />

                {/* Financial & ETA 3-Grid Row (Earnings, Distance, Drop-off by) */}
                <View style={{ flexDirection: 'row' }}>
                  {tripStat('currency_rupee_rounded', 'Earnings', `₹${riderEarning.toFixed(2)}`, 'Total Earning')}
                  {tripStat('alt_route_rounded', 'Distance', remainingKmText, order.isPickupPhase ? 'To restaurant' : 'To customer')}
                  {tripStat('access_time_rounded', 'Drop-off by', etaTimeStr, 'ETA')}
                </View>
                <View style={{ height: h(16) }} />

                {/* Reached Customer Location Main Swipe CTA Button */}
                <CtaButton
                  disabled={s.isActionLoading || dropLock != null}
                  onPress={() => {
                    HapticService.light();
                    void reachDropoff(order);
                  }}
                >
                  <View
                    style={{
                      width: r(40),
                      height: r(40),
                      borderRadius: r(20),
                      backgroundColor: Colors.white,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Icon name="keyboard_double_arrow_right_rounded" color={AppColors.primaryDark} size={sp(24)} />
                  </View>
                  <View style={{ width: w(12) }} />
                  <View style={{ flex: 1, justifyContent: 'center' }}>
                    <Text style={{ fontWeight: '800', fontSize: sp(15), color: Colors.white }}>
                      Reached Customer Location
                    </Text>
                    <Text style={{ fontSize: sp(11), color: withAlpha(Colors.white, 0.8) }}>
                      {dropLock ?? 'Swipe right to continue'}
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    {[0.6, 0.8, 1].map((a, i) => (
                      <React.Fragment key={i}>
                        {i > 0 ? <View style={{ width: w(3) }} /> : null}
                        <View
                          style={{
                            width: w(3),
                            height: h(16),
                            backgroundColor: withAlpha(Colors.white, a),
                            borderRadius: r(2),
                          }}
                        />
                      </React.Fragment>
                    ))}
                  </View>
                </CtaButton>
                <TripExtraActions order={order} disabled={s.isActionLoading} />
              </ScrollView>
            </SheetCard>
          )}
        />
      </View>
    );
  };

  async function reachDropoff(order: DeliveryOrder): Promise<void> {
    await reach((at) => ref.read(ordersControllerProvider.notifier).reachedDrop(order.id, at));
  }

  const buildPhaseScreen = (): React.ReactNode => {
    if (order.currentPhase === 'at_pickup') {
      return buildAtPickupScreen();
    } else if (order.currentPhase === 'en_route_to_delivery') {
      return buildOnTheWayScreen();
    } else if (isDeliveredScreen) {
      return <OrderDeliveredScreen order={order} />;
    }
    return buildNavigateScreen();
  };

  return (
    <View style={{ flex: 1, backgroundColor: Colors.white }}>
      {showSwitcher ? (
        <TripSwitcherBar
          orders={ordersState.activeOrders}
          selectedId={order.id}
          onSelect={(id: string) => ref.read(ordersControllerProvider.notifier).showOrder(id)}
        />
      ) : null}
      <View style={{ flex: 1 }}>{buildPhaseScreen()}</View>
    </View>
  );
}

/** Light brand tint behind the guide box / items banner (was a fixed light teal). */
function tintBg(): string {
  return lerpColor(Colors.white, AppColors.primaryLight, 0.5);
}

// ---------------------------------------------------------------------------
// Private widgets
// ---------------------------------------------------------------------------

/** ElevatedButton: full width, 60h, radius 18, elevation 4. */
function CtaButton({
  disabled,
  onPress,
  children,
}: {
  disabled: boolean;
  onPress: () => void;
  children: React.ReactNode;
}) {
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      style={[
        {
          width: '100%',
          height: h(60),
          flexDirection: 'row',
          alignItems: 'center',
          paddingHorizontal: w(14),
          borderRadius: r(18),
          backgroundColor: disabled ? 'rgba(0,0,0,0.12)' : AppColors.primaryDark,
        },
        disabled ? null : shadow(AppColors.primaryDark, 0.3, 8, 4),
      ]}
    >
      {children}
    </Pressable>
  );
}

function SheetCard({ children }: { children: React.ReactNode }) {
  return (
    <View
      style={[
        {
          flex: 1,
          width: '100%',
          backgroundColor: Colors.white,
          borderTopLeftRadius: r(28),
          borderTopRightRadius: r(28),
          overflow: Platform.OS === 'android' ? 'hidden' : 'visible',
        },
        shadow(Colors.black, 0.12, 20, -4),
      ]}
    >
      {children}
    </View>
  );
}

interface SheetScrollProps {
  onScroll: (e: { nativeEvent: { contentOffset: { y: number } } }) => void;
  scrollEventThrottle: number;
  bounces: boolean;
  scrollEnabled: boolean;
}

const SHEET_MIN = 0.16;
// Starts lowered so the map shows; an arrow on the handle says it pulls up.
const SHEET_INITIAL = 0.16;
const SHEET_MID = 0.58;
const SHEET_MAX = 0.92;
const SHEET_SNAPS = [0.16, 0.58, 0.92];

/**
 * The trip detail card sits on top of the map, so it has to be draggable.
 * At its natural height it covered the whole route — the rider could read the
 * order but never see where they were going. Snaps to peek / default / full.
 * (DraggableScrollableSheet: the sheet takes the drag until it is fully open,
 * and a downward drag once the content is scrolled to the top.)
 */
function DraggableDetailSheet({ builder }: { builder: (sheet: SheetScrollProps) => React.ReactNode }) {
  const { height: windowH } = useWindowDimensions();
  const [parentH, setParentH] = useState(windowH);
  const parentHRef = useRef(parentH);
  parentHRef.current = parentH;
  const size = useRef(new Animated.Value(SHEET_INITIAL)).current;
  const current = useRef(SHEET_INITIAL);
  const start = useRef(SHEET_INITIAL);
  const scrollY = useRef(0);
  // The content scrolls only once the sheet is fully open. Before that the
  // drag belongs to the sheet: Android's native ScrollView otherwise took the
  // touch, the sheet never moved, and the map stayed covered.
  const [atMax, setAtMax] = useState(false);
  const [atMin, setAtMin] = useState(true);
  const snapTo = (target: number) => {
    current.current = target;
    setAtMax(target >= SHEET_MAX - 0.001);
    setAtMin(target <= SHEET_MIN + 0.001);
    Animated.timing(size, { toValue: target, duration: 200, useNativeDriver: false }).start();
  };

  const drag = {
    onPanResponderGrant: () => {
      size.stopAnimation();
      start.current = current.current;
    },
    onPanResponderMove: (_: unknown, g: PanResponderGestureState) => {
      const v = Math.min(SHEET_MAX, Math.max(SHEET_MIN, start.current - g.dy / parentHRef.current));
      current.current = v;
      size.setValue(v);
    },
    onPanResponderRelease: (_: unknown, g: PanResponderGestureState) => {
      // A tap on the handle: lowered opens to the middle, otherwise lowers.
      if (Math.abs(g.dy) < 6 && Math.abs(g.dx) < 6) {
        snapTo(current.current <= SHEET_MIN + 0.001 ? SHEET_MID : SHEET_MIN);
        return;
      }
      // Flings carry towards the next snap in their direction.
      const projected = current.current - (g.vy * 0.25 * 1000) / parentHRef.current;
      let target = SHEET_SNAPS[0];
      for (const snap of SHEET_SNAPS) {
        if (Math.abs(snap - projected) < Math.abs(target - projected)) target = snap;
      }
      snapTo(target);
    },
    onPanResponderTerminationRequest: () => false,
  };

  // Anywhere on the sheet: a vertical drag, unless the open sheet's content
  // is mid-scroll.
  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, g) =>
        Math.abs(g.dy) > 6 &&
        Math.abs(g.dy) > Math.abs(g.dx) &&
        ((g.dy < 0 && current.current < SHEET_MAX - 0.001) || (g.dy > 0 && scrollY.current <= 0)),
      ...drag,
    }),
  ).current;

  // The handle strip: always the sheet's.
  const grab = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      ...drag,
    }),
  ).current;

  const onLayout = (e: LayoutChangeEvent) => setParentH(e.nativeEvent.layout.height);
  const sheet: SheetScrollProps = {
    onScroll: (e) => {
      scrollY.current = e.nativeEvent.contentOffset.y;
    },
    scrollEventThrottle: 16,
    bounces: false,
    scrollEnabled: atMax,
  };

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill} onLayout={onLayout}>
      <Animated.View
        {...pan.panHandlers}
        style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: Animated.multiply(size, parentH) }}
      >
        {builder(sheet)}
        {/* A grab strip over the handle: drags the sheet even when it is fully
            open and the content has the scroll. */}
        <View {...grab.panHandlers} style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 36 }} />
        {/* Lowered: a round arrow on the sheet's edge says it pulls up (tap works too). */}
        {atMin && (
          <View
            {...grab.panHandlers}
            style={[
              {
                position: 'absolute',
                top: -22,
                alignSelf: 'center',
                width: 44,
                height: 44,
                borderRadius: 22,
                backgroundColor: Colors.white,
                alignItems: 'center',
                justifyContent: 'center',
              },
              shadow(Colors.black, 0.15, 8, 2),
            ]}
          >
            <Icon name="keyboard_arrow_up_rounded" size={28} color={AppColors.primary} />
          </View>
        )}
      </Animated.View>
    </View>
  );
}

function StoreAvatarImage({ uri }: { uri: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <DefaultGoldenAvatar />;
  return (
    <Image
      source={{ uri }}
      style={{ width: r(52), height: r(52), borderRadius: r(26) }}
      contentFit="cover"
      cachePolicy="memory-disk"
      onError={() => setFailed(true)}
    />
  );
}

function DefaultGoldenAvatar() {
  return (
    <View
      style={{
        width: r(52),
        height: r(52),
        borderRadius: r(26),
        backgroundColor: Colors.black,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <View style={{ padding: r(8), borderRadius: 999, borderWidth: 1.5, borderColor: '#D97706' }}>
        <Icon name="restaurant_menu_rounded" color="#F59E0B" size={sp(22)} />
      </View>
    </View>
  );
}

function FoodImage({ url }: { url: string | null | undefined }) {
  const resolved = url != null ? AppConstants.resolveMediaUrl(url) : '';
  const [failed, setFailed] = useState(false);
  return (
    <View
      style={{ width: r(52), height: r(52), borderRadius: r(10), overflow: 'hidden', backgroundColor: Colors.grey100 }}
    >
      {resolved.length > 0 && !failed ? (
        <Image
          source={{ uri: resolved }}
          style={{ width: r(52), height: r(52) }}
          contentFit="cover"
          cachePolicy="memory-disk"
          onError={() => setFailed(true)}
        />
      ) : (
        <FallbackFoodPlaceholder />
      )}
    </View>
  );
}

function FallbackFoodPlaceholder() {
  return (
    <View
      style={{
        width: r(52),
        height: r(52),
        backgroundColor: '#FFF3E0',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Icon name="lunch_dining_rounded" color="#F57C00" size={sp(26)} />
    </View>
  );
}

/**
 * The pin art is authored at 100x120; [MARKER_SCALE] is what it is actually
 * drawn at. Both markers were rendered full size and covered the street they
 * were pointing at.
 */
const MARKER_SCALE = 0.6;

/** Store pin (was a canvas-rendered bitmap; drawn as an SVG marker view). */
function CutleryMarker({ photo = null, onPhotoLoaded }: { photo?: string | null; onPhotoLoaded?: () => void } = {}) {
  const [photoFailed, setPhotoFailed] = useState(false);
  const W = 100 * MARKER_SCALE;
  const H = 120 * MARKER_SCALE;
  const iconSize = 40 * MARKER_SCALE;
  return (
    <View style={{ width: W, height: H }}>
      <Svg width={W} height={H} viewBox="0 0 100 120">
        {/* Shadow (RN: no blur mask filter; a soft translucent disc) */}
        <Circle cx={50} cy={50} r={40} fill="rgba(0,0,0,0.2)" />
        {/* Outer brand pin circle */}
        <Circle cx={50} cy={50} r={38} fill={AppColors.primaryDark} />
        {/* White border ring */}
        <Circle cx={50} cy={50} r={38} fill="none" stroke={Colors.white} strokeWidth={3} />
        {/* Pointer triangle below */}
        <Path d="M38 82 L62 82 L50 104 Z" fill={AppColors.primaryDark} />
      </Svg>
      <View
        style={{
          position: 'absolute',
          left: 50 * MARKER_SCALE - iconSize / 2,
          top: 50 * MARKER_SCALE - iconSize / 2,
          width: iconSize,
          height: iconSize,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name="restaurant_rounded" size={iconSize} color={Colors.white} />
      </View>
      {/* The restaurant's photo in the pin, so the rider knows the shop. */}
      {photo != null && photo.length > 0 && !photoFailed && (
        <Image
          source={{ uri: photo }}
          style={{
            position: 'absolute',
            left: (50 - 35) * MARKER_SCALE,
            top: (50 - 35) * MARKER_SCALE,
            width: 70 * MARKER_SCALE,
            height: 70 * MARKER_SCALE,
            borderRadius: 35 * MARKER_SCALE,
          }}
          contentFit="cover"
          onLoad={onPhotoLoaded}
          onError={() => {
            setPhotoFailed(true);
            onPhotoLoaded?.();
          }}
        />
      )}
    </View>
  );
}

function RiderNavigationMarker() {
  const S = 120 * MARKER_SCALE;
  const iconSize = 34 * MARKER_SCALE;
  return (
    <View style={{ width: S, height: S }}>
      <Svg width={S} height={S} viewBox="0 0 120 120">
        {/* Outer light brand halo/aura */}
        <Circle cx={60} cy={60} r={54} fill={withAlpha(AppColors.primaryDark, 0.2)} />
        {/* Inner dark brand circle */}
        <Circle cx={60} cy={60} r={34} fill={AppColors.primaryDark} />
        {/* White outline ring */}
        <Circle cx={60} cy={60} r={34} fill="none" stroke={Colors.white} strokeWidth={3} />
      </Svg>
      <View
        style={{
          position: 'absolute',
          left: S / 2 - iconSize / 2,
          top: S / 2 - iconSize / 2,
          width: iconSize,
          height: iconSize,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name="navigation_rounded" size={iconSize} color={Colors.white} />
      </View>
    </View>
  );
}

function DottedLine({ height }: { height: number }) {
  const dashHeight = 3.0;
  const dashSpace = 3.0;
  const dashes: number[] = [];
  for (let startY = 0; startY < height; startY += dashHeight + dashSpace) dashes.push(startY);
  return (
    <Svg width={2} height={height}>
      {dashes.map((y, i) => (
        <Path
          key={i}
          d={`M1 ${y} L1 ${y + dashHeight}`}
          stroke={Colors.grey400}
          strokeWidth={1.5}
          strokeLinecap="round"
        />
      ))}
    </Svg>
  );
}

/**
 * Full-screen swipeable viewer for a store's uploaded photos, opened
 * when the delivery partner taps the store's map marker or avatar.
 */
function RestaurantGalleryViewer({ images, restaurantName }: { images: string[]; restaurantName: string }) {
  const close = useOverlayClose();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [page, setPage] = useState(0);

  return (
    <View style={{ position: 'absolute', top: 0, left: 0, width, height, backgroundColor: Colors.black }}>
      <FlatList
        data={images}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        keyExtractor={(_, i) => String(i)}
        onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / width))}
        renderItem={({ item }) => (
          // InteractiveViewer(minScale 1, maxScale 4). RN: pinch-zoom via ScrollView zoom is iOS-only.
          <ScrollView
            style={{ width, height }}
            contentContainerStyle={{ width, height, alignItems: 'center', justifyContent: 'center' }}
            minimumZoomScale={1}
            maximumZoomScale={4}
            centerContent
          >
            <GalleryImage uri={item} width={width} height={height} />
          </ScrollView>
        )}
      />
      <View
        pointerEvents="box-none"
        style={{ position: 'absolute', top: insets.top, left: 0, right: 0, padding: r(16), flexDirection: 'row', alignItems: 'center' }}
      >
        <Text numberOfLines={1} style={{ flex: 1, color: Colors.white, fontWeight: '700', fontSize: sp(16) }}>
          {restaurantName}
        </Text>
        <Pressable onPress={() => close()}>
          <View style={{ padding: r(8), backgroundColor: Colors.white24, borderRadius: 999 }}>
            <Icon name="close_rounded" color={Colors.white} />
          </View>
        </Pressable>
      </View>
      {images.length > 1 ? (
        <View
          pointerEvents="none"
          style={{ position: 'absolute', bottom: h(32), left: 0, right: 0, flexDirection: 'row', justifyContent: 'center' }}
        >
          {images.map((_, i) => (
            <PageDot key={i} active={i === page} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

function GalleryImage({ uri, width, height }: { uri: string; width: number; height: number }) {
  const [state, setState] = useState<'loading' | 'loaded' | 'error'>('loading');
  if (state === 'error') {
    return <Icon name="broken_image_outlined" color={Colors.white54} size={48} />;
  }
  return (
    <View style={{ width, height, alignItems: 'center', justifyContent: 'center' }}>
      <Image
        source={{ uri }}
        style={{ width, height }}
        contentFit="contain"
        cachePolicy="memory-disk"
        onLoad={() => setState('loaded')}
        onError={() => setState('error')}
      />
      {state === 'loading' ? (
        <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
          <ActivityIndicator color={Colors.white} />
        </View>
      ) : null}
    </View>
  );
}

/** AnimatedContainer(200ms): the active dot widens to 20. */
function PageDot({ active }: { active: boolean }) {
  const width = useRef(new Animated.Value(active ? w(20) : w(6))).current;
  useEffect(() => {
    Animated.timing(width, { toValue: active ? w(20) : w(6), duration: 200, useNativeDriver: false }).start();
  }, [active]);
  return (
    <Animated.View
      style={{
        marginHorizontal: w(3),
        width,
        height: h(6),
        backgroundColor: active ? Colors.white : Colors.white38,
        borderRadius: r(3),
      }}
    />
  );
}

/**
 * Shown in place of the map until there is a real coordinate to centre on —
 * a GPS fix, the order's route destination, or the store/drop location.
 *
 * The map previously fell back to a hardcoded Mumbai point, so a rider with
 * location off saw a confident, wrong map instead of a prompt to turn it on.
 */
function AwaitingLocationMap() {
  const theme = useAppTheme();
  const openLocationSettings = () => {
    if (Platform.OS === 'android') {
      Linking.sendIntent('android.settings.LOCATION_SOURCE_SETTINGS').catch(() => Linking.openSettings());
    } else {
      // RN: iOS cannot deep-link to Location Services; opens the app's settings.
      void Linking.openSettings();
    }
  };
  return (
    <View
      style={[
        StyleSheet.absoluteFill,
        {
          backgroundColor: theme.isDark ? AppColors.mapPlaceholderDark : AppColors.mapPlaceholderDark,
          alignItems: 'center',
          justifyContent: 'center',
        },
      ]}
    >
      <View style={{ padding: 24, alignItems: 'center' }}>
        <Icon name="location_searching_rounded" size={40} color={Colors.white70} />
        <View style={{ height: 12 }} />
        <Text style={{ textAlign: 'center', color: Colors.white, fontWeight: '700', fontSize: 15 }}>
          Waiting for your location
        </Text>
        <View style={{ height: 6 }} />
        <Text style={{ textAlign: 'center', color: Colors.white70, fontSize: 12 }}>
          Turn on location to see the route to this order.
        </Text>
        <View style={{ height: 16 }} />
        <Pressable
          onPress={openLocationSettings}
          style={{
            borderWidth: 1,
            borderColor: Colors.white54,
            borderRadius: 20,
            minHeight: 40,
            paddingHorizontal: 24,
            justifyContent: 'center',
          }}
        >
          <Text style={{ color: Colors.white, fontWeight: '500', fontSize: 14 }}>Open location settings</Text>
        </Pressable>
      </View>
    </View>
  );
}

/** "Chat with" chooser: customer or restaurant, each with its unread count. */
function ChatPeerSheet({ order, onPick }: { order: DeliveryOrder; onPick: (peer: 'USER' | 'RESTAURANT') => void }) {
  const ref = useProviderRef();
  const insets = useSafeAreaInsets();
  const [unread, setUnread] = useState<Record<string, number>>({});
  useEffect(() => {
    let alive = true;
    void ref
      .read(chatRepositoryProvider)
      .getConversations()
      .then((result) =>
        result.when({
          success: (list) => {
            const counts: Record<string, number> = {};
            for (const c of list) {
              if (c.orderId === order.id) counts[c.peerRole] = (counts[c.peerRole] ?? 0) + c.unread;
            }
            if (alive) setUnread(counts);
          },
          failure: () => {},
        }),
      );
    return () => {
      alive = false;
    };
  }, [ref, order.id]);

  const row = (peer: 'USER' | 'RESTAURANT', icon: string, title: string, subtitle: string) => {
    const count = unread[peer] ?? 0;
    return (
      <Pressable
        onPress={() => onPick(peer)}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          paddingVertical: h(12),
          paddingHorizontal: w(12),
          borderRadius: r(14),
          borderWidth: 1,
          borderColor: Colors.grey200,
          backgroundColor: pressed ? AppColors.primaryLight : Colors.white,
          marginBottom: h(10),
        })}
      >
        <View style={{ padding: r(10), borderRadius: 999, backgroundColor: AppColors.primaryLight }}>
          <Icon name={icon} size={sp(20)} color={AppColors.primary} />
        </View>
        <View style={{ width: w(12) }} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: sp(15), fontWeight: '700', color: Colors.black87 }}>{title}</Text>
          <Text style={{ fontSize: sp(12), color: Colors.grey600 }} numberOfLines={1}>
            {subtitle}
          </Text>
        </View>
        {count > 0 ? (
          <View
            style={{
              minWidth: 22,
              height: 22,
              paddingHorizontal: 6,
              borderRadius: 11,
              backgroundColor: '#DC2626',
              alignItems: 'center',
              justifyContent: 'center',
              marginRight: w(6),
            }}
          >
            <Text style={{ color: Colors.white, fontSize: 11, fontWeight: '800' }}>{count > 99 ? '99+' : `${count}`}</Text>
          </View>
        ) : null}
        <Icon name="chevron_right_rounded" size={sp(20)} color={Colors.grey600} />
      </Pressable>
    );
  };

  return (
    <View style={{ paddingHorizontal: w(20), paddingTop: h(20), paddingBottom: h(12) + insets.bottom }}>
      <Text style={{ fontSize: sp(18), fontWeight: '800', color: Colors.black87 }}>Chat with</Text>
      <View style={{ height: h(14) }} />
      {row(
        'USER',
        'person_outline_rounded',
        order.customerName.length > 0 ? order.customerName : 'Customer',
        'Customer',
      )}
      {row('RESTAURANT', 'storefront_outlined', order.store.name.length > 0 ? order.store.name : 'Restaurant', 'Restaurant')}
    </View>
  );
}
