import axios, { type AxiosInstance } from 'axios';
import { Platform } from 'react-native';
import * as Location from 'expo-location';
import { AppConstants } from '../../core/constants/app_constants';

/** One search hit in the address picker. */
export class PlaceSuggestion {
  readonly description: string;
  readonly latitude: number;
  readonly longitude: number;

  constructor(p: { description: string; latitude: number; longitude: number }) {
    this.description = p.description;
    this.latitude = p.latitude;
    this.longitude = p.longitude;
  }
}

/** Result wrapper for GPS location detection and reverse geocoding. */
export class UserLocationResult {
  readonly latitude: number | null;
  readonly longitude: number | null;
  readonly building: string;
  readonly street: string;
  readonly area: string;
  readonly landmark: string;
  readonly city: string;
  readonly state: string;
  readonly pincode: string;
  readonly fullAddress: string;
  readonly error: string | null;

  readonly isPermissionDenied: boolean;
  readonly isPermanentlyDenied: boolean;
  readonly isServiceDisabled: boolean;

  constructor(
    p: {
      latitude?: number | null;
      longitude?: number | null;
      building?: string;
      street?: string;
      area?: string;
      landmark?: string;
      city?: string;
      state?: string;
      pincode?: string;
      fullAddress?: string;
      error?: string | null;
      isPermissionDenied?: boolean;
      isPermanentlyDenied?: boolean;
      isServiceDisabled?: boolean;
    } = {},
  ) {
    this.latitude = p.latitude ?? null;
    this.longitude = p.longitude ?? null;
    this.building = p.building ?? '';
    this.street = p.street ?? '';
    this.area = p.area ?? '';
    this.landmark = p.landmark ?? '';
    this.city = p.city ?? '';
    this.state = p.state ?? '';
    this.pincode = p.pincode ?? '';
    this.fullAddress = p.fullAddress ?? '';
    this.error = p.error ?? null;
    this.isPermissionDenied = p.isPermissionDenied ?? false;
    this.isPermanentlyDenied = p.isPermanentlyDenied ?? false;
    this.isServiceDisabled = p.isServiceDisabled ?? false;
  }

  get isSuccess(): boolean {
    return this.latitude != null && this.longitude != null && this.error == null;
  }
}

function isMap(v: unknown): v is Record<string, any> {
  return v != null && typeof v === 'object' && !Array.isArray(v);
}

function toNum(v: unknown): number | null {
  return typeof v === 'number' ? v : null;
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

const GEOCODE_URL = 'https://maps.googleapis.com/maps/api/geocode/json';

/**
 * Service for requesting location permissions, fetching GPS coordinates,
 * and reverse geocoding coordinates into structured address fields.
 */
export class LocationService {
  private readonly _http: AxiosInstance;

  constructor(http?: AxiosInstance) {
    // A stalled Google lookup must not hold a "locating…" spinner forever.
    this._http = http ?? axios.create({ timeout: 10000 });
  }

  /** Gets current GPS position and reverse geocodes it to a full address. */
  async getCurrentLocationAndAddress(): Promise<UserLocationResult> {
    // 1. Check if location services (GPS) are enabled
    let serviceEnabled = await Location.hasServicesEnabledAsync();
    if (!serviceEnabled && Platform.OS === 'android') {
      // Google's own "Turn on location" box, without leaving the app.
      await Location.enableNetworkProviderAsync().catch(() => {});
      serviceEnabled = await Location.hasServicesEnabledAsync();
    }
    if (!serviceEnabled) {
      return new UserLocationResult({
        isServiceDisabled: true,
        error: 'Location services (GPS) are turned off. Please turn on location services and try again.',
      });
    }

    // 2. Check and request location permission
    // RN: geolocator's denied / deniedForever map onto expo's status +
    // canAskAgain (denied and no longer askable == deniedForever).
    let permission = await Location.getForegroundPermissionsAsync();
    if (permission.status !== Location.PermissionStatus.GRANTED && permission.canAskAgain) {
      permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== Location.PermissionStatus.GRANTED && permission.canAskAgain) {
        return new UserLocationResult({
          isPermissionDenied: true,
          error: 'Location permission was denied.',
        });
      }
    }

    if (permission.status !== Location.PermissionStatus.GRANTED) {
      return new UserLocationResult({
        isPermanentlyDenied: true,
        error: 'Location permission is permanently denied. Please enable it in app settings.',
      });
    }

    // 3. Fetch current GPS position
    let position: Location.LocationObject;
    try {
      // A precise fix from the last minute is the answer at once. Otherwise GPS
      // and network are asked together: GPS gets 3.5 seconds, and indoors,
      // where it can take far longer, the network's answer is used. The pin
      // can still be moved on the map.
      const recent = await Location.getLastKnownPositionAsync({ maxAge: 60000, requiredAccuracy: 50 }).catch(() => null);
      if (recent != null) {
        position = recent;
      } else {
        const gps = withTimeout(Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }), 12000);
        const network = withTimeout(Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }), 8000);
        network.catch(() => {});
        position = await withTimeout(gps, 3500)
          .catch(() => network)
          .catch(() => gps);
      }
    } catch (_) {
      // Fallback to last known position if current fix times out
      const lastKnown = await Location.getLastKnownPositionAsync().catch(() => null);
      if (lastKnown != null) {
        position = lastKnown;
      } else {
        return new UserLocationResult({
          error: 'Could not obtain current location. Please make sure GPS is active.',
        });
      }
    }

    // 4. Reverse geocode coordinates to structured address
    return this.reverseGeocode(position.coords.latitude, position.coords.longitude);
  }

  /**
   * Free-text place search for the address picker.
   *
   * Uses the Geocoding API rather than Places Autocomplete deliberately: this key
   * is already proven against Geocoding (reverse lookup drives the pin), whereas
   * Places is a separately-enabled product and would fail silently if it is not
   * switched on. Geocoding accepts free text and returns several ranked matches,
   * which is enough to find and jump to a place.
   */
  async searchPlaces(query: string, near?: { lat: number; lng: number } | null): Promise<PlaceSuggestion[]> {
    const text = query.trim();
    const key = AppConstants.mapKey;
    if (text.length < 3 || key.length === 0) return [];

    try {
      const response = await this._http.get<Record<string, any>>(GEOCODE_URL, {
        params: {
          address: text,
          key,
          // Bias toward India so a bare locality name resolves somewhere sensible.
          region: 'in',
          components: 'country:IN',
          // Places around the customer first: many towns share a street name.
          ...(near == null
            ? null
            : { bounds: `${near.lat - 0.5},${near.lng - 0.5}|${near.lat + 0.5},${near.lng + 0.5}` }),
        },
      });
      const data = response.data;
      if (data == null || data['status'] !== 'OK') return [];

      const results: unknown[] = Array.isArray(data['results']) ? data['results'] : [];
      return results
        .slice(0, 5)
        .map((raw) => {
          const item = raw as Record<string, any>;
          const geometry = isMap(item['geometry']) ? item['geometry'] : null;
          const loc = isMap(geometry?.['location']) ? geometry!['location'] : null;
          return new PlaceSuggestion({
            description: `${item['formatted_address'] ?? ''}`,
            latitude: toNum(loc?.['lat']) ?? 0,
            longitude: toNum(loc?.['lng']) ?? 0,
          });
        })
        .filter((p) => p.description.length > 0 && (p.latitude !== 0 || p.longitude !== 0));
    } catch (_) {
      return [];
    }
  }

  /**
   * Forward-geocodes a typed address into coordinates.
   *
   * Returns null when the address cannot be resolved, so the caller can decide
   * what to fall back to rather than being handed a silently wrong point.
   */
  async geocodeAddress(address: string): Promise<{ latitude: number; longitude: number } | null> {
    const query = address.trim();
    const key = AppConstants.mapKey;
    if (query.length === 0 || key.length === 0) return null;

    try {
      const response = await this._http.get<Record<string, any>>(GEOCODE_URL, {
        params: { address: query, key },
      });
      const data = response.data;
      if (data == null || data['status'] !== 'OK') return null;

      const results: unknown[] = Array.isArray(data['results']) ? data['results'] : [];
      if (results.length === 0) return null;

      const first = results[0] as Record<string, any>;
      const geometry = isMap(first['geometry']) ? first['geometry'] : null;
      const location = isMap(geometry?.['location']) ? geometry!['location'] : null;
      const lat = toNum(location?.['lat']);
      const lng = toNum(location?.['lng']);
      if (lat == null || lng == null) return null;
      return { latitude: lat, longitude: lng };
    } catch (_) {
      return null;
    }
  }

  /** Reverse geocodes [lat], [lng] into structured address components using Google Geocoding API. */
  async reverseGeocode(lat: number, lng: number): Promise<UserLocationResult> {
    const key = AppConstants.mapKey;
    const fallback = () =>
      new UserLocationResult({
        latitude: lat,
        longitude: lng,
        fullAddress: `Lat: ${lat.toFixed(4)}, Lng: ${lng.toFixed(4)}`,
      });
    if (key.length === 0) {
      return fallback();
    }

    try {
      const response = await this._http.get<Record<string, any>>(GEOCODE_URL, {
        params: {
          latlng: `${lat},${lng}`,
          key,
        },
      });

      const data = response.data;
      const resultsRaw = data?.['results'];
      if (data == null || data['status'] !== 'OK' || !Array.isArray(resultsRaw) || resultsRaw.length === 0) {
        return fallback();
      }

      const results = resultsRaw as unknown[];
      const firstResult = results[0] as Record<string, any>;
      const formattedAddress = `${firstResult['formatted_address'] ?? ''}`;
      const components: unknown[] = Array.isArray(firstResult['address_components'])
        ? firstResult['address_components']
        : [];

      let buildingNumber = '';
      let route = '';
      let sublocality = '';
      let locality = '';
      let stateName = '';
      let postalCode = '';
      let landmarkName = '';

      for (const item of components) {
        if (isMap(item)) {
          const types: string[] = Array.isArray(item['types']) ? (item['types'] as string[]) : [];
          const longName = `${item['long_name'] ?? ''}`;

          if (types.includes('street_number') || types.includes('premise') || types.includes('subpremise')) {
            buildingNumber = longName;
          } else if (types.includes('route')) {
            route = longName;
          } else if (
            types.includes('sublocality') ||
            types.includes('sublocality_level_1') ||
            types.includes('neighborhood')
          ) {
            if (sublocality.length === 0) sublocality = longName;
          } else if (types.includes('locality') || types.includes('administrative_area_level_2')) {
            if (locality.length === 0) locality = longName;
          } else if (types.includes('administrative_area_level_1')) {
            stateName = longName;
          } else if (types.includes('postal_code')) {
            postalCode = longName;
          } else if (types.includes('point_of_interest') || types.includes('establishment')) {
            landmarkName = longName;
          }
        }
      }

      const streetCombined = [buildingNumber, route].filter((s) => s.length > 0).join(' ');

      return new UserLocationResult({
        latitude: lat,
        longitude: lng,
        // Only a real house/building number. A city or area pick has none, and
        // the field used to get the literal word "Building" (or the street
        // name again) for every such place; the customer types it instead.
        building: buildingNumber,
        street: route.length > 0 ? route : streetCombined,
        // The locality alone: city and state have their own fields, and the area
        // is saved in the street line, where they would read twice.
        area: sublocality,
        landmark: landmarkName,
        city: locality,
        state: stateName,
        pincode: postalCode,
        fullAddress: formattedAddress,
      });
    } catch (_) {
      return fallback();
    }
  }
}
