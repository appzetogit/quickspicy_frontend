import { Linking, Platform } from 'react-native';
import * as StoreReview from 'expo-store-review';

export class ReviewService {
  /** Prompts the user for an in-app rating/review if available on the device. */
  static async requestReview(): Promise<void> {
    try {
      const isAvailable = await StoreReview.isAvailableAsync();
      if (isAvailable) {
        console.log('In-App Review: Requesting native review prompt.');
        await StoreReview.requestReview();
      } else {
        console.log('In-App Review API is not available on this device.');
      }
    } catch (e) {
      console.log(`Error triggering In-App Review: ${e}`);
    }
  }

  /** Opens the store listing (App Store / Play Store) directly. */
  static async openStoreListing({ appStoreId }: { appStoreId?: string | null } = {}): Promise<void> {
    try {
      const url =
        Platform.OS === 'ios' && appStoreId
          ? `itms-apps://itunes.apple.com/app/id${appStoreId}`
          : StoreReview.storeUrl();
      if (url == null) throw new Error('No store URL configured');
      await Linking.openURL(url);
    } catch (e) {
      console.log(`Error opening store listing: ${e}`);
    }
  }
}
