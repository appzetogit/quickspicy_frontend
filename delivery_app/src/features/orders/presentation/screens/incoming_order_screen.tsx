import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { showSnackBar } from '../../../../ui/overlay';
import { useProviderRef, type StreamSubscription } from '../../../../core/state/riverpod';
import { withAlpha, Colors } from '../../../../presentation/branding/app_colors';
import { locationServiceProvider } from '../../../../core/services/location_service';
import { OrderAlert } from '../../../../core/services/order_alert';
import { incomingOrderControllerProvider } from '../../application/incoming_order_controller';
import type { DeliveryOrder } from '../../data/models/delivery_order';
import { ordersRepositoryProvider } from '../../data/orders_repository';
import { roadFactor, straightLineKm } from '../../../../core/utils/geo_distance';
import { useLiveDistanceKm } from '../use_live_distance';
import { IncomingOrderCard, IncomingOrderExpiredCard } from '../widgets/incoming_order_card';

/**
 * How long an offer stays on screen when the backend didn't say: the
 * server's default accept time.
 *
 * The backend drives this through `acceptanceDeadlineAt` and the admin-set
 * `acceptTimeoutSeconds`; this is only the fallback for a payload that
 * carries neither.
 */
export const kIncomingOrderWindowSeconds = 45;

/**
 * Seconds remaining in the offer, from whatever the payload actually carries.
 *
 * The absolute deadline is preferred — it cannot drift with delivery latency —
 * but a push held in Doze arrives already past it, so the window length wins
 * in that case rather than opening the card at zero.
 */
export function incomingOrderSecondsLeft(order: DeliveryOrder): number {
  const deadline = order.acceptanceDeadlineAt;
  if (deadline != null) {
    // Duration.inSeconds truncates toward zero.
    const left = Math.trunc((deadline.getTime() - Date.now()) / 1000);
    if (left > 0) return left;
  }
  const window = order.acceptTimeoutSeconds;
  if (window != null && window > 0) return window;
  return kIncomingOrderWindowSeconds;
}

export interface IncomingOrderScreenProps {
  order: DeliveryOrder;
}

/**
 * Full-screen incoming-order alert, stacked over the whole app by main.tsx
 * whenever incomingOrderControllerProvider is non-null — so it works
 * regardless of the current router location, and is the single UI path for
 * orders arriving via Socket.IO (app open) or FCM (backgrounded/locked).
 */
export function IncomingOrderScreen({ order }: IncomingOrderScreenProps) {
  const ref = useProviderRef();
  const insets = useSafeAreaInsets();

  const [totalSeconds] = useState(() => incomingOrderSecondsLeft(order));
  const [secondsLeft, setSecondsLeft] = useState(totalSeconds);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  /**
   * Set the moment accept/reject/expiry is triggered. Guards every one of
   * them: a second tap, or a tap racing the countdown to zero, is dropped.
   */
  const resolvingRef = useRef(false);
  const [resolving, setResolving] = useState(false);
  const expiredRef = useRef(false);
  const [expired, setExpired] = useState(false);

  const [etaMins, setEtaMins] = useState<number | null>(null);
  const [factor, setFactor] = useState(1);
  const toRestaurantKm = useLiveDistanceKm(order.store.location, factor);
  const etaRef = useRef<number | null>(null);
  const routeFetchInFlight = useRef(false);
  const mounted = useRef(true);

  const cancelTimer = () => {
    if (timer.current != null) clearInterval(timer.current);
    timer.current = null;
  };

  /**
   * Live routed ETA for the "Est. Delivery" cell — measured from where the
   * rider actually is, rather than the order's stored estimate.
   */
  const fetchRoute = useCallback(async () => {
    const pos = ref.read(locationServiceProvider).lastPosition;
    if (pos == null) return;
    routeFetchInFlight.current = true;
    const result = await ref.read(ordersRepositoryProvider).getRoute(order.id, {
      lat: pos.latitude,
      lng: pos.longitude,
      target: 'restaurant',
    });
    routeFetchInFlight.current = false;
    if (!mounted.current) return;
    result.when({
      success: (data) => {
        const v = data['durationMins'];
        const eta = typeof v === 'number' ? v : null;
        etaRef.current = eta;
        setEtaMins(eta);
        const store = order.store.location;
        if (store != null) {
          setFactor(
            roadFactor(data['distanceKm'], straightLineKm(pos, { latitude: store.lat, longitude: store.lng })),
          );
        }
      },
      failure: () => {},
    });
  }, [ref, order.id]);

  /**
   * The window ran out. The card flips to the expired state and stays up for
   * a beat before clearing, so the alert doesn't simply vanish mid-glance —
   * and accept is refused from the instant this runs, not when it finishes.
   */
  const expire = useCallback(async () => {
    if (resolvingRef.current) return;
    resolvingRef.current = true;
    expiredRef.current = true;
    if (mounted.current) setExpired(true);
    await OrderAlert.stop({ source: 'IncomingOrderScreen.expire' });
    await new Promise((res) => setTimeout(res, 1600));
    if (!mounted.current) return;
    await ref.read(incomingOrderControllerProvider.notifier).expire();
  }, [ref]);

  useEffect(() => {
    mounted.current = true;
    void OrderAlert.start({ source: 'IncomingOrderScreen' });

    let left = totalSeconds;
    timer.current = setInterval(() => {
      if (!mounted.current) {
        cancelTimer();
        return;
      }
      // Counts down to a displayed 0 before expiring, rather than stopping at
      // 1 — the last second is the one the rider is staring at.
      const next = left - 1;
      left = next < 0 ? 0 : next;
      setSecondsLeft(left);
      if (next <= 0) {
        cancelTimer();
        void expire();
      }
    }, 1000);

    void fetchRoute();
    // GPS often isn't warm the instant this appears (fresh launch from a
    // killed-state push), and the fetch above silently no-ops without a fix —
    // so retry as soon as a live position arrives.
    const positionSub: StreamSubscription = ref.read(locationServiceProvider).positionStream.listen(() => {
      if (etaRef.current == null && !routeFetchInFlight.current) void fetchRoute();
    });

    // PopScope(canPop: false): swallow the hardware back button.
    const back = BackHandler.addEventListener('hardwareBackPress', () => true);

    return () => {
      mounted.current = false;
      cancelTimer();
      positionSub.cancel();
      back.remove();
      // Backstop. Accept/reject/expiry already silenced the alarm; this covers
      // the alert being torn down some other way — the order being cancelled or
      // claimed by another partner clears the controller state and removes this
      // component without any of those paths running.
      void OrderAlert.stop({ source: 'IncomingOrderScreen.dispose' });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The alarm is silenced on the tap, not left to unmount: unmount only runs
  // once the request comes back and this screen is torn down, so on a slow
  // network it would keep ringing for seconds after the rider decided.
  const accept = async () => {
    if (resolvingRef.current || expiredRef.current) return;
    resolvingRef.current = true;
    setResolving(true);
    cancelTimer();
    await OrderAlert.stop({ source: 'IncomingOrderScreen.accept' });

    const result = await ref.read(incomingOrderControllerProvider.notifier).accept();
    // Losing the race to another partner is the common case here. Say so —
    // otherwise the alert just disappears and no trip starts.
    result?.when({
      success: () => {},
      // No mounted check: accept() clears the offer before returning, so this
      // card is already gone — the guard swallowed every failure and the
      // popup just vanished. The snackbar is app-global.
      failure: (error) => showSnackBar({ message: error.message }),
    });
  };

  const decline = async () => {
    if (resolvingRef.current || expiredRef.current) return;
    resolvingRef.current = true;
    setResolving(true);
    cancelTimer();
    await OrderAlert.stop({ source: 'IncomingOrderScreen.decline' });
    await ref.read(incomingOrderControllerProvider.notifier).decline();
  };

  return (
    <View style={{ flex: 1, backgroundColor: withAlpha(Colors.black, 0.62) }}>
      <ScrollView
        style={{ flex: 1, marginTop: insets.top, marginBottom: insets.bottom }}
        contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 24 }}
      >
        {expired ? (
          <IncomingOrderExpiredCard />
        ) : (
          <IncomingOrderCard
            order={order}
            secondsLeft={secondsLeft}
            totalSeconds={totalSeconds}
            etaMins={etaMins ?? undefined}
            toRestaurantKm={toRestaurantKm}
            busy={resolving}
            onAccept={resolving ? null : () => void accept()}
            onReject={resolving ? null : () => void decline()}
          />
        )}
      </ScrollView>
    </View>
  );
}
