import React, { useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useProviderRef, useWatch } from '../../../core/state/riverpod';
import { Haptics } from '../../../core/utils/haptics';
import { nextOpeningLabel } from '../../../data/models/next_opening';
import { restaurantDetailProvider } from '../../../di/catalog_providers';
import { Icon } from '../../../ui/Icon';
import { Text } from '../../../ui/Text';
import { buildLocation, router } from '../../../ui/router';
import { showDialog, showModalBottomSheet } from '../../../ui/overlay';
import { AppColors, Colors, usePalette, withAlpha } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import { useAppRefreshControl } from '../../common_widgets/app_refresh_indicator';
import { AppSnackbar } from '../../common_widgets/app_snackbar';
import { hiddenRestaurantsProvider } from '../viewmodels/hidden_restaurants';

const _days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const _ink = '#0F172A';
const _muted = '#64748B';

export interface RestaurantInfoScreenProps {
  restaurantId: string;
  /** Shown straight away, before the detail arrives. */
  name: string;
  /** RN: how this page closes (overlay close when opened via [open]); defaults to router.pop. */
  onClose?: () => void;
}

/**
 * What the "i" beside a restaurant's name opens: address and directions,
 * opening hours for every day, and the licence details — all from
 * `GET /restaurants/:id`. Anything the restaurant has not filled in is left
 * out rather than shown blank.
 */
export function RestaurantInfoScreen({ restaurantId, name: widgetName, onClose }: RestaurantInfoScreenProps) {
  const palette = usePalette();
  const ref = useProviderRef();
  const insets = useSafeAreaInsets();
  const [hoursOpen, setHoursOpen] = useState(false);

  const pop = () => (onClose ? onClose() : router.pop());

  const async = useWatch(restaurantDetailProvider(restaurantId));
  const r = async.value ?? null;
  const hiddenMap = useWatch(hiddenRestaurantsProvider);

  const refreshControl = useAppRefreshControl(async () => {
    ref.invalidate(restaurantDetailProvider(restaurantId));
    await ref.read(restaurantDetailProvider(restaurantId).future);
  });

  const bg = palette.bg('#F4F5F7');

  // -------------------------------------------------------------------------
  // Hours: "Open now • Closes 10:00 pm", expanding to the full week.
  // -------------------------------------------------------------------------
  const hours = (r: Record<string, any>) => {
    const timings: Record<string, any> =
      r['outletTimings'] != null && typeof r['outletTimings'] === 'object' ? r['outletTimings'] : {};
    const today = _days[(new Date().getDay() + 6) % 7];
    const openNow = r['isOpenNow'] === true || (r['isOpenNow'] == null && r['isOpen'] === true);

    const dayHours = (day: string): string => {
      const t = timings[day];
      if (t != null && typeof t === 'object' && !Array.isArray(t)) {
        if (t['isOpen'] === false) return 'Closed';
        const slots: Record<string, any>[] = Array.isArray(t['slots'])
          ? t['slots'].filter((s: unknown) => s != null && typeof s === 'object' && !Array.isArray(s))
          : [];
        if (slots.length > 0) {
          return slots.map((s) => `${_clock(s['open'])} - ${_clock(s['close'])}`).join(', ');
        }
        return `${_clock(t['openingTime'])} - ${_clock(t['closingTime'])}`;
      }
      // No per-day timings: the restaurant's single daily hours.
      const days = Array.isArray(r['openDays'])
        ? new Set<string>(r['openDays'].filter((d: unknown) => typeof d === 'string'))
        : null;
      if (days != null && days.size > 0 && !days.has(day)) return 'Closed';
      return `${_clock(r['openingTime'])} - ${_clock(r['closingTime'])}`;
    };

    const todayHours = dayHours(today);
    const closes = todayHours.includes(' - ') ? todayHours.split(' - ').pop()! : '';
    const reason = `${r['openStatusReason'] ?? ''}`;
    const nextLabel = !openNow ? nextOpeningLabel(r, { reason }) : '';

    return (
      <View>
        <Pressable onPress={() => setHoursOpen((v) => !v)}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Icon name="schedule_rounded" size={20} color={_muted} />
            <View style={{ width: 12 }} />
            <Text style={{ flex: 1, fontSize: 14, color: _ink }}>
              <Text
                style={{
                  color: openNow ? palette.fg('#16A34A') : palette.fg('#DC2626'),
                  fontWeight: '700',
                  fontSize: 14,
                }}
              >
                {openNow ? 'Open now' : 'Closed now'}
              </Text>
              {openNow && closes.length > 0 ? ` • Closes ${closes}` : null}
              {!openNow && nextLabel.length > 0 ? ` • ${nextLabel}` : null}
            </Text>
            <Icon name={hoursOpen ? 'keyboard_arrow_up_rounded' : 'keyboard_arrow_down_rounded'} color={_muted} />
          </View>
        </Pressable>
        {hoursOpen && (
          <>
            <View style={{ height: 10 }} />
            {_days.map((day) => (
              <View key={day} style={{ paddingLeft: 32, paddingBottom: 8, flexDirection: 'row' }}>
                <Text
                  style={{
                    flex: 1,
                    fontSize: 14,
                    color: day === today ? _ink : _muted,
                    fontWeight: day === today ? '800' : '500',
                  }}
                >
                  {day}
                </Text>
                <Text style={{ fontSize: 14, color: _ink, fontWeight: day === today ? '800' : '500' }}>
                  {dayHours(day)}
                </Text>
              </View>
            ))}
          </>
        )}
      </View>
    );
  };

  const _directions = async (p: { lat: number; lng: number }) => {
    Haptics.light();
    let ok = false;
    try {
      await Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`);
      ok = true;
    } catch {
      ok = false;
    }
    if (!ok) {
      AppSnackbar.error('Could not open maps on this phone');
    }
  };

  const mainCard = (r: Record<string, any>) => {
    const name = (r['restaurantName'] ?? r['name'] ?? widgetName).toString();
    const cuisines = Array.isArray(r['cuisines'])
      ? r['cuisines'].filter((c: unknown) => typeof c === 'string').join(', ')
      : '';
    const subtitle = [...(cuisines.length > 0 ? [cuisines] : []), ...(r['pureVegRestaurant'] === true ? ['Pure Veg'] : [])].join(
      ' · ',
    );
    const address = _address(r);
    const point = _point(r);
    const sinceDate = _tryParseDate(`${r['createdAt'] ?? ''}`);
    const since = sinceDate?.getFullYear() ?? null;
    const owner = `${r['ownerName'] ?? ''}`.trim();

    return (
      <View style={{ padding: 18, backgroundColor: palette.bg(Colors.white), borderRadius: 18 }}>
        <Text style={{ fontSize: 22, fontWeight: '900', color: _ink }}>{name}</Text>
        {subtitle.length > 0 && (
          <>
            <View style={{ height: 4 }} />
            <Text style={{ fontSize: 13, color: _muted }}>{subtitle}</Text>
          </>
        )}
        {owner.length > 0 && (
          <>
            <View style={{ height: 8 }} />
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Icon name="person_outline_rounded" size={18} color={_muted} />
              <View style={{ width: 6 }} />
              <Text style={{ flex: 1, fontSize: 14, color: _muted }}>
                {'Owner: '}
                <Text style={{ fontSize: 14, fontWeight: '700', color: _ink }}>{owner}</Text>
              </Text>
            </View>
          </>
        )}
        {address.length > 0 && (
          <>
            <View style={{ height: 10 }} />
            <Text style={{ fontSize: 14, lineHeight: 14 * 1.4, color: _ink }}>{address}</Text>
          </>
        )}
        {point != null && (
          <>
            <View style={{ height: 12 }} />
            <Pressable
              onPress={() => void _directions(point)}
              style={{
                alignSelf: 'flex-start',
                height: 40,
                paddingLeft: 16,
                paddingRight: 24,
                borderRadius: 22,
                borderWidth: 1,
                borderColor: withAlpha(AppColors.primary, 0.4),
                flexDirection: 'row',
                alignItems: 'center',
              }}
            >
              <Icon name="directions_rounded" size={18} color={AppColors.primary} />
              <View style={{ width: 8 }} />
              <Text style={{ fontWeight: '800', color: AppColors.primary, fontSize: 14 }}>Directions</Text>
            </Pressable>
          </>
        )}
        <DashedDivider />
        {hours(r)}
        {since != null && (
          <>
            <DashedDivider />
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Icon name="storefront_outlined" size={20} color={_muted} />
              <View style={{ width: 12 }} />
              <Text style={{ fontSize: 14, color: _ink }}>{`On Quick Spicy since ${since}`}</Text>
            </View>
          </>
        )}
      </View>
    );
  };

  const _hide = async () => {
    Haptics.light();
    const ok = await showDialog<boolean>({
      builder: (close) => <HideDialog name={widgetName} close={close} />,
    });
    if (ok !== true) return;

    const hidden = ref.read(hiddenRestaurantsProvider.notifier);
    await hidden.hide(restaurantId, widgetName);
    AppSnackbar.success(`${widgetName} is hidden`, {
      action: { label: 'Undo', onPressed: () => void hidden.unhide(restaurantId) },
    });
  };

  const _unhide = async () => {
    Haptics.light();
    await ref.read(hiddenRestaurantsProvider.notifier).unhide(restaurantId);
    AppSnackbar.success(`${widgetName} will show up again`);
  };

  /** "Had a bad experience here?" — hide it from every list, or bring it back. */
  const hideCard = () => {
    const hidden = Object.prototype.hasOwnProperty.call(hiddenMap, restaurantId);
    return (
      <View
        style={{
          paddingLeft: 18,
          paddingTop: 16,
          paddingRight: 10,
          paddingBottom: 6,
          backgroundColor: palette.bg(Colors.white),
          borderRadius: 18,
        }}
      >
        <Text style={{ fontSize: 15, fontWeight: '800', color: _ink }}>Had a bad experience here?</Text>
        {/* ListTile(contentPadding: zero) */}
        <Pressable
          onPress={() => void (hidden ? _unhide() : _hide())}
          style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center' }}
        >
          <Icon name={hidden ? 'visibility_outlined' : 'visibility_off_outlined'} color={_ink} size={24} />
          <View style={{ width: 16 }} />
          <Text style={{ flex: 1, fontSize: 15, color: _ink }}>
            {hidden ? 'Unhide this restaurant' : 'Hide this restaurant'}
          </Text>
          <Icon name="chevron_right_rounded" color={_muted} size={24} />
        </Pressable>
      </View>
    );
  };

  const legal = (r: Record<string, any>) => {
    const rows: [string, string][] = (
      [
        ['Legal Name', `${r['gstLegalName'] ?? ''}`.trim()],
        ['GST Number', `${r['gstNumber'] ?? ''}`.trim()],
        ['FSSAI Lic No', `${r['fssaiNumber'] ?? ''}`.trim()],
      ] as [string, string][]
    ).filter((row) => row[1].length > 0);
    return rows.map(([label, value]) => (
      <View key={label} style={{ paddingLeft: 4, paddingRight: 4, paddingTop: 16 }}>
        <Text style={{ fontSize: 14, color: _muted }}>{label}</Text>
        <View style={{ height: 4 }} />
        <Text style={{ fontSize: 14, color: _muted, fontWeight: '600', letterSpacing: 0.5 }}>{value}</Text>
      </View>
    ));
  };

  return (
    <View style={{ flex: 1, backgroundColor: bg }}>
      {/* AppBar */}
      <View style={{ paddingTop: insets.top, backgroundColor: bg }}>
        <View style={{ height: 56, justifyContent: 'center', paddingHorizontal: 4 }}>
          <Pressable onPress={pop} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="arrow_back_rounded" color={_ink} size={24} />
          </Pressable>
        </View>
      </View>

      <View style={{ flex: 1 }}>
        {r == null ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            {async.isLoading ? (
              <ActivityIndicator color={AppColors.primary} size="large" />
            ) : (
              <Pressable
                onPress={() => ref.invalidate(restaurantDetailProvider(restaurantId))}
                style={{ paddingHorizontal: 12, paddingVertical: 8 }}
              >
                <Text style={{ color: AppColors.primary, fontWeight: '500' }}>Could not load details. Tap to retry</Text>
              </Pressable>
            )}
          </View>
        ) : (
          <ScrollView
            refreshControl={refreshControl}
            alwaysBounceVertical
            contentContainerStyle={{ paddingLeft: 16, paddingRight: 16, paddingTop: 4, paddingBottom: 24 }}
          >
            {mainCard(r)}
            <View style={{ height: 12 }} />
            {hideCard()}
            {legal(r)}
          </ScrollView>
        )}
      </View>

      {/* bottomNavigationBar: SafeArea(minimum: LTRB(16, 8, 16, 12)) */}
      <View
        style={{
          paddingLeft: Math.max(16, insets.left),
          paddingRight: Math.max(16, insets.right),
          paddingTop: 8,
          paddingBottom: Math.max(12, insets.bottom),
        }}
      >
        <Pressable
          onPress={pop}
          style={({ pressed }) => ({
            height: 52,
            backgroundColor: AppColors.primary,
            borderRadius: 14,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: pressed ? 0.9 : 1,
          })}
        >
          <Text style={{ color: Colors.white, fontSize: 16, fontWeight: '800' }}>Go back to menu</Text>
        </Pressable>
      </View>
    </View>
  );
}

/**
 * RN: the Dart pushed this as a MaterialPageRoute on the root navigator (above
 * the tab bar and View Cart bar). It is shown here as a full-screen overlay
 * page until a router entry exists.
 */
RestaurantInfoScreen.open = (id: string, name: string): Promise<void> => {
  Haptics.light();
  return router.push(buildLocation(`/restaurant-info/${id}`, { name })).then(() => undefined);
};

function HideDialog({ name, close }: { name: string; close: (v?: boolean) => void }) {
  const theme = useAppTheme();
  const palette = usePalette();
  return (
    <View>
      <Text style={{ fontSize: 24, color: theme.colorScheme.onSurface }}>{`Hide ${name}?`}</Text>
      <View style={{ height: 16 }} />
      <Text style={{ fontSize: 14, color: theme.isDark ? '#CAC4D0' : '#49454F' }}>
        {"You won't see it on Home, in search or in restaurant lists. " +
          'You can unhide it any time from Account › Hidden restaurants.'}
      </Text>
      <View style={{ height: 24 }} />
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
        <Pressable onPress={() => close(false)} style={{ paddingHorizontal: 12, height: 40, justifyContent: 'center' }}>
          <Text style={{ fontSize: 14, fontWeight: '500', color: AppColors.primary }}>Cancel</Text>
        </Pressable>
        <View style={{ width: 8 }} />
        <Pressable onPress={() => close(true)} style={{ paddingHorizontal: 12, height: 40, justifyContent: 'center' }}>
          <Text style={{ fontSize: 14, fontWeight: '500', color: palette.fg('#DC2626') }}>Hide</Text>
        </Pressable>
      </View>
    </View>
  );
}

function DashedDivider() {
  const palette = usePalette();
  const [width, setWidth] = useState(0);
  const count = Math.floor(width / 8);
  return (
    <View style={{ paddingVertical: 14 }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <View style={{ flexDirection: 'row', height: 1, overflow: 'hidden' }}>
        {Array.from({ length: count }, (_, i) => (
          <View key={i} style={{ width: 4, height: 1, marginRight: 4, backgroundColor: palette.bg('#E2E8F0') }} />
        ))}
      </View>
    </View>
  );
}

function _tryParseDate(s: string): Date | null {
  if (s.trim().length === 0) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

function _address(r: Record<string, any>): string {
  const parts = [r['addressLine1'], r['area'], r['city'], r['pincode']]
    .map((e) => `${e ?? ''}`.trim())
    .filter((e) => e.length > 0);
  // Skip a part the address already contains ("17/C, New Palasia" plus an
  // area of "New Palasia" read "New Palasia, New Palasia").
  const kept: string[] = [];
  for (const part of parts) {
    if (!kept.join(', ').toLowerCase().includes(part.toLowerCase())) {
      kept.push(part);
    }
  }
  if (kept.length > 0) return kept.join(', ');
  return `${r['formattedAddress'] ?? ''}`.trim();
}

function _parseDouble(s: string): number | null {
  const t = s.trim();
  if (t.length === 0) return null;
  const n = Number(t);
  return Number.isNaN(n) ? null : n;
}

function _point(r: Record<string, any>): { lat: number; lng: number } | null {
  const lat = _parseDouble(`${r['latitude'] ?? ''}`);
  const lng = _parseDouble(`${r['longitude'] ?? ''}`);
  if (lat == null || lng == null || (lat === 0 && lng === 0)) return null;
  return { lat, lng };
}

/** "09:00" / "21:30" → "9:00 am" / "9:30 pm". */
function _clock(raw: unknown): string {
  const m = /^(\d{1,2}):(\d{2})/.exec(`${raw ?? ''}`);
  if (m == null) return `${raw ?? ''}`;
  const h = parseInt(m[1], 10);
  const period = h >= 12 ? 'pm' : 'am';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${m[2]} ${period}`;
}
