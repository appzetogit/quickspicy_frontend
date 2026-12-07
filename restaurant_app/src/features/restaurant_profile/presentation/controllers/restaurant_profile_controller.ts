import type { ImagePickerAsset } from 'expo-image-picker';
import { AsyncNotifier, AsyncNotifierProvider, AsyncValue } from '../../../../core/state/riverpod';
import type { RestaurantModel } from '../../../auth/domain/restaurant_model';
import { restaurantRepositoryProvider } from '../../data/restaurant_repository';

/**
 * Single cached source of the restaurant's own profile — every Explore
 * screen that needs restaurant data (outlet info, status, delivery
 * settings, bank details, zone setup) watches this instead of fetching on
 * its own.
 */
export class RestaurantProfileController extends AsyncNotifier<RestaurantModel> {
  build(): Promise<RestaurantModel> {
    return this.ref.read(restaurantRepositoryProvider).getCurrent();
  }

  async refresh(): Promise<void> {
    this.state = AsyncValue.loading();
    this.state = await AsyncValue.guard(() => this.ref.read(restaurantRepositoryProvider).getCurrent());
  }

  /**
   * Throws on failure — callers should catch and surface the message,
   * rather than have it silently swallowed into an error state.
   */
  /**
   * Resolves true when the edit was held for admin approval rather than
   * applied — callers must say so instead of "Saved", since the screen keeps
   * showing the old values until an admin approves.
   */
  async updateProfile(patch: Record<string, any>): Promise<boolean> {
    const repo = this.ref.read(restaurantRepositoryProvider);
    const { restaurant, heldForApproval } = await repo.updateProfile(patch);
    this.state = AsyncValue.data(restaurant);
    if (heldForApproval) {
      // The PATCH response has no pendingProfileChange / pendingBankChange;
      // GET /current does, and Outlet info shows them.
      try {
        this.state = AsyncValue.data(await repo.getCurrent());
      } catch (_) {
        // keep the PATCH result
      }
    }
    return heldForApproval;
  }

  /** Re-reads the profile without dropping to a loading state. */
  async refreshSilently(): Promise<void> {
    try {
      this.state = AsyncValue.data(await this.ref.read(restaurantRepositoryProvider).getCurrent());
    } catch (_) {
      // keep what is on screen
    }
  }

  async updateAvailability(isAcceptingOrders: boolean): Promise<void> {
    const updated = await this.ref.read(restaurantRepositoryProvider).updateAvailability(isAcceptingOrders);
    this.state = AsyncValue.data(updated);
  }

  /**
   * Resets approval status to `pending` server-side — caller must warn the
   * owner before invoking this on an already-approved restaurant.
   */
  async uploadProfileImage(file: ImagePickerAsset): Promise<void> {
    await this.ref.read(restaurantRepositoryProvider).uploadProfileImage(file);
    await this.refresh();
  }
}

export const restaurantProfileControllerProvider = AsyncNotifierProvider<RestaurantProfileController, RestaurantModel>(
  () => new RestaurantProfileController(),
);
