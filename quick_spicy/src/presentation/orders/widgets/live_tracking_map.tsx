import React, { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import MapView, { Marker, Polyline, PROVIDER_GOOGLE, type LatLng, type MapStyleElement } from 'react-native-maps';
import Svg, { Circle, Path } from 'react-native-svg';
import { MapStyles } from '../../../core/utils/map_styles';
import { Icon } from '../../../ui/Icon';
import { AppColors, Colors } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import type { PointLatLng } from '../viewmodels/order_tracking_viewmodel';

/**
 * Compass bearing from [a] to [b], in degrees clockwise from north.
 *
 * Used to point the bike along its direction of travel. The heading reported by
 * the rider's device is unreliable for this: it is 0 when stationary and reflects
 * however the phone happens to be lying. Deriving it from consecutive positions
 * always matches the drawn movement.
 */
export function bearingBetween(a: LatLng, b: LatLng): number {
  const lat1 = (a.latitude * Math.PI) / 180;
  const lat2 = (b.latitude * Math.PI) / 180;
  const dLon = ((b.longitude - a.longitude) * Math.PI) / 180;
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return (((Math.atan2(y, x) * 180) / Math.PI + 360) % 360 + 360) % 360;
}

/**
 * Index of the route vertex nearest [rider], searching only from [from]
 * onward so progress along the route is monotonic — a route that doubles back
 * near an earlier stretch must not snap the drawn line backwards.
 *
 * Squared degree distance is enough to pick a nearest vertex at city scale.
 * [maxLookahead] bounds how far forward to scan: unbounded when a fresh position
 * arrives (it can jump a long way); a short window per animation frame.
 */
export function nearestRouteIndexAhead(
  route: LatLng[],
  rider: LatLng,
  from: number,
  { maxLookahead }: { maxLookahead?: number } = {},
): number {
  if (route.length === 0) return 0;
  const start = Math.max(0, Math.min(from, route.length - 1));
  const end = maxLookahead == null ? route.length : Math.max(0, Math.min(start + maxLookahead, route.length));
  let bestIdx = start;
  let bestDist = Infinity;
  for (let i = start; i < end; i++) {
    const dLat = route[i].latitude - rider.latitude;
    const dLng = route[i].longitude - rider.longitude;
    const d = dLat * dLat + dLng * dLng;
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  return bestIdx;
}

export interface LiveTrackingMapProps {
  /**
   * The rider's position, or null when it isn't known.
   *
   * Null is a first-class state, not a gap to paper over: substituting the
   * restaurant's coordinates put a bike on the restaurant before any rider had
   * accepted and made the route trim delete the whole pre-pickup line. Pass null
   * and those features simply switch off.
   */
  riderLat: number | null;
  riderLng: number | null;
  heading: number;
  restaurantLat?: number | null;
  restaurantLng?: number | null;
  customerLat?: number | null;
  customerLng?: number | null;

  /** Server route, already decoded by the view model. */
  routePoints?: PointLatLng[];

  /**
   * RN: Flutter gave the map an EagerGestureRecognizer so pinches inside the
   * page's scroll view reached it. Here the parent ScrollView is told to stop
   * scrolling while a finger is on the map.
   */
  onGestureActive?: (active: boolean) => void;
}

type PolylineSpec = {
  id: string;
  color: string;
  width: number;
  points: LatLng[];
  dashed?: number[];
  geodesic?: boolean;
};

/** Correction for the artwork's own orientation: bike.webp is drawn facing DOWN. */
const ICON_HEADING_OFFSET = 180.0;
/** ~20fps repaint cap while gliding. */
const MIN_PAINT_GAP = 50;
/** Floor and ceiling for the glide. */
const MIN_LEG_DURATION = 900;
const MAX_LEG_DURATION = 12000;

const BIKE = require('../../../../assets/images/bike.webp');

function parseMapStyle(): MapStyleElement[] {
  const s: unknown = (MapStyles as any).mutedGrey;
  if (Array.isArray(s)) return s as MapStyleElement[];
  try {
    return JSON.parse(String(s)) as MapStyleElement[];
  } catch {
    return [];
  }
}
const MUTED_GREY = parseMapStyle();

/**
 * Live tracking map for an in-progress order.
 *
 * Draws the view model's already-decoded route (`routePoints`) plus the rider's
 * live position:
 *  * the route is decoded ONCE per route change, and only re-trimmed on a
 *    location update;
 *  * the rider marker animates between position updates rather than teleporting;
 *  * the camera follows the rider;
 *  * the map is created once — only the marker/polyline layers update.
 */
export function LiveTrackingMap(props: LiveTrackingMapProps) {
  const { riderLat, riderLng, restaurantLat = null, restaurantLng = null, customerLat = null, customerLng = null } =
    props;
  const routePoints = props.routePoints ?? EMPTY_POINTS;
  const hasRider = riderLat != null && riderLng != null;
  const isDark = useAppTheme().isDark;

  const [, force] = useReducer((n: number) => n + 1, 0);
  const mapRef = useRef<MapView | null>(null);
  const mapReady = useRef(false);
  const mounted = useRef(true);
  const propsRef = useRef(props);
  propsRef.current = props;
  const hasRiderRef = useRef(hasRider);
  hasRiderRef.current = hasRider;

  /** Where to point the camera when it is first created — the first coordinate we actually have. */
  const cameraTarget = (): LatLng => {
    if (hasRider) return { latitude: riderLat!, longitude: riderLng! };
    if (restaurantLat != null && restaurantLng != null) return { latitude: restaurantLat, longitude: restaurantLng };
    if (customerLat != null && customerLng != null) return { latitude: customerLat, longitude: customerLng };
    if (routePoints.length > 0) return { latitude: routePoints[0].latitude, longitude: routePoints[0].longitude };
    // Nothing at all to show. Centre of India, zoomed out — obviously not a
    // specific place, which is the honest signal here.
    return { latitude: 20.5937, longitude: 78.9629 };
  };

  // ---- Mutable state (the Flutter State's fields) ----
  const s = useRef<{
    initialized: boolean;
    frozenInitialCamera: { center: LatLng; zoom: number; heading: number; pitch: number };
    bearing: number;
    lastPaint: number;
    lastPositionAt: number | null;
    from: LatLng;
    to: LatLng;
    current: LatLng;
    polylines: PolylineSpec[];
    routeSignature: string;
    route: LatLng[];
    progressIndex: number;
    anim: { raf: number; start: number; duration: number; value: number; running: boolean };
  } | null>(null);
  if (s.current == null) {
    const c = cameraTarget();
    s.current = {
      initialized: false,
      // Frozen at first build: the map only reads it when it is created.
      frozenInitialCamera: { center: c, zoom: 15, heading: 0, pitch: 0 },
      bearing: 0,
      lastPaint: 0,
      lastPositionAt: null,
      from: c,
      to: c,
      current: c,
      polylines: [],
      routeSignature: '',
      route: [],
      progressIndex: 0,
      anim: { raf: 0, start: 0, duration: MIN_LEG_DURATION, value: 0, running: false },
    };
  }
  const st = s.current;

  const [isAutoFollowEnabled, setAutoFollow] = useState(true);
  const autoFollowRef = useRef(true);
  autoFollowRef.current = isAutoFollowEnabled;

  // Restaurant/customer pins and the bike only need snapshotting until drawn.
  const [pinsTrack, setPinsTrack] = useState(true);
  const [bikeTrack, setBikeTrack] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => mounted.current && setPinsTrack(false), 1000);
    return () => clearTimeout(t);
  }, [restaurantLat, restaurantLng, customerLat, customerLng]);

  /** How long to spend gliding to the next position: as long as the last gap took. */
  const durationForNextLeg = (): number => {
    const previous = st.lastPositionAt;
    st.lastPositionAt = Date.now();
    if (previous == null) return MIN_LEG_DURATION;
    const gap = st.lastPositionAt - previous;
    if (gap < MIN_LEG_DURATION) return MIN_LEG_DURATION;
    if (gap > MAX_LEG_DURATION) return MAX_LEG_DURATION;
    return gap;
  };

  // ---- Polylines ----

  const routePolyline = (points: LatLng[]): PolylineSpec[] => {
    if (points.length < 2) return [];
    return [{ id: 'route', color: AppColors.primary, width: 5, points, geodesic: true }];
  };

  /**
   * Dotted arc from the restaurant to the delivery address, shown while no road
   * route exists yet. Curved and dotted on purpose: a straight solid line would
   * look like a route; this reads as a link between two places.
   */
  const pendingPolyline = (): PolylineSpec[] => {
    const p = propsRef.current;
    const aLat = p.restaurantLat;
    const aLng = p.restaurantLng;
    const bLat = p.customerLat;
    const bLng = p.customerLng;
    if (aLat == null || aLng == null || bLat == null || bLng == null) return [];

    // Quadratic bezier bowed perpendicular to the straight line.
    const dLat = bLat - aLat;
    const dLng = bLng - aLng;
    const ctrl = { latitude: (aLat + bLat) / 2 - dLng * 0.18, longitude: (aLng + bLng) / 2 + dLat * 0.18 };

    const steps = 48;
    const arc: LatLng[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const u = 1 - t;
      arc.push({
        latitude: u * u * aLat + 2 * u * t * ctrl.latitude + t * t * bLat,
        longitude: u * u * aLng + 2 * u * t * ctrl.longitude + t * t * bLng,
      });
    }
    // PatternItem.dot + gap(14) → a short dash with round caps.
    return [{ id: 'pending_route', color: '#9AA0A6', width: 4, points: arc, dashed: [1, 14] }];
  };

  /** Redraws the route starting at the rider rather than at its original origin. */
  const trimToRider = () => {
    if (st.route.length === 0) {
      st.polylines = pendingPolyline();
      return;
    }
    // No genuine rider fix → draw the route untouched.
    if (!hasRiderRef.current) {
      st.progressIndex = 0;
      st.polylines = routePolyline(st.route);
      return;
    }
    const p = propsRef.current;
    const rider = { latitude: p.riderLat!, longitude: p.riderLng! };
    st.progressIndex = nearestRouteIndexAhead(st.route, rider, st.progressIndex);
    const remaining = st.route.slice(st.progressIndex);
    // Nearly-consumed route: fall back to the full line rather than blanking the map.
    st.polylines = routePolyline(remaining.length < 2 ? st.route : remaining);
  };

  const fitBounds = async () => {
    const map = mapRef.current;
    if (map == null || !mapReady.current) return;
    const p = propsRef.current;
    const pts: LatLng[] = [];
    // Without a fix these would be the restaurant's coordinates, so leave them out.
    if (hasRiderRef.current) pts.push({ latitude: p.riderLat!, longitude: p.riderLng! });
    if (p.restaurantLat != null && p.restaurantLng != null)
      pts.push({ latitude: p.restaurantLat, longitude: p.restaurantLng });
    if (p.customerLat != null && p.customerLng != null) pts.push({ latitude: p.customerLat, longitude: p.customerLng });
    // Only the untravelled remainder of the route.
    if (st.route.length > 0) pts.push(...st.route.slice(st.progressIndex));
    if (pts.length < 2) return;

    if (__DEV__) {
      let minLat = pts[0].latitude;
      let maxLat = pts[0].latitude;
      let minLng = pts[0].longitude;
      let maxLng = pts[0].longitude;
      for (const q of pts) {
        minLat = Math.min(minLat, q.latitude);
        maxLat = Math.max(maxLat, q.latitude);
        minLng = Math.min(minLng, q.longitude);
        maxLng = Math.max(maxLng, q.longitude);
      }
      console.log(
        `[MAP] Fitting camera to ${pts.length} points (${(p.routePoints ?? []).length} from route) — ` +
          `bounds=(${minLat},${minLng})-(${maxLat},${maxLng})`,
      );
    }
    map.fitToCoordinates(pts, { edgePadding: { top: 56, right: 56, bottom: 56, left: 56 }, animated: true });
  };

  const rebuildPolyline = () => {
    // Hash the endpoints too, not just the count: a re-cut route can come back
    // with the same number of points.
    const pts = propsRef.current.routePoints ?? EMPTY_POINTS;
    const sig =
      pts.length === 0
        ? ''
        : `${pts.length}|${pts[0].latitude}|${pts[0].longitude}|${pts[pts.length - 1].latitude}|${pts[pts.length - 1].longitude}`;
    const routeChanged = sig !== st.routeSignature;
    if (!routeChanged && st.polylines.length > 0) {
      trimToRider();
      return;
    }
    // Track the ROAD route, not polylines: the pending arc populates those too.
    const hadRoadRoute = st.route.length > 0;
    st.routeSignature = sig;
    st.progressIndex = 0;

    if (pts.length === 0) {
      if (__DEV__) console.log('[MAP] No road route yet — drawing pending arc');
      st.route = [];
      st.polylines = pendingPolyline();
      return;
    }

    st.route = pts.map((q) => ({ latitude: q.latitude, longitude: q.longitude }));
    trimToRider();
    if (__DEV__) console.log(`[MAP] Route loaded: ${st.route.length} points`);

    // The route just arrived (or changed) — re-fit the camera so the whole path is visible.
    if (!hadRoadRoute && mapRef.current != null && mapReady.current) {
      requestAnimationFrame(() => void fitBounds());
    }
  };

  // ---- Glide animation ----

  const onTick = (value: number, elapsed: number) => {
    const t = value; // Curves.linear
    const next = {
      latitude: st.from.latitude + (st.to.latitude - st.from.latitude) * t,
      longitude: st.from.longitude + (st.to.longitude - st.from.longitude) * t,
    };

    // 1e-6 degrees is ~10cm; and >20 repaints a second buys nothing. The final
    // frame is never skipped, so the marker always lands on the reported position.
    const isLastFrame = value >= 1.0;
    const movedEnough =
      Math.abs(next.latitude - st.current.latitude) > 1e-6 || Math.abs(next.longitude - st.current.longitude) > 1e-6;
    if (!isLastFrame) {
      if (!movedEnough) return;
      if (elapsed - st.lastPaint < MIN_PAINT_GAP) return;
      st.lastPaint = elapsed;
    }

    st.current = next;
    // Wipe the line as the marker glides; rebuilt only when the index changes.
    if (hasRiderRef.current && st.route.length > 0) {
      const advanced = nearestRouteIndexAhead(st.route, st.current, st.progressIndex, { maxLookahead: 48 });
      if (advanced !== st.progressIndex) {
        st.progressIndex = advanced;
        st.polylines = routePolyline(st.route.slice(st.progressIndex));
      }
    }

    // Never follow a placeholder position.
    if (autoFollowRef.current && hasRiderRef.current && mapReady.current) {
      mapRef.current?.setCamera({ center: st.current });
    }
    if (mounted.current) force();
  };

  const stopAnim = () => {
    if (st.anim.raf) cancelAnimationFrame(st.anim.raf);
    st.anim.raf = 0;
    st.anim.running = false;
  };

  const startAnim = (duration: number) => {
    stopAnim();
    st.anim.duration = duration;
    st.anim.start = 0;
    st.anim.value = 0;
    st.anim.running = true;
    const frame = (now: number) => {
      if (!st.anim.running) return;
      if (st.anim.start === 0) st.anim.start = now;
      const elapsed = now - st.anim.start;
      const value = Math.min(1, elapsed / st.anim.duration);
      st.anim.value = value;
      onTick(value, elapsed);
      if (value >= 1) {
        st.anim.running = false;
        st.anim.raf = 0;
        return;
      }
      st.anim.raf = requestAnimationFrame(frame);
    };
    st.anim.raf = requestAnimationFrame(frame);
  };

  // ---- initState / didUpdateWidget ----

  const prev = useRef<LiveTrackingMapProps | null>(null);
  if (!st.initialized) {
    st.initialized = true;
    rebuildPolyline();
  }

  useEffect(() => {
    const old = prev.current;
    prev.current = props;
    if (old == null) return; // initState already handled it

    const oldHasRider = old.riderLat != null && old.riderLng != null;
    if (hasRider) {
      const target = { latitude: riderLat!, longitude: riderLng! };
      if (!oldHasRider) {
        // FIRST real fix: snap, never animate — the previous position was only a
        // camera placeholder (usually the restaurant).
        stopAnim();
        // Seed the interval clock so the first glide has a real gap to measure.
        st.lastPositionAt = Date.now();
        st.current = target;
        st.from = target;
        st.to = target;
        // Re-frame now that there is something real to frame.
        requestAnimationFrame(() => void fitBounds());
      } else if (target.latitude !== st.to.latitude || target.longitude !== st.to.longitude) {
        // Subsequent updates animate, so the marker glides instead of teleporting.
        st.from = st.current;
        st.to = target;
        // Point the bike along the leg it is about to travel.
        st.bearing = bearingBetween(st.from, st.to);
        st.lastPaint = 0;
        startAnim(durationForNextLeg());
      }
    }

    if (
      old.restaurantLat !== restaurantLat ||
      old.restaurantLng !== restaurantLng ||
      old.customerLat !== customerLat ||
      old.customerLng !== customerLng
    ) {
      setPinsTrack(true);
    }

    // Always call: it self-guards, re-decoding only when the route identity
    // actually changed and otherwise just re-trimming to the rider's new position.
    rebuildPolyline();
    force();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [riderLat, riderLng, props.heading, restaurantLat, restaurantLng, customerLat, customerLng, routePoints]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      stopAnim();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const zoomBy = async (delta: number) => {
    const map = mapRef.current;
    if (map == null) return;
    try {
      const cam = await map.getCamera();
      map.animateCamera({ zoom: (cam.zoom ?? 15) + delta });
    } catch {
      // map not ready
    }
  };

  const recenterRider = async () => {
    setAutoFollow(true);
    autoFollowRef.current = true;
    await fitBounds();
  };

  /** Dotted link from the rider to the head of the remaining route. */
  const connectorPolyline = (): PolylineSpec[] => {
    if (!hasRider || st.route.length === 0) return [];
    if (st.progressIndex >= st.route.length) return [];
    const head = st.route[st.progressIndex];
    // ~1e-5 degrees is roughly a metre; below that the marker covers the gap.
    const apart =
      Math.abs(head.latitude - st.current.latitude) > 1e-5 || Math.abs(head.longitude - st.current.longitude) > 1e-5;
    if (!apart) return [];
    return [
      {
        id: 'route_connector',
        color: AppColors.primary,
        width: 4,
        points: [st.current, head],
        dashed: [1, 10],
        geodesic: true,
      },
    ];
  };

  const polylines = [...st.polylines, ...connectorPolyline()];

  const staticMarkers = useMemo(
    () => (
      <>
        {restaurantLat != null && restaurantLng != null && (
          <Marker
            key="restaurant"
            identifier="restaurant"
            coordinate={{ latitude: restaurantLat, longitude: restaurantLng }}
            // Anchored at the tail tip so the pin points at the actual coordinate.
            anchor={{ x: 0.5, y: 1.0 }}
            title="Restaurant"
            tracksViewChanges={pinsTrack}
          >
            <PinIcon icon="restaurant_rounded" color={AppColors.primary} />
          </Marker>
        )}
        {customerLat != null && customerLng != null && (
          <Marker
            key="customer"
            identifier="customer"
            coordinate={{ latitude: customerLat, longitude: customerLng }}
            anchor={{ x: 0.5, y: 1.0 }}
            title="Your address"
            tracksViewChanges={pinsTrack}
          >
            <PinIcon icon="home_rounded" color="#1BA672" />
          </Marker>
        )}
      </>
    ),
    [restaurantLat, restaurantLng, customerLat, customerLng, pinsTrack],
  );

  return (
    <View
      style={{ flex: 1 }}
      onTouchStart={() => props.onGestureActive?.(true)}
      onTouchEnd={() => props.onGestureActive?.(false)}
      onTouchCancel={() => props.onGestureActive?.(false)}
    >
      <MapView
        ref={mapRef}
        style={StyleSheet.absoluteFill}
        provider={PROVIDER_GOOGLE}
        customMapStyle={MUTED_GREY}
        // Pickup and drop a few metres apart would zoom past the street level
        // into blank grey blocks.
        maxZoomLevel={18}
        initialCamera={st.frozenInitialCamera}
        showsUserLocation={false}
        showsMyLocationButton={false}
        zoomControlEnabled={false}
        zoomEnabled
        scrollEnabled
        pitchEnabled
        rotateEnabled
        toolbarEnabled={false}
        showsCompass
        liteMode={false}
        onRegionChange={() => {
          // onCameraMoveStarted
          if (autoFollowRef.current) {
            autoFollowRef.current = false;
            setAutoFollow(false);
          }
        }}
        onMapReady={() => {
          mapReady.current = true;
          requestAnimationFrame(() => void fitBounds());
        }}
      >
        {/* Only ever drawn for a real rider position. */}
        {hasRider && (
          <Marker
            key="rider"
            identifier="rider"
            coordinate={st.current}
            // Derived from movement, not the device heading — see bearingBetween.
            rotation={(st.bearing + ICON_HEADING_OFFSET) % 360}
            anchor={{ x: 0.5, y: 0.5 }}
            flat
            title="Delivery partner"
            tracksViewChanges={bikeTrack}
          >
            <Image
              source={BIKE}
              style={{ width: 48, height: 48 }}
              resizeMode="contain"
              onLoad={() => setTimeout(() => mounted.current && setBikeTrack(false), 300)}
              onError={(e) => console.log(`Error loading bike marker icon: ${e.nativeEvent.error}`)}
            />
          </Marker>
        )}
        {staticMarkers}
        {polylines.map((p) => (
          <Polyline
            key={p.id}
            coordinates={p.points}
            strokeColor={p.color}
            strokeWidth={p.width}
            lineCap="round"
            lineJoin="round"
            geodesic={p.geodesic}
            lineDashPattern={p.dashed}
          />
        ))}
      </MapView>

      {/* Floating Zoom In / Zoom Out / Recenter Control Buttons */}
      <View style={{ position: 'absolute', right: 12, bottom: 24 }}>
        <MapControlButton icon="add_rounded" isDark={isDark} onTap={() => void zoomBy(1)} />
        <View style={{ height: 8 }} />
        <MapControlButton icon="remove_rounded" isDark={isDark} onTap={() => void zoomBy(-1)} />
        <View style={{ height: 8 }} />
        <MapControlButton
          icon="center_focus_strong_rounded"
          isDark={isDark}
          isActive={isAutoFollowEnabled}
          onTap={() => void recenterRider()}
        />
      </View>
    </View>
  );
}

const EMPTY_POINTS: PointLatLng[] = [];

/**
 * Restaurant/customer pin: a Material glyph in a teardrop (96x122 canvas drawn
 * at imagePixelRatio 3 → 32 x 40.7 logical px).
 */
function PinIcon({ icon, color }: { icon: string; color: string }) {
  const scale = 1 / 3;
  const W = 96;
  const H = 122;
  const R = 44;
  const cx = W / 2;
  const cy = R + 4;
  const tail = `M ${W / 2 - 14} ${cy + R - 10} L ${W / 2} ${H} L ${W / 2 + 14} ${cy + R - 10} Z`;
  return (
    <View style={{ width: W * scale, height: H * scale }}>
      <Svg width={W * scale} height={H * scale} viewBox={`0 0 ${W} ${H}`}>
        {/* Soft drop shadow (blur 6 approximated by stacked translucent rings). */}
        <Circle cx={cx} cy={cy + 4} r={R + 3} fill="rgba(0,0,0,0.06)" />
        <Circle cx={cx} cy={cy + 4} r={R} fill="rgba(0,0,0,0.16)" />
        <Path d={tail} fill={color} />
        <Circle cx={cx} cy={cy} r={R} fill={Colors.white} />
        <Circle cx={cx} cy={cy} r={R - 5} fill={color} />
      </Svg>
      <View
        style={{
          position: 'absolute',
          left: 0,
          width: W * scale,
          top: (cy - R / 2) * scale,
          height: R * scale,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name={icon} size={R * scale} color={Colors.white} />
      </View>
    </View>
  );
}

function MapControlButton({
  icon,
  isDark,
  isActive = false,
  onTap,
}: {
  icon: string;
  isDark: boolean;
  isActive?: boolean;
  onTap: () => void;
}) {
  return (
    <Pressable onPress={onTap} style={{ borderRadius: 12 }}>
      <View
        style={{
          width: 38,
          height: 38,
          borderRadius: 12,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: isActive ? AppColors.primary : isDark ? '#2C2C2C' : Colors.white,
          shadowColor: '#000000',
          shadowOpacity: 0.25,
          shadowRadius: 3,
          shadowOffset: { width: 0, height: 2 },
          elevation: 3,
          borderWidth: 1,
          borderColor: isActive ? AppColors.primary : isDark ? '#383838' : '#E2E4E8',
        }}
      >
        <Icon name={icon} color={isActive ? Colors.white : isDark ? Colors.white : '#1E1E1E'} size={20} />
      </View>
    </Pressable>
  );
}
