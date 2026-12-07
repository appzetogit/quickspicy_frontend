import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DeviceReadinessService, type ReadinessCheck } from '../../../../core/services/device_readiness_service';
import { AppColors } from '../../../../core/theme/app_colors';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { useAppTheme } from '../../../../presentation/branding/app_theme';
import { Icon } from '../../../../ui/Icon';
import { router } from '../../../../ui/router';
import { h, r, sp, w } from '../../../../ui/screen_util';
import { Text } from '../../../../ui/Text';

/**
 * Whether this launch has already put the readiness screen in front of the
 * rider. Without it, every trip back to the feed while a permission is still
 * missing would push the screen again.
 */
let _offeredThisLaunch = false;

/** Route the integration step registers for [DeliveryReadinessScreen]. */
const DELIVERY_READINESS_PATH = '/delivery-readiness';

/**
 * Puts [DeliveryReadinessScreen] in front of the rider if something critical
 * is still missing, at most once per app launch.
 *
 * This is the only thing that opens that screen. Until it existed, nothing
 * in the app referenced the screen at all, so "Display over other apps" could
 * never be granted — and without it the incoming-order card cannot be drawn,
 * which is why riders got a notification but never the popup.
 */
export async function offerDeliveryReadiness(): Promise<void> {
  if (_offeredThisLaunch) return;
  const blocking = await DeviceReadinessService.hasBlockingIssues();
  // Kept because "the rider never sees the prompt" and "the rider has nothing
  // left to fix" look identical from the outside: `adb logcat | grep READINESS`.
  console.log(`[READINESS] blocking issues outstanding: ${blocking}`);
  if (!blocking) return;
  _offeredThisLaunch = true;
  await router.push<void>(DELIVERY_READINESS_PATH);
}

/**
 * Walks the rider through the device settings that decide whether they actually
 * receive orders.
 *
 * Shown from the profile, and offered once when going online with something
 * outstanding. Re-checks on resume, because every fix here happens in the system
 * settings app and the rider comes back expecting the tick to have moved.
 */
export function DeliveryReadinessScreen() {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const [checks, setChecks] = useState<ReadinessCheck[] | null>(null);
  const mounted = useRef(true);

  const refresh = useCallback(async () => {
    const next = await DeviceReadinessService.evaluate();
    if (mounted.current) setChecks(next);
  }, []);

  useEffect(() => {
    mounted.current = true;
    void refresh();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh();
    });
    return () => {
      mounted.current = false;
      sub.remove();
    };
  }, [refresh]);

  const buildCheck = (check: ReadinessCheck) => {
    // Autostart cannot be read back on any ROM that has it, so it shows as a
    // neutral step to confirm rather than a red cross the rider can never clear.
    const unknown = check.id === 'autostart';

    return (
      <View
        key={check.id}
        style={{
          marginBottom: h(12),
          backgroundColor: theme.cardColor,
          borderRadius: 12,
          shadowColor: '#000',
          shadowOpacity: 0.15,
          shadowRadius: 1,
          shadowOffset: { width: 0, height: 1 },
          elevation: 1,
        }}
      >
        <View style={{ padding: r(14), flexDirection: 'row', alignItems: 'flex-start' }}>
          <Icon
            name={unknown ? 'help_outline_rounded' : check.satisfied ? 'check_circle_rounded' : 'error_outline_rounded'}
            color={
              unknown
                ? Colors.blueGrey
                : check.satisfied
                  ? AppColors.success
                  : check.critical
                    ? Colors.red
                    : AppColors.warning
            }
            size={sp(22)}
          />
          <View style={{ width: w(12) }} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: sp(14), fontWeight: '700' }}>{check.title}</Text>
            <View style={{ height: h(4) }} />
            <Text style={{ fontSize: sp(12), color: Colors.grey600, lineHeight: sp(12) * 1.35 }}>
              {check.description}
            </Text>
            {(unknown || !check.satisfied) && (
              <>
                <View style={{ height: h(10) }} />
                <Pressable
                  onPress={async () => {
                    await DeviceReadinessService.fix(check.id);
                    await refresh();
                  }}
                  style={({ pressed }) => ({
                    alignSelf: 'flex-start',
                    minHeight: 40,
                    paddingHorizontal: 24,
                    justifyContent: 'center',
                    borderRadius: 20,
                    borderWidth: 1,
                    borderColor: theme.colorScheme.outline,
                    opacity: pressed ? 0.7 : 1,
                  })}
                >
                  <Text style={{ fontSize: 14, fontWeight: '500', color: theme.primaryColor }}>
                    {unknown ? 'Open settings' : 'Fix now'}
                  </Text>
                </Pressable>
              </>
            )}
          </View>
        </View>
      </View>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.scaffoldBackgroundColor }}>
      <View
        style={{
          paddingTop: insets.top,
          height: 56 + insets.top,
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: theme.appBar.backgroundColor,
        }}
      >
        {router.canPop() && (
          <Pressable onPress={() => router.pop()} hitSlop={8} style={{ width: 56, alignItems: 'center' }}>
            <Icon name="arrow_back" color={theme.appBar.foregroundColor} />
          </Pressable>
        )}
        <Text
          numberOfLines={1}
          style={[theme.appBar.titleStyle, { marginLeft: router.canPop() ? 0 : 16, flex: 1 }]}
        >
          Order delivery settings
        </Text>
      </View>
      {checks == null ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={theme.primaryColor} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ padding: r(16), paddingBottom: r(16) + insets.bottom }}>
          <View
            style={{
              padding: r(14),
              backgroundColor: withAlpha(AppColors.rating, 0.12),
              borderRadius: r(12),
            }}
          >
            <Text style={{ fontSize: sp(13), lineHeight: sp(13) * 1.4 }}>
              {'Your phone can stop the app running in the background, which ' +
                'means you stop getting orders without any warning. Turn these ' +
                'on once and you are set.'}
            </Text>
          </View>
          <View style={{ height: h(16) }} />
          {checks.map(buildCheck)}
        </ScrollView>
      )}
    </View>
  );
}
