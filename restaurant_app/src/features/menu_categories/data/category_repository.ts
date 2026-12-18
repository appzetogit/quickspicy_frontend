import { Provider } from '../../../core/state/riverpod';
import type { AxiosInstance as Dio } from 'axios';
import { dioProvider } from '../../../core/network/dio_client';
import { CategoryModel } from '../domain/category_model';

export class CategoryRepository {
  constructor(private readonly _dio: Dio) {}

  /**
   * `compact: true` is the dish form's picker list: every approved category the
   * restaurant may use (admin/global ones included), already diet-filtered.
   */
  async list({ compact = false }: { compact?: boolean } = {}): Promise<CategoryModel[]> {
    const response = await this._dio.get('/food/restaurant/categories', compact ? { params: { compact: true } } : undefined);
    const data = response.data as Record<string, any>;
    const list: any[] = (data['categories'] as any[] | undefined) ?? [];
    return list.map((e) => CategoryModel.fromJson(e as Record<string, any>));
  }

  async create({
    name,
    foodTypeScope,
    type = '',
    image = '',
    isActive = true,
  }: {
    name: string;
    foodTypeScope: string;
    type?: string;
    image?: string;
    isActive?: boolean;
  }): Promise<CategoryModel> {
    const response = await this._dio.post('/food/restaurant/categories', {
      name,
      foodTypeScope,
      type,
      image,
      isActive,
    });
    const data = response.data as Record<string, any>;
    return CategoryModel.fromJson(data['category'] as Record<string, any>);
  }

  async update(
    id: string,
    {
      name,
      foodTypeScope,
      type,
      image,
      isActive,
    }: {
      name?: string | null;
      foodTypeScope?: string | null;
      type?: string | null;
      image?: string | null;
      isActive?: boolean | null;
    } = {},
  ): Promise<CategoryModel> {
    const response = await this._dio.patch(`/food/restaurant/categories/${id}`, {
      ...(name != null ? { name } : {}),
      ...(foodTypeScope != null ? { foodTypeScope } : {}),
      ...(type != null ? { type } : {}),
      ...(image != null ? { image } : {}),
      ...(isActive != null ? { isActive } : {}),
    });
    const data = response.data as Record<string, any>;
    return CategoryModel.fromJson(data['category'] as Record<string, any>);
  }

  async delete(id: string): Promise<void> {
    await this._dio.delete(`/food/restaurant/categories/${id}`);
  }
}

export const categoryRepositoryProvider = Provider<CategoryRepository>((ref) => {
  return new CategoryRepository(ref.watch(dioProvider));
});
