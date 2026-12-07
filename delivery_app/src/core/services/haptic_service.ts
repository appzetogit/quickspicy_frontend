import { Vibration } from 'react-native';
import * as ExpoHaptics from 'expo-haptics';

const ignore = () => {};

export class HapticService {
  // Singleton pattern
  private static readonly _instance = new HapticService();
  static instance(): HapticService {
    return HapticService._instance;
  }
  private constructor() {}

  // Global flag to enable or disable haptics
  enabled = true;

  static selection(): void {
    if (HapticService._instance.enabled) {
      ExpoHaptics.selectionAsync().catch(ignore);
    }
  }

  static light(): void {
    if (HapticService._instance.enabled) {
      ExpoHaptics.impactAsync(ExpoHaptics.ImpactFeedbackStyle.Light).catch(ignore);
    }
  }

  static medium(): void {
    if (HapticService._instance.enabled) {
      ExpoHaptics.impactAsync(ExpoHaptics.ImpactFeedbackStyle.Medium).catch(ignore);
    }
  }

  static heavy(): void {
    if (HapticService._instance.enabled) {
      // Calling vibrate() as well because some Android skins (like Vivo)
      // suppress or don't map heavyImpact() correctly.
      Vibration.vibrate(50);
      ExpoHaptics.impactAsync(ExpoHaptics.ImpactFeedbackStyle.Heavy).catch(ignore);
    }
  }

  static success(): void {
    if (HapticService._instance.enabled) {
      ExpoHaptics.impactAsync(ExpoHaptics.ImpactFeedbackStyle.Heavy).catch(ignore);
    }
  }

  static error(): void {
    if (HapticService._instance.enabled) {
      Vibration.vibrate(50);
    }
  }
}
