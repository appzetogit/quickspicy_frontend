import { Linking, Platform } from 'react-native';
import * as StoreReview from 'expo-store-review';

export class ReviewService {
  /** Prompts the user for an in-app review if available on the device. */
  static async requestReview(): Promise<void> {
    try {
      const isAvailable = await StoreReview.isAvailableAsync();
      if (isAvailable) {
        console.log('In-App Review: Prompting native review dialog.');
        await StoreReview.requestReview();
      } else {
        console.log('In-App Review: API not available on this device.');
      }
    } catch (e) {
      console.log(`In-App Review Error: ${e}`);
    }
  }

  /** Triggers an in-app review prompt if the user provided a positive rating (rating >= 4). */
  static async requestReviewIfEligible(rating: number): Promise<void> {
    if (rating >= 4) {
      console.log(`In-App Review: User rated ${rating}/5 stars — requesting review.`);
      await ReviewService.requestReview();
    } else {
      console.log(`In-App Review: Rating (${rating}/5) below threshold of 4. Skipping prompt.`);
    }
  }

  /** Opens the store listing page in Play Store or App Store. */
  static async openStoreListing({ appStoreId }: { appStoreId?: string | null } = {}): Promise<void> {
    try {
      const url =
        Platform.OS === 'ios' && appStoreId
          ? `itms-apps://itunes.apple.com/app/id${appStoreId}`
          : StoreReview.storeUrl();
      if (url == null) throw new Error('No store URL configured');
      await Linking.openURL(url);
    } catch (e) {
      console.log(`In-App Review Error opening store listing: ${e}`);
    }
  }
}
