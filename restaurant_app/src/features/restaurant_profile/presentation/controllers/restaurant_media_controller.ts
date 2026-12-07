import type { ImagePickerAsset } from 'expo-image-picker';
import { AsyncNotifier, AsyncNotifierProvider, AsyncValue } from '../../../../core/state/riverpod';
import { restaurantRepositoryProvider } from '../../data/restaurant_repository';
import { RestaurantMediaModel } from '../../domain/restaurant_media_model';

export class RestaurantMediaController extends AsyncNotifier<RestaurantMediaModel> {
  async build(): Promise<RestaurantMediaModel> {
    const data = await this.ref.read(restaurantRepositoryProvider).getMedia();
    return RestaurantMediaModel.fromJson(data);
  }

  async refresh(): Promise<void> {
    this.state = AsyncValue.loading();
    this.state = await AsyncValue.guard(async () => {
      const data = await this.ref.read(restaurantRepositoryProvider).getMedia();
      return RestaurantMediaModel.fromJson(data);
    });
  }

  async uploadCoverImage(file: ImagePickerAsset): Promise<void> {
    const data = await this.ref.read(restaurantRepositoryProvider).uploadCoverImage(file);
    this.state = AsyncValue.data(RestaurantMediaModel.fromJson(data));
  }

  async uploadGalleryImages(files: ImagePickerAsset[]): Promise<void> {
    const data = await this.ref.read(restaurantRepositoryProvider).uploadGalleryImages(files);
    this.state = AsyncValue.data(RestaurantMediaModel.fromJson(data));
  }

  async deleteGalleryImage(imageUrl: string): Promise<void> {
    const data = await this.ref.read(restaurantRepositoryProvider).deleteGalleryImage(imageUrl);
    this.state = AsyncValue.data(RestaurantMediaModel.fromJson(data));
  }
}

export const restaurantMediaControllerProvider = AsyncNotifierProvider<RestaurantMediaController, RestaurantMediaModel>(
  () => new RestaurantMediaController(),
);
