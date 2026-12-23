import type { AxiosInstance } from 'axios';
import type { ImagePickerAsset } from 'expo-image-picker';

import { dioProvider } from '../../../core/network/dio_client';
import { Provider } from '../../../core/state/riverpod';
import { FoodItemModel } from '../domain/food_item_model';
import { MenuSectionModel } from '../domain/menu_section_model';

/** Fields of a create/update food request. */
export interface FoodFields {
  name?: string;
  foodType?: string;
  description?: string;
  price?: number;
  otherPrice?: number;
  image?: string;
  images?: string[] | null;
  videoUrl?: string | null;
  categoryId?: string | null;
  isAvailable?: boolean;
  isRecommended?: boolean;
  isMustTry?: boolean;
  preparationTime?: string;
  variants?: Array<Record<string, any>> | null;
}

export class MenuRepository {
  constructor(private readonly _dio: AxiosInstance) {}

  /** The largest dish video the server accepts. */
  static readonly maxVideoBytes = 12 * 1024 * 1024;

  async getMenu(): Promise<MenuSectionModel[]> {
    const response = await this._dio.get('/food/restaurant/menu');
    const data = { ...(response.data as Record<string, any>) };
    const menu = { ...(data['menu'] as Record<string, any>) };
    const sections: any[] = Array.isArray(menu['sections']) ? menu['sections'] : [];
    return sections.map((e) => MenuSectionModel.fromJson({ ...e }));
  }

  /**
   * Uploads one dish video and returns its url.
   *
   * The file type is sent explicitly: the server only takes MP4 and WebM,
   * judged by the part's content type, and a part without one is refused.
   */
  async uploadVideo(file: ImagePickerAsset): Promise<string> {
    const fileName = file.fileName ?? file.uri.split('/').pop() ?? 'video.mp4';
    const name = fileName.toLowerCase();
    const subtype = name.endsWith('.webm') ? 'webm' : 'mp4';
    const formData = new FormData();
    formData.append('folder', 'menu/videos');
    formData.append('file', { uri: file.uri, name: fileName, type: `video/${subtype}` } as any);
    const response = await this._dio.post('/uploads/video', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      // sendTimeout / receiveTimeout of 3 minutes.
      timeout: 3 * 60 * 1000,
    });
    const body = { ...(response.data as Record<string, any>) };
    // Unwrapped by the client interceptor, or still inside the envelope.
    const d = body['data'];
    const inner = d != null && typeof d === 'object' && !Array.isArray(d) ? { ...d } : body;
    return String(inner['url'] ?? body['url'] ?? '');
  }

  async createFood({
    name,
    foodType,
    description = '',
    price,
    otherPrice = 0,
    image = '',
    images,
    videoUrl,
    categoryId,
    isAvailable = true,
    isRecommended = false,
    preparationTime = '',
    variants,
  }: FoodFields & { name: string; foodType: string; price: number }): Promise<FoodItemModel> {
    const response = await this._dio.post('/food/restaurant/foods', {
      name,
      foodType,
      description,
      price,
      ...(otherPrice > 0 ? { otherPrice } : {}),
      image,
      ...(images != null ? { images } : {}),
      ...(videoUrl != null ? { videoUrl } : {}),
      ...(categoryId != null && categoryId.length > 0 ? { categoryId } : {}),
      isAvailable,
      isRecommended,
      preparationTime,
      ...(variants != null && variants.length > 0 ? { variants } : {}),
    });
    const data = { ...(response.data as Record<string, any>) };
    return FoodItemModel.fromJson({ ...data['food'] });
  }

  async updateFood(id: string, fields: FoodFields = {}): Promise<FoodItemModel> {
    // Only the fields given are sent. videoUrl '' removes the video; leaving
    // the key out keeps it. variants are sent as the whole set: rows with an
    // id are kept/updated, missing ones removed, and the server reprices the
    // dish from them.
    const body: Record<string, any> = {};
    for (const [k, v] of Object.entries(fields)) {
      if (v != null) body[k] = v;
    }
    const response = await this._dio.patch(`/food/restaurant/foods/${id}`, body);
    const data = { ...(response.data as Record<string, any>) };
    return FoodItemModel.fromJson({ ...data['food'] });
  }
}

export const menuRepositoryProvider = Provider<MenuRepository>((ref) => {
  return new MenuRepository(ref.watch(dioProvider));
});
