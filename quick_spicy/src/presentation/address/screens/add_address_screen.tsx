import React, { useEffect, useReducer, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  View,
  type LayoutChangeEvent,
  type TextInput as RNTextInput,
  type TextInputProps,
} from 'react-native';
import MapView, { PROVIDER_GOOGLE, type MapType, type Region } from 'react-native-maps';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { backOr } from '../../navigation/back_navigation';
import { Haptics } from '../../../core/utils/haptics';
import { AddressModel } from '../../../data/models/address_model';

import { catalogRemoteDataSourceProvider } from '../../../di/catalog_providers';
import { locationServiceProvider } from '../../../di/location_providers';
import type { PlaceSuggestion } from '../../../platform/location/location_service';
import { AppColors, Colors, usePalette, withAlpha } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import { AppSnackbar } from '../../common_widgets/app_snackbar';
import { OutOfZoneNotice } from '../../common_widgets/out_of_zone_notice';
import { authViewModelProvider } from '../../auth/viewmodels/auth_viewmodel';
import { RouteNames } from '../../navigation/route_names';
import { addressViewModelProvider } from '../viewmodels/address_viewmodel';
import { Text, TextInput } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';
import { buildLocation, router } from '../../../ui/router';
import { showDialog } from '../../../ui/overlay';
import { useProviderRef } from '../../../core/state/riverpod';

export interface AddAddressScreenProps {
  /// Adding the address of someone the customer is ordering for: saved to the
  /// address book but not made the customer's own selected address, and
  /// handed back to checkout (`router.pop` with the [AddressModel]).
  forSomeoneElse?: boolean;

  /// Opens already pinned and filled at the phone's position — checkout sends
  /// a customer here when they browsed by "current location".
  startAtCurrentLocation?: boolean;

  /// A saved address to change, instead of adding a new one.
  editing?: AddressModel;
}

/// Mirrors a Flutter TextEditingController: mutable text, the screen re-renders
/// through its own setState.
class TextController {
  text = '';
  clear() {
    this.text = '';
  }
}

/// Only used until the first real fix arrives, so the map has something to open
/// on. Deliberately zoomed out: it is a starting view, not a claim about where
/// the user is.
const _initialCamera = {
  center: { latitude: 20.5937, longitude: 78.9629 },
  zoom: 4,
  heading: 0,
  pitch: 0,
};

/// Digits only, without a pasted +91 or leading 0.
const cleanPhone = (v: string) => {
  const digits = v.replace(/\D/g, '');
  return (digits.length > 10 ? digits.replace(/^(91|0)/, '') : digits).slice(0, 10);
};

const MAP_TYPES: Array<[MapType, string]> = [
  ['standard', 'Map'],
  ['hybrid', 'Satellite'],
];

/// The mutable fields of the Dart State object.
interface ScreenState {
  useAccountDetails: boolean;
  /// What is wrong with the receiver's name or number, shown under the fields.
  receiverError: string | null;
  selectedType: string; // 'Home', 'Office', 'Other'
  isDetectingLocation: boolean;
  isSaving: boolean;
  latitude: number | null;
  longitude: number | null;
  /// Map or Satellite, switchable like the admin panel's zone map.
  mapType: MapType;
  /// Whether the pinned point is outside every delivery zone; null until the
  /// first check.
  outOfZone: boolean | null;
  zoneCheck: number;
  lastCameraPosition: { latitude: number; longitude: number } | null;
  suggestions: PlaceSuggestion[];
  isSearching: boolean;
  /// True while a camera move is being reverse-geocoded.
  isResolvingPin: boolean;
  /// Guards against reverse-geocoding our own programmatic camera moves.
  suppressNextIdle: boolean;
  /// Whether the map has been pointed at somewhere real rather than still
  /// sitting on the zoomed-out starting view.
  hasRealMapPosition: boolean;
}

export function AddAddressScreen({
  forSomeoneElse = false,
  startAtCurrentLocation = false,
  editing,
}: AddAddressScreenProps) {
  const ref = useProviderRef();
  const theme = useAppTheme();
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const [, force] = useReducer((x: number) => x + 1, 0);
  const mountedRef = useRef(true);

  const s = useRef<ScreenState>({
    // Off until ticked: the person at this address may be someone else.
    useAccountDetails: false,
    receiverError: null,
    selectedType: 'Other',
    isDetectingLocation: false,
    isSaving: false,
    latitude: null,
    longitude: null,
    mapType: 'standard',
    outOfZone: null,
    zoneCheck: 0,
    lastCameraPosition: null,
    suggestions: [],
    isSearching: false,
    isResolvingPin: false,
    suppressNextIdle: false,
    hasRealMapPosition: false,
  }).current;

  const c = useRef({
    search: new TextController(),
    building: new TextController(),
    street: new TextController(),
    area: new TextController(),
    city: new TextController(),
    state: new TextController(),
    pincode: new TextController(),
    saveAs: new TextController(),
    receiverName: new TextController(),
    receiverPhone: new TextController(),
  }).current;

  const mapController = useRef<MapView | null>(null);
  const searchDebounce = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The map sits inside a ScrollView, which claims vertical drags — while a
  // finger is on the map the list stops scrolling so panning goes to the map
  // (Flutter's EagerGestureRecognizer).
  const [listScrollEnabled, setListScrollEnabled] = useState(true);

  const prefilled = useRef(false);
  if (editing != null && !prefilled.current) {
    prefilled.current = true;
    // The server keeps one street line, so it goes in the required field.
    c.building.text = editing.street;
    c.city.text = editing.city;
    c.state.text = editing.state;
    c.pincode.text = editing.zipCode;
    c.saveAs.text = editing.title.toLowerCase() === editing.type.toLowerCase() ? '' : editing.title;
    s.selectedType = editing.type;
    s.latitude = editing.latitude;
    s.longitude = editing.longitude;
    const user = ref.read(authViewModelProvider).value;
    const receiver = editing.receiver({ name: user?.displayName, phone: user?.phone });
    s.useAccountDetails = receiver == null && (editing.contactPhone ?? '').length > 0;
    c.receiverName.text = receiver?.name ?? '';
    c.receiverPhone.text = receiver?.phone ?? '';
  }

  const setState = (fn?: () => void) => {
    fn?.();
    if (mountedRef.current) force();
  };

  const accountName = () => ref.read(authViewModelProvider).value?.displayName ?? '';
  const accountPhone = () => ref.read(authViewModelProvider).value?.phone ?? '';

  // Nothing fills the building in any more, so the area alone is not an address.
  const isFormValid = () => c.building.text.trim().length > 0 && !s.isSaving;

  const scrollRef = useRef<ScrollView>(null);
  const saveAsRef = useRef<RNTextInput>(null);
  const receiverNameRef = useRef<RNTextInput>(null);
  const receiverPhoneRef = useRef<RNTextInput>(null);
  const goToSaveAs = () => {
    scrollRef.current?.scrollToEnd({ animated: true });
    saveAsRef.current?.focus();
  };

  useEffect(() => {
    mountedRef.current = true;
    let raf: number | undefined;
    if (startAtCurrentLocation) {
      raf = requestAnimationFrame(() => void detectCurrentLocation());
    }
    if (editing?.latitude != null && editing.longitude != null) void checkZone(editing.latitude, editing.longitude);
    return () => {
      mountedRef.current = false;
      if (raf !== undefined) cancelAnimationFrame(raf);
      if (searchDebounce.current) clearTimeout(searchDebounce.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /// Whether anything can be delivered to the pin: it is in a zone, or some
  /// restaurant's delivery radius reaches it. Only the latest pin's answer
  /// counts, so a slow reply cannot overwrite a newer one.
  const checkZone = async (lat: number, lng: number) => {
    const call = ++s.zoneCheck;
    try {
      const catalog = ref.read(catalogRemoteDataSourceProvider);
      // Restaurants that deliver here come first, so a few are enough.
      const served =
        (await catalog.detectZone({ lat, lng })).isInService ||
        (await catalog.getRestaurants({ lat, lng, limit: 5 })).some((r) => r.isDeliverable);
      if (!mountedRef.current || call !== s.zoneCheck) return;
      setState(() => (s.outOfZone = !served));
    } catch {
      // No answer is not "out of zone" — say nothing rather than guess.
      if (mountedRef.current && call === s.zoneCheck) setState(() => (s.outOfZone = null));
    }
  };

  /// The single funnel for pointing the map at a real place — GPS fix, search
  /// result, or an address being edited.
  const moveCameraTo = async (lat: number, lng: number) => {
    const controller = mapController.current;
    if (controller == null) return;
    s.hasRealMapPosition = true;
    controller.animateCamera({ center: { latitude: lat, longitude: lng }, zoom: 17 }, { duration: 500 });
    await new Promise((r) => setTimeout(r, 500));
  };

  const openLocationSettings = async () => {
    if (Platform.OS === 'android') {
      try {
        // RN's sendIntent never resolves once Settings opens (it only rejects on failure), so cap the wait.
        await Promise.race([Linking.sendIntent('android.settings.LOCATION_SOURCE_SETTINGS'), new Promise<void>((r) => setTimeout(r, 1000))]);
        return true;
      } catch {
        // fall through
      }
    }
    await Linking.openSettings();
    return true;
  };
  const openAppSettings = async () => {
    await Linking.openSettings();
    return true;
  };

  const showPermissionDialog = ({
    title,
    message,
    onOpenSettings,
  }: {
    title: string;
    message: string;
    onOpenSettings: () => Promise<boolean>;
  }) => {
    void showDialog<void>({
      useDefaultContainer: false,
      builder: (close) => (
        <PermissionDialog
          title={title}
          message={message}
          onCancel={() => close()}
          onOpenSettings={() => {
            close();
            void onOpenSettings();
          }}
        />
      ),
    });
  };

  const detectCurrentLocation = async () => {
    Haptics.medium();
    setState(() => (s.isDetectingLocation = true));

    const locationService = ref.read(locationServiceProvider);
    const result = await locationService.getCurrentLocationAndAddress();

    if (!mountedRef.current) return;
    setState(() => (s.isDetectingLocation = false));

    if (result.isServiceDisabled) {
      showPermissionDialog({
        title: 'Location Services Disabled',
        message: result.error ?? 'Please turn on GPS location services on your device.',
        onOpenSettings: openLocationSettings,
      });
      return;
    }

    if (result.isPermanentlyDenied) {
      showPermissionDialog({
        title: 'Location Permission Needed',
        message: 'Location access is permanently denied. Please enable location permissions in App Settings.',
        onOpenSettings: openAppSettings,
      });
      return;
    }

    if (result.isPermissionDenied || !result.isSuccess) {
      AppSnackbar.error(result.error ?? 'Could not detect current location. Please try again.');
      return;
    }

    setState(() => {
      s.latitude = result.latitude ?? null;
      s.longitude = result.longitude ?? null;
      const lat0 = result.latitude;
      const lng0 = result.longitude;
      if (lat0 != null && lng0 != null) void checkZone(lat0, lng0);
      // Building and street are the customer's to type; a lookup only guesses them.
      // A resolved place without a locality clears the last place's.
      if (result.area.length > 0 || result.city.length > 0) c.area.text = result.area;
      if (result.city.length > 0) c.city.text = result.city;
      if (result.state.length > 0) c.state.text = result.state;
      if (result.pincode.length > 0) c.pincode.text = result.pincode;
    });

    // The fields are already filled from this fix, so skip the idle handler that
    // would otherwise re-resolve the very same point.
    const lat = result.latitude;
    const lng = result.longitude;
    if (lat != null && lng != null) {
      s.suppressNextIdle = true;
      await moveCameraTo(lat, lng);
    }

    Haptics.success();
    if (!mountedRef.current) return;
    AppSnackbar.success('Current location detected and filled successfully!', { duration: 2000 });
  };

  const onSearchChanged = (value: string) => {
    c.search.text = value;
    if (searchDebounce.current) clearTimeout(searchDebounce.current);
    // Keeps the clear button in step with the field.
    setState();
    const query = value.trim();
    if (query.length < 3) {
      setState(() => {
        s.suggestions = [];
        s.isSearching = false;
      });
      return;
    }
    searchDebounce.current = setTimeout(async () => {
      setState(() => (s.isSearching = true));
      const results = await ref.read(locationServiceProvider).searchPlaces(query);
      if (!mountedRef.current) return;
      setState(() => {
        s.suggestions = results;
        s.isSearching = false;
      });
    }, 400);
  };

  const selectSuggestion = async (suggestion: PlaceSuggestion) => {
    Haptics.light();
    Keyboard.dismiss();
    setState(() => {
      s.suggestions = [];
      c.search.text = suggestion.description;
    });
    // Let the camera settle and the idle handler reverse-geocode it, so the
    // fields are filled from the same point the pin ends on.
    await moveCameraTo(suggestion.latitude, suggestion.longitude);
  };

  /// Reverse-geocodes wherever the pin now sits and refills the address fields.
  ///
  /// The pin is fixed to the centre of the map and the map moves underneath it —
  /// the same interaction Zomato and Swiggy use.
  const onPinSettled = async (position: { latitude: number; longitude: number }) => {
    if (s.suppressNextIdle) {
      s.suppressNextIdle = false;
      return;
    }

    // The map fires an idle event the moment it finishes loading, before any GPS
    // fix or search has moved it — which used to save the centre of India as the
    // delivery point. The starting view is a view, not a choice. Nothing is
    // recorded until the map has been moved somewhere real.
    if (!s.hasRealMapPosition) return;

    const lat = position.latitude;
    const lng = position.longitude;
    setState(() => {
      s.latitude = lat;
      s.longitude = lng;
      s.isResolvingPin = true;
    });
    void checkZone(lat, lng);

    const result = await ref.read(locationServiceProvider).reverseGeocode(lat, lng);
    if (!mountedRef.current) return;

    setState(() => {
      s.isResolvingPin = false;
      // Only overwrite what the lookup actually resolved.
      // Building and street are the customer's to type; a lookup only guesses them.
      // A resolved place without a locality clears the last place's.
      if (result.area.length > 0 || result.city.length > 0) c.area.text = result.area;
      if (result.city.length > 0) c.city.text = result.city;
      if (result.state.length > 0) c.state.text = result.state;
      if (result.pincode.length > 0) c.pincode.text = result.pincode;
    });
  };

  const saveAddress = async () => {
    Haptics.light();
    const isLoggedIn = ref.read(authViewModelProvider).value != null;
    if (!isLoggedIn) {
      void router.push(buildLocation(RouteNames.login, { from: RouteNames.addAddress }));
      return;
    }

    const receiverName = c.receiverName.text.trim();
    const receiverPhone = c.receiverPhone.text;
    if (!s.useAccountDetails) {
      const noName = receiverName.length === 0;
      if (noName || !/^[6-9]\d{9}$/.test(receiverPhone)) {
        setState(
          () => (s.receiverError = noName ? "Enter the receiver's name" : "Enter the receiver's 10-digit mobile number"),
        );
        (noName ? receiverNameRef : receiverPhoneRef).current?.focus();
        return;
      }
    }

    const typedName = c.saveAs.text.trim();
    if (s.selectedType === 'Other' && (typedName.length === 0 || typedName.toLowerCase() === 'other')) {
      AppSnackbar.error('Please enter a name in "Save address as"');
      goToSaveAs();
      return;
    }
    const savedName = typedName.length > 0 ? typedName : s.selectedType;

    const buildingText = c.building.text.trim();
    const streetText = c.street.text.trim();
    const areaText = c.area.text.trim();
    const cityText = c.city.text.trim();
    const stateText = c.state.text.trim();
    const zipText = c.pincode.text.trim();

    // The server keeps one street line. An edited address already has its area
    // in that line, so it is not added twice.
    const typedLine = [buildingText, streetText].filter((x) => x.length > 0).join(', ');
    const streetLine =
      areaText.length > 0 && !typedLine.toLowerCase().includes(areaText.toLowerCase())
        ? `${typedLine}, ${areaText}`
        : typedLine;

    const parts = [streetLine, cityText, stateText, zipText].filter((x) => x.length > 0);
    const fullAddress = parts.join(', ');

    // The map pin wins — it is the most explicit statement of intent. Geocoding
    // the typed address is only the fallback when there is no pin at all.
    let latitude = s.latitude;
    let longitude = s.longitude;
    if ((latitude == null || longitude == null) && fullAddress.length > 0) {
      const geocoded = await ref.read(locationServiceProvider).geocodeAddress(fullAddress);
      if (geocoded != null) {
        latitude = geocoded.latitude;
        longitude = geocoded.longitude;
      }
    }

    const addressModel = new AddressModel({
      id: editing?.id ?? '',
      title: savedName,
      fullAddress: fullAddress.length > 0 ? fullAddress : 'Delivery Address',
      type: s.selectedType,
      street: streetLine,
      city: cityText,
      state: stateText,
      zipCode: zipText,
      latitude,
      longitude,
      // The account's own name is not stored: it may change later.
      contactName: s.useAccountDetails ? null : receiverName,
      contactPhone: s.useAccountDetails ? accountPhone() : receiverPhone,
    });

    setState(() => (s.isSaving = true));
    const addressBook = ref.read(addressViewModelProvider.notifier);
    const saved =
      editing != null
        ? (await addressBook.editAddress(addressModel))
          ? addressModel
          : null
        : await addressBook.addAddress(addressModel, { makeDefault: !forSomeoneElse });
    if (!mountedRef.current) return;
    setState(() => (s.isSaving = false));

    if (saved != null && forSomeoneElse) {
      Haptics.success();
      router.pop(saved);
    } else if (saved != null) {
      Haptics.success();
      router.pop({ type: s.selectedType, title: savedName, subtitle: fullAddress });
    } else {
      const err = ref.read(addressViewModelProvider.notifier).error;
      AppSnackbar.error(err ?? 'Could not save address. Please try again.');
    }
  };

  const isDark = theme.isDark;
  const textColor = isDark ? Colors.white : AppColors.textPrimaryLight;
  const secondaryColor = isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight;

  // ---- Sections ---------------------------------------------------------------

  const buildDynamicTitle = () => {
    if (s.isResolvingPin) {
      return <Text style={{ fontSize: 15, fontWeight: '600', color: secondaryColor }}>Locating address...</Text>;
    }

    const building = c.building.text.trim();
    const area = c.area.text.trim();
    const street = c.street.text.trim();
    const city = c.city.text.trim();
    const stateT = c.state.text.trim();
    const pin = c.pincode.text.trim();

    const title =
      area.length > 0
        ? area
        : building.length > 0
          ? building
          : street.length > 0
            ? street
            : city.length > 0
              ? city
              : 'Add Address';

    const parts = [building, street, area, city, stateT, pin].filter((x) => x.length > 0);
    const subtitle = parts.length > 0 ? parts.join(', ') : 'Select location on map';

    if (title === 'Add Address' && parts.length === 0) {
      return <Text style={{ fontSize: 16, fontWeight: '700', color: textColor }}>Add Delivery Address</Text>;
    }

    return (
      <Text numberOfLines={1}>
        <Text style={{ fontSize: 15, fontWeight: '700', color: textColor }}>{`${title} `}</Text>
        <Text style={{ fontSize: 12.5, fontWeight: '400', color: secondaryColor }}>{`| ${subtitle}`}</Text>
      </Text>
    );
  };

  const buildLocationSearch = () => (
    <View>
      <View
        style={{
          backgroundColor: isDark ? AppColors.cardDark : palette.bg(Colors.white),
          borderRadius: 16,
          flexDirection: 'row',
          alignItems: 'center',
          minHeight: 48,
        }}
      >
        <View style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="search" size={20} color={secondaryColor} />
        </View>
        <TextInput
          value={c.search.text}
          onChangeText={onSearchChanged}
          returnKeyType="search"
          placeholder="Search for area, street or landmark"
          placeholderTextColor={secondaryColor}
          style={[
            { flex: 1, paddingVertical: 12, paddingHorizontal: 0, color: textColor },
            c.search.text.length === 0 ? { fontSize: 13.5 } : { fontSize: 14 },
          ]}
        />
        {s.isSearching ? (
          <View style={{ padding: 12 }}>
            <View style={{ width: 16, height: 16, alignItems: 'center', justifyContent: 'center' }}>
              <ActivityIndicator size="small" color={AppColors.primary} style={{ transform: [{ scale: 0.7 }] }} />
            </View>
          </View>
        ) : c.search.text.length === 0 ? null : (
          <Pressable
            onPress={() => {
              c.search.clear();
              setState(() => (s.suggestions = []));
            }}
            style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name="close" size={18} color={secondaryColor} />
          </Pressable>
        )}
      </View>
      {/* Only rendered when there is something to choose — no empty dropdown. */}
      {s.suggestions.length > 0 && (
        <View
          style={{
            marginTop: 6,
            backgroundColor: isDark ? AppColors.cardDark : palette.bg(Colors.white),
            borderRadius: 16,
            overflow: 'hidden',
          }}
        >
          {s.suggestions.map((sug, i) => (
            <React.Fragment key={`${sug.description}-${i}`}>
              {i > 0 && (
                <View
                  style={{
                    height: 1,
                    backgroundColor: isDark ? AppColors.borderDark : palette.line('#EFF1F4'),
                  }}
                />
              )}
              <Pressable
                onPress={() => void selectSuggestion(sug)}
                style={({ pressed }) => ({
                  minHeight: 48,
                  paddingHorizontal: 16,
                  paddingVertical: 8,
                  flexDirection: 'row',
                  alignItems: 'center',
                  backgroundColor: pressed ? withAlpha(textColor, 0.06) : 'transparent',
                })}
              >
                <Icon name="location_on_outlined" size={18} color={secondaryColor} />
                <View style={{ width: 16 }} />
                <Text numberOfLines={2} style={{ flex: 1, fontSize: 13, color: textColor }}>
                  {sug.description}
                </Text>
              </Pressable>
            </React.Fragment>
          ))}
        </View>
      )}
    </View>
  );

  const zoomBy = async (step: number) => {
    const controller = mapController.current;
    if (!controller) return;
    const cam = await controller.getCamera();
    controller.animateCamera({ zoom: (cam.zoom ?? 4) + step }, { duration: 300 });
  };

  const materialChip = {
    backgroundColor: isDark ? AppColors.cardDark : palette.bg(Colors.white),
    elevation: 2,
    shadowColor: '#000000',
    shadowOpacity: 0.2,
    shadowRadius: 1.5,
    shadowOffset: { width: 0, height: 1 },
  } as const;

  const buildMapPicker = () => (
    <View
      style={{ height: 320, borderRadius: 16, overflow: 'hidden' }}
      onTouchStart={() => setListScrollEnabled(false)}
      onTouchEnd={() => setListScrollEnabled(true)}
      onTouchCancel={() => setListScrollEnabled(true)}
    >
      {/* Taller, full-colour Google map with Map/Satellite and zoom controls. */}
      <MapView
        ref={mapController}
        provider={PROVIDER_GOOGLE}
        style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
        mapType={s.mapType}
        showsBuildings
        // Editing opens on the saved point. No camera move is needed, so the
        // saved text is not looked up again until the customer moves the map.
        initialCamera={
          editing?.latitude != null && editing.longitude != null
            ? { ..._initialCamera, center: { latitude: editing.latitude, longitude: editing.longitude }, zoom: 17 }
            : _initialCamera
        }
        onMapReady={() => {
          // A position found before the map was ready.
          const lat = s.latitude;
          const lng = s.longitude;
          if (lat != null && lng != null && (lat !== editing?.latitude || lng !== editing.longitude)) {
            s.suppressNextIdle = true;
            void moveCameraTo(lat, lng);
          }
        }}
        // A finger drag means the map is no longer showing its placeholder view.
        onPanDrag={() => (s.hasRealMapPosition = true)}
        onRegionChange={(region: Region, details?: { isGesture?: boolean }) => {
          if (details?.isGesture) s.hasRealMapPosition = true;
          s.lastCameraPosition = { latitude: region.latitude, longitude: region.longitude };
        }}
        onRegionChangeComplete={(region: Region) => {
          s.lastCameraPosition = { latitude: region.latitude, longitude: region.longitude };
          const position = s.lastCameraPosition;
          if (position != null) void onPinSettled(position);
        }}
        showsUserLocation={false}
        showsMyLocationButton={false}
        zoomControlEnabled={false}
        toolbarEnabled={false}
      />

      {/* The pin itself. Offset up by half its height so the point sits on the
          map centre rather than the icon's middle. */}
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <View style={{ transform: [{ translateY: -14 }] }}>
          <Icon name="location_on" size={40} color={AppColors.primary} />
        </View>
      </View>

      <View
        style={{
          position: 'absolute',
          left: 10,
          top: 10,
          paddingHorizontal: 10,
          paddingVertical: 6,
          backgroundColor: withAlpha(isDark ? Colors.black : Colors.white, 0.85),
          borderRadius: 20,
          flexDirection: 'row',
          alignItems: 'center',
        }}
      >
        {s.isResolvingPin && (
          <>
            <View style={{ width: 11, height: 11, alignItems: 'center', justifyContent: 'center' }}>
              <ActivityIndicator size="small" color={AppColors.primary} style={{ transform: [{ scale: 0.5 }] }} />
            </View>
            <View style={{ width: 6 }} />
          </>
        )}
        <Text style={{ fontSize: 11, fontWeight: '600', color: textColor }}>
          {s.isResolvingPin ? 'Finding address...' : 'Move map to set location'}
        </Text>
      </View>

      {/* Map / Satellite switch, top right. */}
      <View style={[{ position: 'absolute', right: 10, top: 10, borderRadius: 10 }, materialChip]}>
        <View style={{ flexDirection: 'row', borderRadius: 10, overflow: 'hidden' }}>
          {MAP_TYPES.map(([type, label]) => (
            <Pressable
              key={type}
              onPress={() => setState(() => (s.mapType = type))}
              style={{
                paddingHorizontal: 11,
                paddingVertical: 7,
                backgroundColor: s.mapType === type ? withAlpha(AppColors.primary, 0.14) : undefined,
              }}
            >
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: s.mapType === type ? '800' : '600',
                  color: s.mapType === type ? AppColors.primary : textColor,
                }}
              >
                {label}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      {/* Zoom in / out, above the my-location button. */}
      <View style={[{ position: 'absolute', right: 10, bottom: 62, borderRadius: 10 }, materialChip]}>
        <View style={{ borderRadius: 10, overflow: 'hidden' }}>
          {(
            [
              ['add', 1],
              ['remove', -1],
            ] as Array<[string, number]>
          ).map(([icon, step]) => (
            <Pressable key={icon} onPress={() => void zoomBy(step)} style={{ padding: 8 }}>
              <Icon name={icon} size={20} color={textColor} />
            </Pressable>
          ))}
        </View>
      </View>

      <View style={[{ position: 'absolute', right: 10, bottom: 10, borderRadius: 999 }, materialChip]}>
        <Pressable
          onPress={s.isDetectingLocation ? undefined : () => void detectCurrentLocation()}
          style={{ padding: 9, borderRadius: 999 }}
        >
          {s.isDetectingLocation ? (
            <View style={{ width: 20, height: 20, alignItems: 'center', justifyContent: 'center' }}>
              <ActivityIndicator size="small" color={AppColors.primary} style={{ transform: [{ scale: 0.85 }] }} />
            </View>
          ) : (
            <Icon name="my_location" size={20} color={AppColors.primary} />
          )}
        </Pressable>
      </View>
    </View>
  );

  const buildUseCurrentLocationCard = () => (
    <View
      style={{
        marginBottom: 20,
        borderRadius: 20,
        shadowColor: AppColors.primary,
        shadowOpacity: 0.1,
        shadowRadius: 5,
        shadowOffset: { width: 0, height: 4 },
        elevation: 3,
      }}
    >
      <LinearGradient
        colors={
          isDark
            ? [AppColors.primaryTintDark, AppColors.primaryTintDark]
            : [palette.bg(AppColors.primaryTint), palette.bg(AppColors.primaryTintStrong)]
        }
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{
          borderRadius: 20,
          borderWidth: 1.5,
          borderColor: withAlpha(AppColors.primary, 0.4),
          overflow: 'hidden',
        }}
      >
        <Pressable
          onPress={s.isDetectingLocation ? undefined : () => void detectCurrentLocation()}
          style={({ pressed }) => ({
            padding: 16,
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: pressed ? withAlpha(AppColors.primary, 0.08) : 'transparent',
          })}
        >
          <View
            style={{
              width: 46,
              height: 46,
              borderRadius: 23,
              backgroundColor: AppColors.primary,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {s.isDetectingLocation ? (
              <ActivityIndicator color={Colors.white} size="small" />
            ) : (
              <Icon name="my_location_rounded" color={Colors.white} size={24} />
            )}
          </View>
          <View style={{ width: 14 }} />
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={{ fontSize: 16, fontWeight: '700', color: textColor }}>Use Current Location</Text>
              <View style={{ width: 8 }} />
              <View
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 2,
                  backgroundColor: withAlpha(AppColors.primary, 0.15),
                  borderRadius: 10,
                }}
              >
                <Text style={{ fontSize: 10, fontWeight: '700', color: AppColors.primary }}>GPS</Text>
              </View>
            </View>
            <View style={{ height: 3 }} />
            <Text numberOfLines={2} style={{ fontSize: 12.5, color: secondaryColor }}>
              {s.isDetectingLocation
                ? 'Detecting your GPS position & reverse geocoding...'
                : s.latitude != null && s.longitude != null
                  ? `GPS coordinates detected: ${s.latitude.toFixed(4)}, ${s.longitude.toFixed(4)}`
                  : 'Tap to automatically detect & fill address via GPS'}
            </Text>
          </View>
          <Icon name="arrow_forward_ios_rounded" size={16} color={AppColors.primary} />
        </Pressable>
      </LinearGradient>
    </View>
  );

  const buildSectionHeader = (title: string) => (
    <Text style={{ fontSize: 15, fontWeight: '700', color: textColor }}>{title}</Text>
  );

  const buildCard = (child: React.ReactNode) => (
    <View
      style={{
        padding: 14,
        backgroundColor: isDark ? AppColors.cardDark : palette.bg(Colors.white),
        borderRadius: 20,
      }}
    >
      {child}
    </View>
  );

  const field = (
    ctl: TextController,
    hintText: string,
    inputRef?: React.Ref<RNTextInput>,
    inputProps?: Pick<TextInputProps, 'keyboardType' | 'maxLength' | 'autoCapitalize'>,
  ) => (
    <AnimatedFocusPillField
      inputRef={inputRef}
      inputProps={inputProps}
      value={ctl.text}
      onChangeText={(v) =>
        setState(() => {
          ctl.text = ctl === c.receiverPhone ? cleanPhone(v) : v;
          if (ctl === c.receiverName || ctl === c.receiverPhone) s.receiverError = null;
        })
      }
      hintText={hintText}
      isDark={isDark}
    />
  );

  const nameAndPhone = [accountName(), accountPhone()];

  // ---- Build ------------------------------------------------------------------

  const appBarBg = isDark ? AppColors.surfaceDark : palette.bg('#F3F4F6');
  return (
    <View style={{ flex: 1, backgroundColor: isDark ? AppColors.backgroundDark : palette.bg('#F3F4F6') }}>
      {/* AppBar */}
      <View style={{ backgroundColor: appBarBg, paddingTop: insets.top }}>
        <View style={{ height: 56, flexDirection: 'row', alignItems: 'center' }}>
          <View style={{ width: 56, alignItems: 'center', justifyContent: 'center' }}>
            <Pressable
              onPress={() => backOr()}
              style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
            >
              <Icon name="arrow_back" color={textColor} size={24} />
            </Pressable>
          </View>
          <View style={{ flex: 1, paddingRight: 16 }}>{buildDynamicTitle()}</View>
        </View>
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          ref={scrollRef}
          scrollEnabled={listScrollEnabled}
          keyboardShouldPersistTaps="handled"
          style={{ flex: 1, marginBottom: insets.bottom }}
          contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 12 }}
        >
          {/* Section 0: Search, then pin the exact spot on the map */}
          {buildLocationSearch()}

          <View style={{ height: 10 }} />

          {buildMapPicker()}

          {s.outOfZone === true && (
            <>
              <View style={{ height: 10 }} />
              <OutOfZoneNotice />
            </>
          )}

          <View style={{ height: 12 }} />

          {/* Section 0b: Use Current Location Prompt Card */}
          {buildUseCurrentLocationCard()}

          {/* Section 1: Receiver Details */}
          {buildSectionHeader('Receiver Details')}
          <View style={{ height: 10 }} />
          {buildCard(
            <>
              <Pressable
                onPress={() => {
                  Haptics.light();
                  setState(() => {
                    s.useAccountDetails = !s.useAccountDetails;
                    s.receiverError = null;
                  });
                }}
                style={{ borderRadius: 16 }}
              >
                <View style={{ paddingVertical: 2, flexDirection: 'row', alignItems: 'center' }}>
                  <View
                    style={{
                      width: 22,
                      height: 22,
                      backgroundColor: s.useAccountDetails ? AppColors.primary : 'transparent',
                      borderRadius: 5,
                      borderWidth: 1.5,
                      borderColor: s.useAccountDetails ? AppColors.primary : secondaryColor,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {s.useAccountDetails && <Icon name="check" size={16} color={Colors.white} />}
                  </View>
                  <View style={{ width: 12 }} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 14.5, fontWeight: '700', color: textColor }}>Use my account details</Text>
                    {/* Only shown once there is something to show: with both fields
                        empty this rendered as a bare comma. */}
                    {nameAndPhone.some((v) => v.trim().length > 0) && (
                      <>
                        <View style={{ height: 2 }} />
                        <Text style={{ fontSize: 13, color: secondaryColor }}>
                          {nameAndPhone.filter((v) => v.trim().length > 0).join(', ')}
                        </Text>
                      </>
                    )}
                  </View>
                </View>
              </Pressable>
              {!s.useAccountDetails && (
                <>
                  <View style={{ height: 12 }} />
                  {field(c.receiverName, "Receiver's name *", receiverNameRef, { maxLength: 60, autoCapitalize: 'words' })}
                  <View style={{ height: 12 }} />
                  {field(c.receiverPhone, "Receiver's mobile number *", receiverPhoneRef, {
                    keyboardType: 'phone-pad',
                    // Room for a pasted +91 and spaces; only the number is kept.
                    maxLength: 16,
                  })}
                  <Text
                    style={{
                      marginTop: 6,
                      marginLeft: 16,
                      fontSize: 11.5,
                      color: s.receiverError != null ? '#DC2626' : secondaryColor,
                    }}
                  >
                    {s.receiverError ?? 'The delivery partner will call this number'}
                  </Text>
                </>
              )}
            </>,
          )}

          <View style={{ height: 20 }} />

          {/* Section 2: Location Details */}
          {buildSectionHeader('Location Details')}
          <View style={{ height: 10 }} />
          {buildCard(
            <View>
              {/* Custom Segmented Selector (Home, Office, Other) */}
              <SlidingSegmentedControl
                selectedType={s.selectedType}
                isDark={isDark}
                onSelected={(type) => {
                  Haptics.light();
                  setState(() => (s.selectedType = type));
                  if (type === 'Other') goToSaveAs();
                }}
              />

              <View style={{ height: 16 }} />

              {field(c.building, 'Building / Floor / Flat *')}

              <View style={{ height: 12 }} />

              {field(c.street, 'Street / Landmark')}

              <View style={{ height: 12 }} />

              {/* Area/Locality Input Box + Map Thumbnail Card */}
              <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
                <View style={{ flex: 1 }}>{field(c.area, 'Area / Locality *')}</View>
                <View style={{ width: 10 }} />

                {/* Map Box */}
                <Pressable
                  onPress={s.isDetectingLocation ? undefined : () => void detectCurrentLocation()}
                  style={{
                    width: 80,
                    height: 80,
                    backgroundColor: isDark ? AppColors.primaryTintDark : palette.bg(AppColors.primaryTint),
                    borderRadius: 20,
                    borderWidth: 1.2,
                    borderColor: isDark ? withAlpha(AppColors.primary, 0.4) : AppColors.primarySoft,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Icon name="my_location_rounded" color={AppColors.primary} size={24} />
                  <View style={{ height: 2 }} />
                  <Text style={{ fontSize: 11, fontWeight: '700', color: AppColors.primary }}>
                    {s.isDetectingLocation ? 'Detecting' : 'GPS Fix'}
                  </Text>
                </Pressable>
              </View>

              <View style={{ height: 12 }} />

              <View style={{ flexDirection: 'row' }}>
                <View style={{ flex: 1 }}>{field(c.city, 'City')}</View>
                <View style={{ width: 10 }} />
                <View style={{ flex: 1 }}>{field(c.state, 'State')}</View>
              </View>

              <View style={{ height: 12 }} />

              {field(c.pincode, 'Pincode')}

              <View style={{ height: 12 }} />

              {field(c.saveAs, s.selectedType === 'Other' ? 'Save address as *' : 'Save address as (optional)', saveAsRef)}
            </View>,
          )}

          <View style={{ height: 24 }} />

          {/* Save Address Button */}
          <AnimatedSaveButton isEnabled={isFormValid()} isDark={isDark} onPressed={() => void saveAddress()} />
          <View style={{ height: 16 }} />
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

/// Material AlertDialog (radius 20) with Cancel / Open Settings.
function PermissionDialog({
  title,
  message,
  onCancel,
  onOpenSettings,
}: {
  title: string;
  message: string;
  onCancel: () => void;
  onOpenSettings: () => void;
}) {
  const theme = useAppTheme();
  return (
    <View
      style={{
        backgroundColor: theme.isDark ? '#2B2930' : '#FFFFFF',
        borderRadius: 20,
        marginHorizontal: 40,
        minWidth: 280,
        paddingTop: 24,
        paddingHorizontal: 24,
        paddingBottom: 24,
        elevation: 6,
      }}
    >
      <Text style={{ fontSize: 24, fontWeight: '700', color: theme.colorScheme.onSurface }}>{title}</Text>
      <View style={{ height: 16 }} />
      <Text style={{ fontSize: 14, color: theme.isDark ? '#CAC4D0' : '#49454F' }}>{message}</Text>
      <View style={{ height: 24 }} />
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center' }}>
        <Pressable onPress={onCancel} style={{ paddingHorizontal: 12, height: 40, justifyContent: 'center' }}>
          <Text style={{ fontSize: 14, fontWeight: '500', color: theme.colorScheme.primary }}>Cancel</Text>
        </Pressable>
        <View style={{ width: 8 }} />
        <Pressable
          onPress={onOpenSettings}
          style={{
            backgroundColor: AppColors.primary,
            borderRadius: 16,
            paddingHorizontal: 24,
            height: 40,
            justifyContent: 'center',
            elevation: 1,
          }}
        >
          <Text style={{ fontSize: 14, fontWeight: '500', color: Colors.white }}>Open Settings</Text>
        </Pressable>
      </View>
    </View>
  );
}

const AnimatedText = Animated.createAnimatedComponent(Text);

/// Save Address CTA — smooth enabled/disabled color crossfade plus a subtle
/// press-scale.
function AnimatedSaveButton({
  isEnabled,
  isDark,
  onPressed,
}: {
  isEnabled: boolean;
  isDark: boolean;
  onPressed: () => void;
}) {
  const scale = useRef(new Animated.Value(1)).current;
  const enabled = useRef(new Animated.Value(isEnabled ? 1 : 0)).current;

  useEffect(() => {
    Animated.timing(enabled, {
      toValue: isEnabled ? 1 : 0,
      duration: 250,
      easing: Easing.out(Easing.ease),
      useNativeDriver: false,
    }).start();
  }, [isEnabled, enabled]);

  const setPressed = (p: boolean) =>
    Animated.timing(scale, {
      toValue: p ? 0.97 : 1.0,
      duration: 100,
      easing: Easing.out(Easing.ease),
      useNativeDriver: false,
    }).start();

  const disabledBg = isDark ? Colors.grey800 : '#E2E4E8';
  const disabledText = isDark ? Colors.white38 : '#9E9E9E';

  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <Pressable
        onPressIn={isEnabled ? () => setPressed(true) : undefined}
        onPressOut={isEnabled ? () => setPressed(false) : undefined}
        onPress={isEnabled ? onPressed : undefined}
        disabled={!isEnabled}
      >
        <Animated.View
          style={{
            alignSelf: 'stretch',
            height: 50,
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: 25,
            backgroundColor: enabled.interpolate({ inputRange: [0, 1], outputRange: [disabledBg, AppColors.primary] }),
          }}
        >
          <AnimatedText
            style={{
              fontSize: 16,
              fontWeight: '700',
              color: enabled.interpolate({ inputRange: [0, 1], outputRange: [disabledText, Colors.white] }) as any,
            }}
          >
            Save Address
          </AnimatedText>
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}

const TYPES = ['Home', 'Office', 'Other'] as const;
const TYPE_ICONS: Record<string, string> = {
  Home: 'home_outlined',
  Office: 'work_outline',
  Other: 'navigation_rounded',
};

/// Custom Equal-Sized Segmented Control for Home / Office / Other
function SlidingSegmentedControl({
  selectedType,
  isDark,
  onSelected,
}: {
  selectedType: string;
  isDark: boolean;
  onSelected: (type: string) => void;
}) {
  const palette = usePalette();
  const [maxWidth, setMaxWidth] = useState(0);
  const selectedIndex = TYPES.indexOf(selectedType as (typeof TYPES)[number]);
  const itemWidth = maxWidth / 3;
  const x = useRef(new Animated.Value(0)).current;
  const laidOut = useRef(false);

  useEffect(() => {
    // AnimatedAlign(200ms, easeOutCubic); Alignment(-1 / 0 / 1).
    const target = Math.max(0, selectedIndex) * itemWidth;
    if (!laidOut.current) {
      x.setValue(target);
      if (itemWidth > 0) laidOut.current = true;
      return;
    }
    Animated.timing(x, {
      toValue: target,
      duration: 200,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [selectedIndex, itemWidth, x]);

  const activeTextColor = isDark ? Colors.black : Colors.white;
  const inactiveTextColor = isDark ? AppColors.textSecondaryDark : AppColors.textPrimaryLight;

  return (
    <View
      style={{
        height: 48,
        padding: 4,
        backgroundColor: isDark ? palette.bg('#1B1B1B') : palette.bg('#F2F4F7'),
        borderRadius: 24,
      }}
    >
      <View style={{ flex: 1 }} onLayout={(e: LayoutChangeEvent) => setMaxWidth(e.nativeEvent.layout.width)}>
        {/* Smooth Sliding Active Pill Background */}
        {maxWidth > 0 && (
          <Animated.View
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: 0,
              width: itemWidth,
              transform: [{ translateX: x }],
              // Brand teal, not black — the selected pill was the only black
              // surface in the app.
              backgroundColor: isDark ? palette.bg(Colors.white) : AppColors.primary,
              borderRadius: 20,
              shadowColor: '#000000',
              shadowOpacity: 0.12,
              shadowRadius: 3,
              shadowOffset: { width: 0, height: 2 },
              elevation: 3,
            }}
          />
        )}

        {/* Option Items Row with Clean Alignment */}
        <View style={{ flex: 1, flexDirection: 'row' }}>
          {TYPES.map((type) => {
            const isSelected = selectedType === type;
            return (
              <Pressable
                key={type}
                onPress={() => onSelected(type)}
                style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }}>
                  <Icon
                    name={TYPE_ICONS[type]}
                    size={16}
                    color={isSelected ? activeTextColor : inactiveTextColor}
                  />
                  <View style={{ width: 6 }} />
                  <Text
                    style={{
                      fontSize: 13.5,
                      fontWeight: isSelected ? '700' : '500',
                      color: isSelected ? activeTextColor : inactiveTextColor,
                    }}
                  >
                    {type}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

/// Animated Focus Text Field
function AnimatedFocusPillField({
  value,
  onChangeText,
  hintText,
  isDark,
  inputRef,
  inputProps,
}: {
  value: string;
  onChangeText: (v: string) => void;
  hintText: string;
  isDark: boolean;
  inputRef?: React.Ref<RNTextInput>;
  inputProps?: TextInputProps;
}) {
  const palette = usePalette();
  const [focused, setFocused] = useState(false);
  const defaultBorderColor = isDark ? AppColors.borderDark : '#DCDFE4';

  return (
    <TextInput
      {...inputProps}
      ref={inputRef}
      value={value}
      onChangeText={onChangeText}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      placeholder={hintText}
      placeholderTextColor={isDark ? AppColors.textSecondaryDark : palette.fg('#9EA3AE')}
      style={{
        fontSize: 13.5,
        color: isDark ? Colors.white : palette.fg(AppColors.textPrimaryLight),
        paddingHorizontal: 16,
        paddingVertical: 12,
        borderRadius: 24,
        borderWidth: focused ? 1.5 : 1.2,
        borderColor: focused ? AppColors.primary : defaultBorderColor,
      }}
    />
  );
}
