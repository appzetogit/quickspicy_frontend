import { AsyncNotifier, AsyncNotifierProvider, AsyncValue } from '../../../../core/state/riverpod';
import { categoryRepositoryProvider } from '../../data/category_repository';
import { CategoryModel } from '../../domain/category_model';

export class CategoryController extends AsyncNotifier<CategoryModel[]> {
  build(): Promise<CategoryModel[]> {
    return this.ref.read(categoryRepositoryProvider).list();
  }

  async refresh(): Promise<void> {
    this.state = AsyncValue.loading();
    this.state = await AsyncValue.guard(() => this.ref.read(categoryRepositoryProvider).list());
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
  }): Promise<void> {
    await this.ref.read(categoryRepositoryProvider).create({ name, foodTypeScope, type, image, isActive });
    await this.refresh();
  }

  async updateCategory(
    id: string,
    opts: {
      name?: string | null;
      foodTypeScope?: string | null;
      type?: string | null;
      image?: string | null;
      isActive?: boolean | null;
    } = {},
  ): Promise<void> {
    await this.ref.read(categoryRepositoryProvider).update(id, opts);
    await this.refresh();
  }

  async delete(id: string): Promise<void> {
    await this.ref.read(categoryRepositoryProvider).delete(id);
    await this.refresh();
  }
}

export const categoryControllerProvider = AsyncNotifierProvider<CategoryController, CategoryModel[]>(
  () => new CategoryController(),
);
