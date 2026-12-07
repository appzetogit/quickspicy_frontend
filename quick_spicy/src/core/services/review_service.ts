import * as StoreReview from 'expo-store-review';

/** Service for managing native store in-app review prompts (Google Play / App Store). */
export class ReviewService {
  /**
   * Prompts the user for an in-app review if the rating is 4 or 5 stars and
   * the native in-app review API is available on the device.
   */
  static async requestReviewIfQualified(rating: number): Promise<void> {
    // Only request review for positive feedback (4 or 5 stars)
    if (rating < 4) {
      console.log(`In-App Review: Rating is ${rating} (< 4 stars). Skipping review prompt.`);
      return;
    }

    try {
      const isAvailable = await StoreReview.isAvailableAsync();
      if (isAvailable) {
        console.log('In-App Review: API is available. Requesting review dialog...');
        await StoreReview.requestReview();
      } else {
        console.log('In-App Review: API is not available on this device.');
      }
    } catch (e) {
      console.log(`In-App Review Error: Failed to trigger in-app review: ${e}`);
    }
  }
}
