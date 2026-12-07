import { Linking, Platform } from 'react-native';

/**
 * Best-effort whitelisting so aggressive OEM battery managers stop blocking
 * the app's process from starting to show the new-order alert when killed.
 *
 * Two independent mechanisms, both Android-only:
 * - The stock Doze/App Standby exemption (works everywhere, one system API).
 * - OEM "Autostart"/"background pop-up" screens (Xiaomi, Vivo, Oppo, Huawei,
 *   Asus, Letv), which stock Android has no API for at all.
 */
export class BatteryOptimizationService {
  private constructor() {}

  /**
   * Requests exemption from Doze/App Standby battery optimization.
   *
   * A no-op (returns true) on non-Android platforms.
   * RN: no permission_handler — the exemption cannot be read or requested
   * directly, so this opens the system's battery-optimization list and
   * returns false (granted state unknown).
   */
  static async requestIgnoreBatteryOptimizations(): Promise<boolean> {
    if (Platform.OS !== 'android') return true;
    try {
      // RN's sendIntent never resolves once Settings opens (it only rejects on failure), so cap the wait.
      await Promise.race([Linking.sendIntent('android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS'), new Promise<void>((r) => setTimeout(r, 1000))]);
      return false;
    } catch (e) {
      if (__DEV__) console.log(`requestIgnoreBatteryOptimizations failed: ${e}`);
      return false;
    }
  }

  /**
   * Opens this device's manufacturer-specific Autostart settings screen, if
   * one is recognized. Returns false on stock/unrecognized firmware — the
   * Doze exemption above is the only thing that applies there.
   *
   * RN: Linking.sendIntent cannot target an explicit component, so the OEM
   * activities (com.miui.securitycenter, com.coloros.safecenter, com.oppo.safe,
   * com.iqoo.secure, com.vivo.permissionmanager, com.huawei.systemmanager,
   * com.asus.mobilemanager, com.letv.android.letvsafe) cannot be launched;
   * this always reports "not recognized".
   */
  static async openAutostartSettings(): Promise<boolean> {
    return false;
  }
}
