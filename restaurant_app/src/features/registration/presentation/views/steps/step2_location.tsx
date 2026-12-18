import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import MapView, { Marker, PROVIDER_GOOGLE, type LatLng } from 'react-native-maps';
import * as Location from 'expo-location';
import { Text } from '../../../../../ui/Text';
import { Icon } from '../../../../../ui/Icon';
import { showDialog } from '../../../../../ui/overlay';
import { useRead } from '../../../../../core/state/riverpod';
import { Colors, withAlpha } from '../../../../../presentation/branding/app_colors';
import { AppColors } from '../../../../../config/theme/app_colors';
import { registrationControllerProvider } from '../../controllers/registration_controller';
import { ChipMultiSelect } from '../../widgets/chip_multi_select';
import { LabeledTextField } from '../../widgets/labeled_text_field';

const _cuisineOptions = [
  'North Indian',
  'South Indian',
  'Chinese',
  'Italian',
  'Continental',
  'Fast Food',
  'Bakery',
  'Desserts',
  'Beverages',
  'Mughlai',
  'Street Food',
  'Thai',
];

const _dayOptions = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const _defaultCenter: LatLng = { latitude: 20.5937, longitude: 78.9629 }; // India

export interface Step2LocationProps {
  onValidityChanged: (valid: boolean) => void;
}

function formatTimeLabel(hhmm: string): string {
  const parts = hhmm.split(':');
  const h = parseInt(parts[0], 10) || 0;
  const m = parseInt(parts.length > 1 ? parts[1] : '0', 10) || 0;
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(hour12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`;
}

export function Step2Location({ onValidityChanged }: Step2LocationProps) {
  const read = useRead();
  const [form] = useState(() => read(registrationControllerProvider.notifier).form);

  const [addressLine1, setAddressLine1] = useState(form.addressLine1);
  const [addressLine2, setAddressLine2] = useState(form.addressLine2);
  const [area, setArea] = useState(form.area);
  const [city, setCity] = useState(form.city);
  const [stateText, setStateText] = useState(form.state);
  const [pincode, setPincode] = useState(form.pincode);
  const [landmark, setLandmark] = useState(form.landmark);

  const mapController = useRef<MapView>(null);
  const mountedRef = useRef(true);
  const [isLocating, setIsLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [, setTick] = useState(0);
  const setState = () => setTick((t) => t + 1);

  const notify = () => onValidityChanged(form.isStep2Valid);

  useEffect(() => {
    mountedRef.current = true;
    notify();
    return () => {
      mountedRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pin: LatLng =
    form.latitude != null && form.longitude != null
      ? { latitude: form.latitude, longitude: form.longitude }
      : _defaultCenter;

  const updatePin = (position: LatLng) => {
    form.latitude = position.latitude;
    form.longitude = position.longitude;
    setState();
    notify();
    mapController.current?.animateCamera({ center: position, zoom: 16 });
  };

  const onUseCurrentLocation = async () => {
    setIsLocating(true);
    setLocationError(null);
    try {
      const serviceEnabled = await Location.hasServicesEnabledAsync();
      if (!serviceEnabled) {
        throw new Error('Location services are turned off. Please enable them and try again.');
      }
      let permission = await Location.getForegroundPermissionsAsync();
      if (!permission.granted && permission.canAskAgain) {
        permission = await Location.requestForegroundPermissionsAsync();
      }
      if (!permission.granted) {
        throw new Error('Location permission denied. Please allow location access to continue.');
      }

      const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      const latLng: LatLng = { latitude: position.coords.latitude, longitude: position.coords.longitude };
      updatePin(latLng);

      try {
        const placemarks = await Location.reverseGeocodeAsync(latLng);
        if (placemarks.length > 0) {
          const p = placemarks[0];
          // geocoding's subLocality / locality / administrativeArea → expo's district / city / region.
          const subLocality = p.district;
          const locality = p.city;
          const nonEmpty = (xs: Array<string | null | undefined>) => xs.filter((s) => (s ?? '') !== '').join(', ');
          const line1 = nonEmpty([p.street, subLocality]);
          const areaText = subLocality ? subLocality : (locality ?? '');
          const cityText = locality ?? '';
          const stateValue = p.region ?? '';
          const pin6 = p.postalCode ?? '';
          setAddressLine1(line1);
          setArea(areaText);
          setCity(cityText);
          setStateText(stateValue);
          setPincode(pin6);
          form.addressLine1 = line1;
          form.area = areaText;
          form.city = cityText;
          form.state = stateValue;
          form.pincode = pin6;
          form.formattedAddress = nonEmpty([p.street, locality, p.region, p.postalCode]);
        }
      } catch {
        // Reverse geocoding is best-effort — the pin itself is still saved.
      }
      notify();
    } catch (e) {
      setLocationError((e instanceof Error ? e.message : String(e)).replace('Exception: ', ''));
    } finally {
      if (mountedRef.current) setIsLocating(false);
    }
  };

  const pickTime = async ({ isOpening }: { isOpening: boolean }) => {
    const current = isOpening ? form.openingTime : form.closingTime;
    const parts = current.split(':');
    const hour = Number.isNaN(parseInt(parts[0], 10)) ? 9 : parseInt(parts[0], 10);
    const minute = parseInt(parts.length > 1 ? parts[1] : '0', 10) || 0;
    const picked = await showDialog<{ hour: number; minute: number }>({
      builder: (close) => <TimePickerDialog initialHour={hour} initialMinute={minute} close={close} />,
    });
    if (picked == null) return;
    const formatted = `${String(picked.hour).padStart(2, '0')}:${String(picked.minute).padStart(2, '0')}`;
    if (isOpening) {
      form.openingTime = formatted;
    } else {
      form.closingTime = formatted;
    }
    setState();
    notify();
  };

  const toggle = (list: string[], option: string) => {
    const i = list.indexOf(option);
    if (i >= 0) list.splice(i, 1);
    else list.push(option);
    setState();
    notify();
  };

  return (
    <ScrollView
      contentContainerStyle={{ paddingTop: 12, paddingHorizontal: 24, paddingBottom: 32 }}
      keyboardShouldPersistTaps="handled"
    >
      <SectionCard
        title="Pin your location"
        subtitle={"Drag the pin or tap the map to set your restaurant's exact spot."}
      >
        <View style={{ height: 200, borderRadius: 16, overflow: 'hidden' }}>
          <MapView
            ref={mapController}
            provider={PROVIDER_GOOGLE}
            style={{ flex: 1 }}
            initialCamera={{ center: pin, zoom: form.latitude != null ? 16 : 4, heading: 0, pitch: 0 }}
            onPress={(e) => updatePin(e.nativeEvent.coordinate)}
            showsMyLocationButton={false}
            zoomControlEnabled={false}
          >
            <Marker coordinate={pin} draggable onDragEnd={(e) => updatePin(e.nativeEvent.coordinate)} />
          </MapView>
        </View>
        <View style={{ height: 12 }} />
        <Pressable
          disabled={isLocating}
          onPress={() => void onUseCurrentLocation()}
          style={{
            width: '100%',
            paddingVertical: 14,
            borderRadius: 14,
            borderWidth: 1,
            borderColor: isLocating ? Colors.black12 : withAlpha(AppColors.primary, 0.4),
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {isLocating ? (
            <View style={{ width: 16, height: 16, alignItems: 'center', justifyContent: 'center' }}>
              <ActivityIndicator size="small" color={AppColors.primary} />
            </View>
          ) : (
            <Icon name="my_location" color={AppColors.primary} size={18} />
          )}
          <View style={{ width: 8 }} />
          <Text style={{ fontSize: 14, fontWeight: '500', color: isLocating ? Colors.black38 : AppColors.primary }}>
            {isLocating ? 'Locating...' : 'Use current location'}
          </Text>
        </Pressable>
        {locationError != null && (
          <>
            <View style={{ height: 8 }} />
            <Text style={{ color: AppColors.error, fontSize: 12 }}>{locationError}</Text>
          </>
        )}
        {form.latitude != null && (
          <>
            <View style={{ height: 8 }} />
            <Text style={{ fontSize: 12, color: Colors.black45 }}>
              {`Pinned: ${form.latitude.toFixed(5)}, ${(form.longitude ?? 0).toFixed(5)}`}
            </Text>
          </>
        )}
      </SectionCard>
      <View style={{ height: 20 }} />
      <SectionCard title="Address">
        <LabeledTextField
          label="Address line 1"
          controller={addressLine1}
          required
          errorText={form.fieldError('addressLine1')}
          onChanged={(v) => {
            setAddressLine1(v);
            form.addressLine1 = v;
            notify();
          }}
        />
        <View style={{ height: 16 }} />
        <LabeledTextField
          label="Address line 2"
          controller={addressLine2}
          onChanged={(v) => {
            setAddressLine2(v);
            form.addressLine2 = v;
          }}
        />
        <View style={{ height: 16 }} />
        <View style={{ flexDirection: 'row' }}>
          <View style={{ flex: 1 }}>
            <LabeledTextField
              label="Area"
              controller={area}
              required
              onChanged={(v) => {
                setArea(v);
                form.area = v;
                notify();
              }}
            />
          </View>
          <View style={{ width: 12 }} />
          <View style={{ flex: 1 }}>
            <LabeledTextField
              label="City"
              controller={city}
              required
              errorText={form.fieldError('city')}
              onChanged={(v) => {
                setCity(v);
                form.city = v;
                notify();
              }}
            />
          </View>
        </View>
        <View style={{ height: 16 }} />
        <View style={{ flexDirection: 'row' }}>
          <View style={{ flex: 1 }}>
            <LabeledTextField
              label="State"
              controller={stateText}
              required
              errorText={form.fieldError('state')}
              onChanged={(v) => {
                setStateText(v);
                form.state = v;
                notify();
              }}
            />
          </View>
          <View style={{ width: 12 }} />
          <View style={{ flex: 1 }}>
            <LabeledTextField
              label="Pincode"
              controller={pincode}
              required
              keyboardType="number-pad"
              inputFormatters={[(t) => t.replace(/[^0-9]/g, '').slice(0, 6)]}
              errorText={form.fieldError('pincode')}
              onChanged={(v) => {
                setPincode(v);
                form.pincode = v;
                notify();
              }}
            />
          </View>
        </View>
        <View style={{ height: 16 }} />
        <LabeledTextField
          label="Landmark"
          controller={landmark}
          onChanged={(v) => {
            setLandmark(v);
            form.landmark = v;
          }}
        />
      </SectionCard>
      <View style={{ height: 20 }} />
      <SectionCard title="Cuisines" subtitle="Select all that apply.">
        <ChipMultiSelect
          options={_cuisineOptions}
          selected={form.cuisines}
          onToggle={(option) => toggle(form.cuisines, option)}
        />
      </SectionCard>
      <View style={{ height: 20 }} />
      <SectionCard title="Working hours">
        <Text style={{ fontSize: 13, fontWeight: '700', color: Colors.black87 }}>Open days *</Text>
        <View style={{ height: 8 }} />
        <ChipMultiSelect
          options={_dayOptions}
          selected={form.openDays}
          onToggle={(option) => toggle(form.openDays, option)}
        />
        <View style={{ height: 20 }} />
        <View style={{ flexDirection: 'row' }}>
          <View style={{ flex: 1 }}>
            <LabeledTextField
              label="Opening time"
              controller={formatTimeLabel(form.openingTime)}
              readOnly
              onTap={() => void pickTime({ isOpening: true })}
              suffixIcon={<Icon name="access_time" size={18} color={Colors.black54} />}
            />
          </View>
          <View style={{ width: 12 }} />
          <View style={{ flex: 1 }}>
            <LabeledTextField
              label="Closing time"
              controller={formatTimeLabel(form.closingTime)}
              readOnly
              onTap={() => void pickTime({ isOpening: false })}
              suffixIcon={<Icon name="access_time" size={18} color={Colors.black54} />}
            />
          </View>
        </View>
        {form.openingTime === form.closingTime ? (
          <Text style={{ marginTop: 6, marginLeft: 4, fontSize: 12, color: AppColors.error }}>
            Opening and closing time cannot be the same
          </Text>
        ) : form.closingTime < form.openingTime ? (
          <Text style={{ marginTop: 6, marginLeft: 4, fontSize: 12, color: Colors.black54 }}>
            Closes after midnight (next day)
          </Text>
        ) : null}
        <View style={{ height: 20 }} />
        <Text style={{ fontSize: 13, fontWeight: '700', color: Colors.black87 }}>Estimated delivery time</Text>
        <View style={{ height: 8 }} />
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <StepperButton
            icon="remove"
            onTap={() => {
              if (form.estimatedDeliveryTime > 10) {
                form.estimatedDeliveryTime -= 5;
                setState();
              }
            }}
          />
          <View style={{ flex: 1, alignItems: 'center' }}>
            <Text style={{ fontSize: 15, fontWeight: '700' }}>{`${form.estimatedDeliveryTime} mins`}</Text>
          </View>
          <StepperButton
            icon="add"
            onTap={() => {
              if (form.estimatedDeliveryTime < 90) {
                form.estimatedDeliveryTime += 5;
                setState();
              }
            }}
          />
        </View>
      </SectionCard>
    </ScrollView>
  );
}

function StepperButton({ icon, onTap }: { icon: string; onTap: () => void }) {
  return (
    <Pressable
      onPress={onTap}
      style={{
        width: 40,
        height: 40,
        backgroundColor: withAlpha(AppColors.primary, 0.1),
        borderRadius: 10,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Icon name={icon} color={AppColors.primary} size={18} />
    </Pressable>
  );
}

function SectionCard({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <View
      style={{
        width: '100%',
        padding: 20,
        backgroundColor: Colors.white,
        borderRadius: 20,
        borderWidth: 1,
        borderColor: Colors.black12,
      }}
    >
      <Text style={{ fontSize: 16, fontWeight: '800', color: Colors.black87 }}>{title}</Text>
      {subtitle != null && (
        <>
          <View style={{ height: 4 }} />
          <Text style={{ fontSize: 12, color: Colors.black45 }}>{subtitle}</Text>
        </>
      )}
      <View style={{ height: 18 }} />
      {children}
    </View>
  );
}

/// RN: no native time picker package in the project, so Flutter's
/// showTimePicker dialog is drawn here (hour / minute spinners + AM/PM).
function TimePickerDialog({
  initialHour,
  initialMinute,
  close,
}: {
  initialHour: number;
  initialMinute: number;
  close: (v?: { hour: number; minute: number }) => void;
}) {
  const [hour, setHour] = useState(initialHour % 24);
  const [minute, setMinute] = useState(initialMinute % 60);
  const isPm = hour >= 12;
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;

  const spinner = (value: string, onUp: () => void, onDown: () => void) => (
    <View style={{ alignItems: 'center' }}>
      <Pressable onPress={onUp} hitSlop={8} style={{ padding: 4 }}>
        <Icon name="keyboard_arrow_up" color={Colors.black54} size={28} />
      </Pressable>
      <View
        style={{
          width: 96,
          height: 80,
          borderRadius: 8,
          backgroundColor: withAlpha(AppColors.primary, 0.12),
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={{ fontSize: 45, color: AppColors.primary }}>{value}</Text>
      </View>
      <Pressable onPress={onDown} hitSlop={8} style={{ padding: 4 }}>
        <Icon name="keyboard_arrow_down" color={Colors.black54} size={28} />
      </Pressable>
    </View>
  );

  const periodButton = (label: string, active: boolean, onTap: () => void) => (
    <Pressable
      onPress={onTap}
      style={{
        width: 52,
        height: 40,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: active ? withAlpha(AppColors.primary, 0.12) : 'transparent',
      }}
    >
      <Text style={{ fontSize: 16, fontWeight: '500', color: active ? AppColors.primary : Colors.black54 }}>{label}</Text>
    </Pressable>
  );

  return (
    <View>
      <Text style={{ fontSize: 12, fontWeight: '500', color: '#49454F' }}>Select time</Text>
      <View style={{ height: 20 }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }}>
        {spinner(
          String(hour12).padStart(2, '0'),
          () => setHour((h) => (h % 12 === 11 ? h - 11 : h + 1)),
          () => setHour((h) => (h % 12 === 0 ? h + 11 : h - 1)),
        )}
        <Text style={{ fontSize: 45, color: Colors.black87, marginHorizontal: 4 }}>:</Text>
        {spinner(
          String(minute).padStart(2, '0'),
          () => setMinute((m) => (m + 1) % 60),
          () => setMinute((m) => (m + 59) % 60),
        )}
        <View style={{ width: 12 }} />
        <View style={{ borderWidth: 1, borderColor: '#79747E', borderRadius: 8, overflow: 'hidden' }}>
          {periodButton('AM', !isPm, () => isPm && setHour((h) => h - 12))}
          <View style={{ height: 1, backgroundColor: '#79747E' }} />
          {periodButton('PM', isPm, () => !isPm && setHour((h) => h + 12))}
        </View>
      </View>
      <View style={{ height: 24 }} />
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', columnGap: 8 }}>
        <Pressable onPress={() => close()} style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
          <Text style={{ fontSize: 14, fontWeight: '500', color: AppColors.primary }}>Cancel</Text>
        </Pressable>
        <Pressable onPress={() => close({ hour, minute })} style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
          <Text style={{ fontSize: 14, fontWeight: '500', color: AppColors.primary }}>OK</Text>
        </Pressable>
      </View>
    </View>
  );
}
