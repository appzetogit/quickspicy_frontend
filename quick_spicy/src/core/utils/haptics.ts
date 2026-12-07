import * as ExpoHaptics from 'expo-haptics';

/** Semantic wrapper over device haptics (port of haptics.dart). */
export class Haptics {
  /** Instant tactile acknowledgement for a tap. */
  static light() {
    void ExpoHaptics.impactAsync(ExpoHaptics.ImpactFeedbackStyle.Light).catch(() => {});
  }
  /** An action that meaningfully changed state. */
  static medium() {
    void ExpoHaptics.impactAsync(ExpoHaptics.ImpactFeedbackStyle.Medium).catch(() => {});
  }
  /** Big positive moments (order placed, payment success). */
  static success() {
    void ExpoHaptics.impactAsync(ExpoHaptics.ImpactFeedbackStyle.Medium).catch(() => {});
  }
  /** Rejection / validation failure. */
  static error() {
    void ExpoHaptics.impactAsync(ExpoHaptics.ImpactFeedbackStyle.Heavy).catch(() => {});
  }
}
