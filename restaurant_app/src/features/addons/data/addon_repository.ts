import { Provider } from '../../../core/state/riverpod';
import type { AxiosInstance as Dio } from 'axios';
import { dioProvider } from '../../../core/network/dio_client';
import { AddonModel } from '../domain/addon_model';

export class AddonRepository {
  constructor(private readonly _dio: Dio) {}

  async list(): Promise<AddonModel[]> {
    const response = await this._dio.get('/food/restaurant/addons', {
      params: { limit: 100 },
    });
    const data = response.data as Record<string, any>;
    const list: any[] = (data['addons'] as any[] | undefined) ?? [];
    return list.map((e) => AddonModel.fromJson(e as Record<string, any>));
  }

  async create({
    name,
    foodType,
    description = '',
    price,
    image = '',
    foodIds = [],
    group,
  }: {
    name: string;
    foodType: string;
    description?: string;
    price: number;
    image?: string;
    foodIds?: string[];
    group?: Record<string, any> | null;
  }): Promise<AddonModel> {
    const response = await this._dio.post('/food/restaurant/addons', {
      name,
      foodType,
      description,
      price,
      image,
      foodIds,
      ...(group != null ? { group } : {}),
    });
    const data = response.data as Record<string, any>;
    return AddonModel.fromJson(data['addon'] as Record<string, any>);
  }

  /**
   * Edits go through `draft` — the live/published version stays until admin
   * re-approves. `isAvailable` is the one field that applies immediately.
   */
  async update(
    id: string,
    {
      name,
      foodType,
      description,
      price,
      image,
      isAvailable,
      foodIds,
      group,
    }: {
      name?: string | null;
      foodType?: string | null;
      description?: string | null;
      price?: number | null;
      image?: string | null;
      isAvailable?: boolean | null;
      foodIds?: string[] | null;
      group?: Record<string, any> | null;
    } = {},
  ): Promise<AddonModel> {
    const draft: Record<string, any> = {
      ...(name != null ? { name } : {}),
      ...(foodType != null ? { foodType } : {}),
      ...(description != null ? { description } : {}),
      ...(price != null ? { price } : {}),
      ...(image != null ? { image } : {}),
    };
    const response = await this._dio.patch(`/food/restaurant/addons/${id}`, {
      ...(Object.keys(draft).length > 0 ? { draft } : {}),
      ...(isAvailable != null ? { isAvailable } : {}),
      // Which dishes and which choice group apply right away; they are not
      // part of the draft the admin re-approves.
      ...(foodIds != null ? { foodIds } : {}),
      ...(group != null ? { group } : {}),
    });
    const data = response.data as Record<string, any>;
    return AddonModel.fromJson(data['addon'] as Record<string, any>);
  }

  async delete(id: string): Promise<void> {
    await this._dio.delete(`/food/restaurant/addons/${id}`);
  }
}

export const addonRepositoryProvider = Provider<AddonRepository>((ref) => {
  return new AddonRepository(ref.watch(dioProvider));
});
