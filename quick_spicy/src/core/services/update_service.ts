import { Platform } from 'react-native';
import SpInAppUpdates, {
  IAUAvailabilityStatus,
  IAUInstallStatus,
  IAUUpdateKind,
  type AndroidNeedsUpdateResponse,
  type StatusUpdateEvent,
} from 'sp-react-native-in-app-updates';

/** Service for checking and managing Google Play In-App Updates on Android. */
export class UpdateService {
  /**
   * Checks for available updates on the Google Play Store (Android only).
   *
   * - For immediate updates (critical/forced updates allowed by Play Store),
   *   displays full screen update flow blocking app usage until updated.
   * - For flexible updates (optional background updates), starts download and
   *   completes update upon successful download.
   */
  static async checkForUpdate(): Promise<void> {
    // In-app updates are only supported on Android.
    if (Platform.OS !== 'android') {
      console.log('In-App Update: Supported on Android only. Skipping check.');
      return;
    }

    try {
      console.log('In-App Update: Checking for available updates...');
      const inAppUpdates = new SpInAppUpdates(false);
      const updateInfo = (await inAppUpdates.checkNeedsUpdate()) as AndroidNeedsUpdateResponse;
      const other = updateInfo.other;

      if (other != null && other.updateAvailability === IAUAvailabilityStatus.AVAILABLE) {
        console.log('In-App Update: An update is available.');

        // 1. Check if an immediate update is allowed/required by Google Play
        if (other.isImmediateUpdateAllowed) {
          console.log('In-App Update: Starting immediate (forced) update flow.');
          const result = await inAppUpdates.startUpdate({ updateType: IAUUpdateKind.IMMEDIATE });
          console.log(`In-App Update: Immediate update completed with result: ${result}`);
        }
        // 2. Otherwise, check if a flexible update is allowed
        else if (other.isFlexibleUpdateAllowed) {
          console.log('In-App Update: Starting flexible (background) update flow.');
          // Dart's `startFlexibleUpdate()` resolves once the download finishes;
          // here the download outcome arrives through the status listener.
          const result = await new Promise<IAUInstallStatus>((resolve) => {
            const listener = (status: StatusUpdateEvent) => {
              const s = status.status;
              if (s === IAUInstallStatus.DOWNLOADED || s === IAUInstallStatus.FAILED || s === IAUInstallStatus.CANCELED) {
                inAppUpdates.removeStatusUpdateListener(listener);
                resolve(s);
              }
            };
            inAppUpdates.addStatusUpdateListener(listener);
            inAppUpdates.startUpdate({ updateType: IAUUpdateKind.FLEXIBLE }).catch(() => {
              inAppUpdates.removeStatusUpdateListener(listener);
              resolve(IAUInstallStatus.FAILED);
            });
          });

          if (result === IAUInstallStatus.DOWNLOADED) {
            console.log('In-App Update: Flexible update download successful. Completing update...');
            inAppUpdates.installUpdate();
            console.log('In-App Update: Flexible update applied successfully.');
          } else {
            console.log(`In-App Update: Flexible update cancelled or failed with result: ${IAUInstallStatus[result]}`);
          }
        } else {
          console.log('In-App Update: Update available, but neither immediate nor flexible updates are allowed.');
        }
      } else {
        console.log('In-App Update: App is up to date.');
      }
    } catch (e) {
      console.log(`In-App Update Error: Update check failed: ${e}`);
    }
  }
}
