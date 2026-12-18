import React, { useEffect, useRef, useState } from 'react';
import { AppState, Pressable, View } from 'react-native';
import * as Location from 'expo-location';
import MapView, { Polygon, PROVIDER_GOOGLE, type LatLng } from 'react-native-maps';

import { MapStyles } from '../../../../core/constants/map_styles';
import { ApiEndpoints } from '../../../../core/network/api_endpoints';
import { dioProvider } from '../../../../core/network/dio_client';
import { fcmServiceProvider } from '../../../../core/services/fcm_service';
import { HapticService } from '../../../../core/services/haptic_service';
import { useProviderRef } from '../../../../core/state/riverpod';
import { AppColors, useAppPalette } from '../../../../core/theme/app_colors';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { Icon } from '../../../../ui/Icon';
import { h, r, sp, w } from '../../../../ui/screen_util';
import { Text } from '../../../../ui/Text';

type Json = Record<string, any>;

interface Zone {
  id: string;
  name: string;
  color: string;
  points: LatLng[];
  isHome: boolean;
}

export interface ServiceArea {
  zones: Zone[];
  /** The main zone around the rider's small zones, drawn faintly. */
  mainZone: Zone | null;
  cohort: { name: string; code: string; isActive: boolean } | null;
}

/** A zone the map can draw, or null: a polygon needs three real points. */
function parseZone(z: Json | null | undefined): Zone | null {
  const points = (Array.isArray(z?.coordinates) ? (z.coordinates as Json[]) : [])
    .map((c) => ({ latitude: Number(c?.latitude ?? NaN), longitude: Number(c?.longitude ?? NaN) }))
    .filter((p) => Number.isFinite(p.latitude) && Number.isFinite(p.longitude));
  if (z == null || points.length < 3) return null;
  return {
    id: String(z.id),
    name: String(z.name ?? ''),
    color: /^#[0-9a-f]{6}$/i.test(String(z.color)) ? String(z.color) : AppColors.primary,
    points,
    isHome: z.isHomeZone === true,
  };
}

/** `GET /food/delivery/service-area` (DELIVERY_API_SPEC.md). */
export function parseServiceArea(data: Json): ServiceArea {
  const cohort = data.cohort as Json | null | undefined;
  return {
    zones: ((data.zones ?? []) as Json[]).map(parseZone).filter((z): z is Zone => z != null),
    mainZone: parseZone(data.mainZone),
    cohort:
      cohort == null
        ? null
        : { name: String(cohort.name ?? ''), code: String(cohort.code ?? ''), isActive: cohort.isActive !== false },
  };
}

const mapStyle = JSON.parse(MapStyles.mutedGrey);
/** Shown until there is a zone or a GPS fix to centre on. */
const INDIA = { latitude: 22, longitude: 79, latitudeDelta: 28, longitudeDelta: 28 };
// Room for the chips on top and the buttons on the right.
const EDGE = { top: 70, right: 80, bottom: 40, left: 40 };

/**
 * Home's map, filling the screen: the boundaries of the rider's own zones and
 * cohort, as set by admin, with the rider's position. Orders are only offered
 * from these zones.
 *
 * Reloads on app resume and when an admin changes the area (push
 * `service_area_updated`).
 */
export function ServiceAreaMap({ isOnline }: { isOnline: boolean }) {
  const ref = useProviderRef();
  const c = useAppPalette();
  const mapRef = useRef<MapView | null>(null);
  const [area, setArea] = useState<ServiceArea | null>(null);
  const [failed, setFailed] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [satellite, setSatellite] = useState(false);
  // The blue dot can only be switched on once location is allowed, and the
  // startup prompt may be answered after this map is on screen.
  const [canLocate, setCanLocate] = useState(false);

  const load = async () => {
    try {
      const res = await ref.read(dioProvider).get(ApiEndpoints.serviceArea);
      setArea(parseServiceArea(res.data.data));
      setFailed(false);
    } catch {
      setFailed(true); // an area already on screen stays
    }
  };
  const checkLocation = () =>
    void Location.getForegroundPermissionsAsync()
      .then((p) => setCanLocate(p.granted))
      .catch(() => {});

  useEffect(() => {
    void load();
    checkLocation();
    const resumed = AppState.addEventListener('change', (next) => {
      if (next !== 'active') return;
      checkLocation();
      void load();
    });
    const push = ref.read(fcmServiceProvider).onNotificationReceived.listen((data: Json) => {
      if (data['type'] === 'service_area_updated') void load();
    });
    return () => {
      resumed.remove();
      push.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const zones = area?.zones ?? [];

  const showMe = async () => {
    const pos = canLocate ? await Location.getLastKnownPositionAsync().catch(() => null) : null;
    if (pos == null) return false;
    const { latitude, longitude } = pos.coords;
    mapRef.current?.animateToRegion({ latitude, longitude, latitudeDelta: 0.02, longitudeDelta: 0.02 });
    return true;
  };

  const showWholeArea = async (animated: boolean) => {
    const points = zones.flatMap((z) => z.points);
    if (points.length === 0) return void (await showMe());
    mapRef.current?.fitToCoordinates(points, { edgePadding: EDGE, animated });
  };

  // Only when the area itself changes: a reload must not undo the rider's panning.
  const areaKey = JSON.stringify(zones.map((z) => z.points));
  useEffect(() => {
    if (mapReady && area != null) void showWholeArea(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapReady, areaKey, area != null, canLocate]);

  const cohort = area?.cohort ?? null;
  const notice =
    area == null
      ? failed
        ? "Couldn't load your service area. Tap to retry."
        : 'Loading your service area…'
      : cohort != null && !cohort.isActive
        ? 'Your cohort is switched off, so no new orders will come right now.'
        : zones.length === 0
          ? 'No zone is assigned to you yet. Please contact support.'
          : null;
  const areaName =
    cohort != null
      ? [cohort.name, cohort.code].filter(Boolean).join(' · ')
      : zones.map((z) => z.name).filter(Boolean).join(', ');

  const chip = { borderRadius: 999, paddingHorizontal: w(14), paddingVertical: h(7), elevation: 3 } as const;
  const fab = (icon: string, label: string, onPress: () => void, primary = false) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      onPress={() => {
        HapticService.light();
        onPress();
      }}
      style={{
        width: w(primary ? 56 : 48),
        height: w(primary ? 56 : 48),
        borderRadius: primary ? r(16) : 999,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: primary ? AppColors.primary : Colors.white,
        elevation: 4,
      }}
    >
      <Icon name={icon} size={sp(primary ? 26 : 22)} color={primary ? Colors.white : '#1F2937'} />
    </Pressable>
  );

  return (
    <View style={{ flex: 1 }}>
      <MapView
        ref={mapRef}
        style={{ flex: 1 }}
        provider={PROVIDER_GOOGLE}
        initialRegion={INDIA}
        onMapReady={() => setMapReady(true)}
        mapType={satellite ? 'hybrid' : 'standard'}
        customMapStyle={satellite ? undefined : mapStyle}
        showsUserLocation={canLocate}
        showsMyLocationButton={false}
        showsCompass={false}
        toolbarEnabled={false}
        rotateEnabled={false}
        pitchEnabled={false}
      >
        {area?.mainZone != null && (
          <Polygon
            coordinates={area.mainZone.points}
            strokeColor={withAlpha(area.mainZone.color, 0.5)}
            fillColor={withAlpha(area.mainZone.color, 0.05)}
            strokeWidth={1}
            zIndex={1}
          />
        )}
        {zones.map((z) => (
          <Polygon
            key={z.id}
            coordinates={z.points}
            strokeColor={z.color}
            fillColor={withAlpha(z.color, z.isHome ? 0.25 : 0.14)}
            strokeWidth={z.isHome ? 4 : 2}
            zIndex={z.isHome ? 3 : 2}
          />
        ))}
      </MapView>

      {/* Top: the rider's area on the left, online state on the right. */}
      <View pointerEvents="box-none" style={{ position: 'absolute', top: h(12), left: w(12), right: w(12), flexDirection: 'row', alignItems: 'flex-start' }}>
        <View style={{ flex: 1, alignItems: 'flex-start' }}>
          {(notice != null || areaName.length > 0) && (
            <Pressable
              disabled={!(area == null && failed)}
              onPress={() => void load()}
              style={{ ...chip, maxWidth: '95%', backgroundColor: c.surface, flexDirection: 'row', alignItems: 'center' }}
            >
              <Icon name="location_on_rounded" size={sp(16)} color={AppColors.primary} />
              <Text numberOfLines={2} style={{ flexShrink: 1, marginLeft: w(4), fontSize: sp(12), fontWeight: '700', color: c.textPrimary }}>
                {notice ?? areaName}
              </Text>
            </Pressable>
          )}
        </View>
        <View style={{ ...chip, marginLeft: w(8), backgroundColor: isOnline ? AppColors.online : '#374151' }}>
          <Text style={{ fontSize: sp(13), fontWeight: '800', color: Colors.white }}>{isOnline ? 'Online' : 'Offline'}</Text>
        </View>
      </View>

      {/* Right: my position, the whole area, map / satellite. */}
      <View pointerEvents="box-none" style={{ position: 'absolute', right: w(14), bottom: h(18), alignItems: 'center', gap: h(12) }}>
        {fab('my_location_rounded', 'Show my location', () => void showMe())}
        {fab('zoom_out_map_rounded', 'Show my whole service area', () => void showWholeArea(true))}
        {fab('layers_rounded', satellite ? 'Show the plain map' : 'Show satellite view', () => setSatellite((v) => !v), true)}
      </View>
    </View>
  );
}
