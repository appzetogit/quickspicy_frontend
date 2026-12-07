import type { ImagePickerAsset } from 'expo-image-picker';
import { Provider } from '../../../core/state/riverpod';
import { dioProvider, type Dio } from '../../../core/network/dio_client';
import { xFileToMultipart } from '../../../core/utils/multipart_utils';
import { RestaurantModel } from '../../auth/domain/restaurant_model';

/** Dart `XFile` → the picked asset from expo-image-picker. */
type XFile = ImagePickerAsset;

const asMap = (data: unknown): Record<string, any> => ({ ...((data ?? {}) as Record<string, any>) });

// RN: FormData parts need an explicit multipart Content-Type for axios.
const _multipart = { headers: { 'Content-Type': 'multipart/form-data' } };

/**
 * All Explore-section screens that read/write the restaurant's own profile
 * go through this repository — see restaurant_profile_controller.ts for
 * the caching layer on top.
 */
export class RestaurantRepository {
  constructor(private readonly _dio: Dio) {}

  async getCurrent(): Promise<RestaurantModel> {
    const response = await this._dio.get('/food/restaurant/current');
    const data = asMap(response.data);
    return RestaurantModel.fromJson(asMap(data['restaurant']));
  }

  /**
   * `heldForApproval` is true when the server filed (part of) the edit as a
   * change request for admin review instead of applying it: an approved
   * restaurant's name, contact, KYC and bank fields (`profileChangeRequest` /
   * `bankChangeRequest` with status 'pending' on the response).
   */
  async updateProfile(patch: Record<string, any>): Promise<{ restaurant: RestaurantModel; heldForApproval: boolean }> {
    const response = await this._dio.patch('/food/restaurant/profile', patch);
    const data = asMap(response.data);
    const restaurant = asMap(data['restaurant']);
    const held = (v: unknown) => asMap(v)['status'] === 'pending';
    return {
      restaurant: RestaurantModel.fromJson(restaurant),
      heldForApproval: held(restaurant['profileChangeRequest']) || held(restaurant['bankChangeRequest']),
    };
  }

  async updateAvailability(isAcceptingOrders: boolean): Promise<RestaurantModel> {
    const response = await this._dio.patch('/food/restaurant/availability', { isAcceptingOrders });
    const data = asMap(response.data);
    return RestaurantModel.fromJson(asMap(data['restaurant']));
  }

  /** `{ "Monday": { "isOpen": true, "openingTime": "09:00", "closingTime": "22:00" }, ... }` */
  async getOutletTimings(): Promise<Record<string, any>> {
    const response = await this._dio.get('/food/restaurant/outlet-timings');
    const data = asMap(response.data);
    return asMap(data['outletTimings']);
  }

  async updateOutletTimings(outletTimings: Record<string, any>): Promise<Record<string, any>> {
    const response = await this._dio.put('/food/restaurant/outlet-timings', { outletTimings });
    const data = asMap(response.data);
    return asMap(data['outletTimings']);
  }

  /**
   * Pre-uploads a document image (PAN/GST/FSSAI/UPI-QR/etc.) and returns its
   * URL — the caller then folds that URL into an `updateProfile` patch.
   */
  async uploadAttachment(file: XFile, { folder = 'others' }: { folder?: string } = {}): Promise<string> {
    const formData = new FormData();
    formData.append('folder', folder);
    formData.append('file', (await xFileToMultipart(file)) as any);
    const response = await this._dio.post('/food/restaurant/upload-attachment', formData, _multipart);
    const data = asMap(response.data);
    return (data['url'] ?? '').toString();
  }

  /**
   * Uploading a new logo resets the restaurant's approval status to
   * `pending` server-side — callers must warn the owner before calling this
   * on an already-approved restaurant.
   */
  async uploadProfileImage(file: XFile): Promise<string> {
    const formData = new FormData();
    formData.append('file', (await xFileToMultipart(file)) as any);
    const response = await this._dio.post('/food/restaurant/profile/profile-image', formData, _multipart);
    const data = asMap(response.data);
    const profileImage = asMap(data['profileImage']);
    return (profileImage['url'] ?? '').toString();
  }

  async getMedia(): Promise<Record<string, any>> {
    const response = await this._dio.get('/food/restaurant/media');
    return asMap(response.data);
  }

  async uploadCoverImage(file: XFile): Promise<Record<string, any>> {
    const formData = new FormData();
    formData.append('file', (await xFileToMultipart(file)) as any);
    const response = await this._dio.post('/food/restaurant/media/cover-image', formData, _multipart);
    return asMap(response.data);
  }

  async uploadGalleryImages(files: XFile[]): Promise<Record<string, any>> {
    const formData = new FormData();
    for (const file of files) {
      formData.append('files', (await xFileToMultipart(file)) as any);
    }
    const response = await this._dio.post('/food/restaurant/media/gallery', formData, _multipart);
    return asMap(response.data);
  }

  async deleteGalleryImage(imageUrl: string): Promise<Record<string, any>> {
    const response = await this._dio.delete('/food/restaurant/media/gallery', { data: { imageUrl } });
    return asMap(response.data);
  }
}

export const restaurantRepositoryProvider = Provider<RestaurantRepository>((ref) => {
  return new RestaurantRepository(ref.watch(dioProvider));
});
