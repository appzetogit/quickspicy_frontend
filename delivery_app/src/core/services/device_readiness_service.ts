import { Linking, Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
import * as Notifications from 'expo-notifications';
import DeviceInfo from 'react-native-device-info';

import { NewOrderOverlayBridge } from './new_order_overlay_bridge';

/** One prerequisite for reliably receiving orders. */
export class ReadinessCheck {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly satisfied: boolean;

  /** Critical means orders will be missed outright, not merely degraded. */
  readonly critical: boolean;

  constructor(p: { id: string; title: string; description: string; satisfied: boolean; critical: boolean }) {
    this.id = p.id;
    this.title = p.title;
    this.description = p.description;
    this.satisfied = p.satisfied;
    this.critical = p.critical;
  }
}

/**
 * Checks the device settings that decide whether a rider actually receives
 * orders, and opens the right screen to fix each one.
 *
 * The foreground service asks Android to keep the process alive, but on Xiaomi,
 * Oppo, Vivo, Realme and Huawei that request is overridden by the vendor's own
 * battery and autostart rules. On those ROMs a rider can be "online" for hours
 * and never be offered anything, with nothing in the app to explain why. This is
 * what Zomato and Swiggy's permission onboarding exists to prevent.
 *
 * RN: the MethodChannel 'app.fooddelivery/device_readiness' maps to the native
 * module `DeviceReadiness`; without it each call returns its fallback, and the
 * app-settings / battery screens are opened through `Linking`.
 */
export class DeviceReadinessService {
  private static async _call<T>(method: string, fallback: T): Promise<T> {
    if (Platform.OS !== 'android') return fallback;
    try {
      const fn = (requireOptionalNativeModule('DeviceReadiness') as any)?.[method];
      if (typeof fn !== 'function') return fallback;
      const value = (await fn()) as T | null | undefined;
      return value ?? fallback;
    } catch {
      return fallback;
    }
  }

  static async manufacturer(): Promise<string> {
    let value = await DeviceReadinessService._call<string>('manufacturer', '');
    if (!value) {
      try {
        value = await DeviceInfo.getManufacturer();
      } catch {
        value = '';
      }
    }
    return value.toLowerCase();
  }

  /**
   * True when this ROM exposes an autostart screen at all. Stock Android and
   * Pixels do not, and offering a button that cannot open anything is worse
   * than not showing the step.
   */
  static hasAutoStartSettings(): Promise<boolean> {
    return DeviceReadinessService._call<boolean>('hasAutoStartSettings', false);
  }

  private static async _notificationsGranted(): Promise<boolean> {
    try {
      return (await Notifications.getPermissionsAsync()).granted;
    } catch {
      return false;
    }
  }

  private static async _openAppSettings(): Promise<void> {
    const opened = await DeviceReadinessService._call<boolean>('openAppSettings', false);
    if (!opened) await Linking.openSettings().catch(() => {});
  }

  static async evaluate(): Promise<ReadinessCheck[]> {
    if (Platform.OS !== 'android') return [];

    const notifications = await DeviceReadinessService._notificationsGranted();
    const battery = await DeviceReadinessService._call<boolean>('isIgnoringBatteryOptimizations', true);
    const hasAutoStart = await DeviceReadinessService.hasAutoStartSettings();
    const overlay = await NewOrderOverlayBridge.hasPermission();

    return [
      // RN: only listed when the native overlay is part of this build — without
      // it the permission can never read back as granted.
      ...(NewOrderOverlayBridge.isAvailable
        ? [
            new ReadinessCheck({
              id: 'overlay',
              title: 'Display over other apps',
              description:
                'Shows the full order card on top of whatever you are doing, so you ' +
                'can accept without opening the app. Without this you still get a ' +
                'notification, but it cannot show the whole order.',
              satisfied: overlay,
              critical: true,
            }),
          ]
        : []),
      new ReadinessCheck({
        id: 'notifications',
        title: 'Order notifications',
        description:
          'Required to alert you when a new order arrives. Without this you ' +
          'will not be told about orders at all.',
        satisfied: notifications,
        critical: true,
      }),
      new ReadinessCheck({
        id: 'battery',
        title: 'Unrestricted battery usage',
        description:
          'Stops Android pausing the app when your screen is off. This is the ' +
          'most common reason riders stop getting orders after a while.',
        satisfied: battery,
        critical: true,
      }),
      // Deliberately not treated as satisfied/unsatisfied: there is no API to
      // read this back on any of these ROMs, so claiming to know its state
      // would be a lie. It is presented as a step to confirm once.
      ...(hasAutoStart
        ? [
            new ReadinessCheck({
              id: 'autostart',
              title: 'Autostart / background run',
              description:
                'Your phone brand blocks apps from running in the background ' +
                'unless you allow it here. Turn on Autostart for this app.',
              satisfied: false,
              critical: true,
            }),
          ]
        : []),
    ];
  }

  static async fix(id: string): Promise<void> {
    switch (id) {
      case 'notifications':
        try {
          await Notifications.requestPermissionsAsync();
        } catch {
          // fall through to settings
        }
        if (!(await DeviceReadinessService._notificationsGranted())) {
          await DeviceReadinessService._openAppSettings();
        }
        break;
      case 'overlay':
        await NewOrderOverlayBridge.requestPermission();
        break;
      case 'battery': {
        const requested = await DeviceReadinessService._call<boolean>('requestIgnoreBatteryOptimizations', false);
        if (!requested) {
          // RN's sendIntent never resolves once Settings opens (it only rejects on failure), so cap the wait.
          await Promise.race([Linking.sendIntent('android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS'), new Promise<void>((r) => setTimeout(r, 1000))]).catch(() =>
            Linking.openSettings().catch(() => {}),
          );
        }
        break;
      }
      case 'autostart': {
        const opened = await DeviceReadinessService._call<boolean>('openAutoStartSettings', false);
        if (!opened) await DeviceReadinessService._openAppSettings();
        break;
      }
    }
  }

  /**
   * Whether anything the rider must fix is still outstanding.
   *
   * Autostart is excluded: it can never report as satisfied, so including it
   * would make the prompt reappear forever and train riders to dismiss it.
   */
  static async hasBlockingIssues(): Promise<boolean> {
    const checks = await DeviceReadinessService.evaluate();
    return checks.some((c) => c.critical && !c.satisfied && c.id !== 'autostart');
  }
}
