import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { router } from '../../../../ui/router';
import { showDialog, showSnackBar } from '../../../../ui/overlay';
import { useProviderRef } from '../../../../core/state/riverpod';
import { useAppTheme } from '../../../../presentation/branding/app_theme';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { AppColors } from '../../../../config/theme/app_colors';
import { ApiException } from '../../../../core/network/api_exception';
import { restaurantRepositoryProvider } from '../../../restaurant_profile/data/restaurant_repository';

const _days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

interface DayTiming {
  isOpen: boolean;
  openingTime: string;
  closingTime: string;
  /** Windows after the first (dinner after lunch), set by admin: kept as they are. */
  moreSlots: { open: string; close: string }[];
}

function intTryParse(s: string | undefined): number | null {
  if (s == null || !/^\s*[-+]?\d+\s*$/.test(s)) return null;
  return parseInt(s, 10);
}

const pad2 = (n: number) => n.toString().padStart(2, '0');

function formatTimeLabel(hhmm: string): string {
  const parts = hhmm.split(':');
  const h = intTryParse(parts[0]) ?? 0;
  const m = intTryParse(parts.length > 1 ? parts[1] : '0') ?? 0;
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${pad2(hour12)}:${pad2(m)} ${period}`;
}

export function OutletTimingsScreen() {
  const ref = useProviderRef();
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();

  const [timings, setTimings] = useState<Record<string, DayTiming> | null>(null);
  const [expandedDay, setExpandedDay] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    void load();
    return () => {
      mountedRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const load = async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const raw = await ref.read(restaurantRepositoryProvider).getOutletTimings();
      const next: Record<string, DayTiming> = {};
      for (const day of _days) {
        const entry: Record<string, any> = { ...((raw[day] ?? {}) as Record<string, any>) };
        next[day] = {
          isOpen: entry['isOpen'] === true,
          openingTime: String(entry['openingTime'] || '09:00'),
          closingTime: String(entry['closingTime'] || '22:00'),
          moreSlots: (Array.isArray(entry['slots']) ? entry['slots'] : [])
            .slice(1)
            .map((s: any) => ({ open: String(s?.open ?? ''), close: String(s?.close ?? '') }))
            .filter((s: { open: string; close: string }) => s.open !== '' && s.close !== ''),
        };
      }
      if (!mountedRef.current) return;
      setTimings(next);
      setExpandedDay(_days[0]);
      setIsLoading(false);
    } catch (e) {
      if (!mountedRef.current) return;
      setIsLoading(false);
      setLoadError(e instanceof ApiException ? e.message : 'Failed to load outlet timings.');
    }
  };

  const save = async () => {
    if (timings == null) return;
    setIsSaving(true);
    try {
      const payload: Record<string, any> = {};
      for (const day of _days) {
        const t = timings[day];
        payload[day] = {
          isOpen: t.isOpen,
          openingTime: t.openingTime,
          closingTime: t.closingTime,
          // Without these the server kept the first window only.
          ...(t.moreSlots.length > 0
            ? { slots: [{ open: t.openingTime, close: t.closingTime }, ...t.moreSlots] }
            : {}),
        };
      }
      await ref.read(restaurantRepositoryProvider).updateOutletTimings(payload);
      if (mountedRef.current) {
        showSnackBar({ message: 'Outlet timings saved.' });
      }
    } catch (e) {
      const message = e instanceof ApiException ? e.message : 'Failed to save. Please try again.';
      if (mountedRef.current) {
        showSnackBar({ message, backgroundColor: AppColors.error });
      }
    } finally {
      if (mountedRef.current) setIsSaving(false);
    }
  };

  const updateDay = (day: string, patch: Partial<DayTiming>) =>
    setTimings((prev) => (prev == null ? prev : { ...prev, [day]: { ...prev[day], ...patch } }));

  const pickTime = async (day: string, { isOpening }: { isOpening: boolean }) => {
    const timing = timings![day];
    const current = isOpening ? timing.openingTime : timing.closingTime;
    const parts = current.split(':');
    const initial = {
      hour: intTryParse(parts[0]) ?? 9,
      minute: intTryParse(parts.length > 1 ? parts[1] : '0') ?? 0,
    };
    const picked = await showTimePicker(initial);
    if (picked == null) return;
    const formatted = `${pad2(picked.hour)}:${pad2(picked.minute)}`;
    updateDay(day, isOpening ? { openingTime: formatted } : { closingTime: formatted });
  };

  const onSurface = theme.colorScheme.onSurface;
  const canSave = !(timings == null || isSaving);

  const timeField = (label: string, value: string, onTap: () => void) => (
    <View>
      <Text style={{ ...theme.textTheme.bodyMedium, fontWeight: '700', color: onSurface }}>{label}</Text>
      <View style={{ height: 8 }} />
      <Pressable
        onPress={onTap}
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          paddingHorizontal: 12,
          paddingVertical: 12,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: withAlpha(theme.dividerColor, 0.5),
        }}
      >
        <Text>{formatTimeLabel(value)}</Text>
        <Icon name="schedule" size={16} color={withAlpha(onSurface, 0.6)} />
      </Pressable>
    </View>
  );

  const dayTile = (day: string) => {
    const timing = timings![day];
    const isExpanded = expandedDay === day;
    return (
      <View
        key={day}
        style={{
          backgroundColor: isExpanded ? withAlpha(onSurface, 0.05) : theme.cardColor,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: AppColors.surfaceVariantLight,
          marginBottom: 8,
        }}
      >
        <Pressable
          onPress={() => setExpandedDay(isExpanded ? null : day)}
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            paddingHorizontal: 16,
            paddingVertical: 12,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Icon name={isExpanded ? 'keyboard_arrow_up' : 'keyboard_arrow_down'} color={onSurface} />
            <View style={{ width: 8 }} />
            <Text style={{ ...theme.textTheme.titleMedium, fontWeight: '700' }}>{day}</Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text style={{ ...theme.textTheme.bodyMedium, color: withAlpha(onSurface, 0.6) }}>
              {timing.isOpen ? 'Open' : 'Closed'}
            </Text>
            <View style={{ width: 8 }} />
            <Switch
              value={timing.isOpen}
              onValueChange={(val) => updateDay(day, { isOpen: val })}
              thumbColor={timing.isOpen ? theme.colorScheme.surface : undefined}
              trackColor={{ true: theme.colorScheme.primary }}
            />
          </View>
        </Pressable>
        {isExpanded && timing.isOpen && (
          <View
            style={{
              padding: 16,
              backgroundColor: theme.cardColor,
              borderBottomLeftRadius: 12,
              borderBottomRightRadius: 12,
            }}
          >
            <View style={{ flexDirection: 'row' }}>
            <View style={{ flex: 1 }}>
              {timeField('Opening', timing.openingTime, () => pickTime(day, { isOpening: true }))}
            </View>
            <View style={{ width: 16 }} />
            <View style={{ flex: 1 }}>
              {timeField('Closing', timing.closingTime, () => pickTime(day, { isOpening: false }))}
            </View>
            </View>
            {timing.moreSlots.length > 0 && (
              <Text style={{ ...theme.textTheme.bodyMedium, marginTop: 12, color: withAlpha(onSurface, 0.6) }}>
                {`Also open ${timing.moreSlots.map((s) => `${formatTimeLabel(s.open)} – ${formatTimeLabel(s.close)}`).join(', ')}`}
              </Text>
            )}
          </View>
        )}
      </View>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.scaffoldBackgroundColor }}>
      {/* AppBar */}
      <View style={{ paddingTop: insets.top, backgroundColor: theme.scaffoldBackgroundColor }}>
        <View style={{ height: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4 }}>
          <Pressable
            onPress={() => router.pop()}
            style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name="arrow_back" color={onSurface} />
          </Pressable>
          <View style={{ flex: 1, alignItems: 'center' }}>
            <Text style={{ ...theme.textTheme.titleLarge, fontWeight: '700' }}>Outlet timings</Text>
          </View>
          <View style={{ paddingRight: 12, paddingVertical: 8 }}>
            <Pressable
              disabled={!canSave}
              onPress={save}
              style={{
                backgroundColor: canSave ? theme.colorScheme.primary : withAlpha(onSurface, 0.12),
                borderRadius: 8,
                paddingHorizontal: 16,
                paddingVertical: 8,
                minHeight: 36,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {isSaving ? (
                <ActivityIndicator size={16} color={Colors.white} />
              ) : (
                <Text
                  style={{
                    ...theme.textTheme.labelLarge,
                    fontWeight: '700',
                    color: canSave ? theme.colorScheme.onPrimary : withAlpha(onSurface, 0.38),
                  }}
                >
                  Save
                </Text>
              )}
            </Pressable>
          </View>
        </View>
      </View>
      {isLoading ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={theme.colorScheme.primary} />
        </View>
      ) : loadError != null ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ padding: 24 }}>
            <Text style={{ textAlign: 'center' }}>{loadError}</Text>
          </View>
        </View>
      ) : (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 16 + insets.bottom }}>
          {_days.map(dayTile)}
        </ScrollView>
      )}
    </View>
  );
}

// ---------------------------------------------------------------------------
// showTimePicker — RN: no native time picker package is installed, so this is
// a small Material-style dialog (hour / minute steppers + AM/PM).
// ---------------------------------------------------------------------------

interface TimeOfDay {
  hour: number;
  minute: number;
}

function showTimePicker(initialTime: TimeOfDay): Promise<TimeOfDay | undefined> {
  return showDialog<TimeOfDay>({
    builder: (close) => <TimePickerBody initial={initialTime} onDone={close} />,
  });
}

function TimePickerBody({ initial, onDone }: { initial: TimeOfDay; onDone: (t?: TimeOfDay) => void }) {
  const theme = useAppTheme();
  const [hour, setHour] = useState(((initial.hour % 24) + 24) % 24);
  const [minute, setMinute] = useState(((initial.minute % 60) + 60) % 60);
  const primary = theme.colorScheme.primary;
  const onSurface = theme.colorScheme.onSurface;
  const isPm = hour >= 12;
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;

  const stepper = (value: string, onUp: () => void, onDown: () => void) => (
    <View style={{ alignItems: 'center' }}>
      <Pressable onPress={onUp} hitSlop={8} style={{ padding: 4 }}>
        <Icon name="keyboard_arrow_up" color={onSurface} size={28} />
      </Pressable>
      <View
        style={{
          width: 80,
          height: 72,
          borderRadius: 8,
          backgroundColor: withAlpha(primary, 0.12),
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={{ fontSize: 40, color: primary }}>{value}</Text>
      </View>
      <Pressable onPress={onDown} hitSlop={8} style={{ padding: 4 }}>
        <Icon name="keyboard_arrow_down" color={onSurface} size={28} />
      </Pressable>
    </View>
  );

  const periodButton = (label: string, selected: boolean, onPress: () => void) => (
    <Pressable
      onPress={onPress}
      style={{
        width: 52,
        height: 36,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: selected ? withAlpha(primary, 0.12) : 'transparent',
      }}
    >
      <Text style={{ fontWeight: '600', color: selected ? primary : withAlpha(onSurface, 0.6) }}>{label}</Text>
    </Pressable>
  );

  return (
    <View>
      <Text style={{ fontSize: 12, fontWeight: '500', color: withAlpha(onSurface, 0.6) }}>Select time</Text>
      <View style={{ height: 20 }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }}>
        {stepper(
          pad2(hour12),
          () => setHour((h) => (h + 1) % 24),
          () => setHour((h) => (h + 23) % 24),
        )}
        <Text style={{ fontSize: 40, color: onSurface, marginHorizontal: 6 }}>:</Text>
        {stepper(
          pad2(minute),
          () => setMinute((m) => (m + 1) % 60),
          () => setMinute((m) => (m + 59) % 60),
        )}
        <View style={{ width: 12 }} />
        <View style={{ borderRadius: 8, borderWidth: 1, borderColor: theme.colorScheme.outline, overflow: 'hidden' }}>
          {periodButton('AM', !isPm, () => isPm && setHour((h) => h - 12))}
          <View style={{ height: 1, backgroundColor: theme.colorScheme.outline }} />
          {periodButton('PM', isPm, () => !isPm && setHour((h) => h + 12))}
        </View>
      </View>
      <View style={{ height: 24 }} />
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8 }}>
        <Pressable onPress={() => onDone(undefined)} style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
          <Text style={{ color: primary, fontWeight: '500' }}>Cancel</Text>
        </Pressable>
        <Pressable onPress={() => onDone({ hour, minute })} style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
          <Text style={{ color: primary, fontWeight: '500' }}>OK</Text>
        </Pressable>
      </View>
    </View>
  );
}
