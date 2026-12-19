import { AsyncData, AsyncNotifier, AsyncNotifierProvider, AsyncValue } from '../../../../core/state/riverpod';
import { menuRepositoryProvider, type FoodFields } from '../../data/menu_repository';
import { FoodItemModel } from '../../domain/food_item_model';
import { MenuSectionModel } from '../../domain/menu_section_model';

export class MenuController extends AsyncNotifier<MenuSectionModel[]> {
  build(): Promise<MenuSectionModel[]> {
    return this.ref.read(menuRepositoryProvider).getMenu();
  }

  async refresh(): Promise<void> {
    this.state = AsyncValue.loading();
    this.state = await AsyncValue.guard(() => this.ref.read(menuRepositoryProvider).getMenu());
  }

  async createFood(fields: FoodFields & { name: string; foodType: string; price: number }): Promise<void> {
    await this.ref.read(menuRepositoryProvider).createFood(fields);
    await this.refresh();
  }

  async updateFood(id: string, fields: FoodFields = {}): Promise<void> {
    await this.ref.read(menuRepositoryProvider).updateFood(id, fields);
    await this.refresh();
  }

  /**
   * Optimistic toggle so the switch flips instantly instead of waiting on
   * a full menu refetch; reverts (via [refresh]) if the request fails.
   */
  async toggleAvailability(id: string, isAvailable: boolean): Promise<void> {
    const current = this.state.value;
    if (current != null) {
      this.state = new AsyncData(
        current.map(
          (section) =>
            new MenuSectionModel({
              id: section.id,
              categoryId: section.categoryId,
              name: section.name,
              image: section.image,
              items: section.items.map((item) =>
                item.id === id
                  ? new FoodItemModel({
                      id: item.id,
                      categoryId: item.categoryId,
                      categoryName: item.categoryName,
                      name: item.name,
                      description: item.description,
                      price: item.price,
                      otherPrice: item.otherPrice,
                      image: item.image,
                      images: item.images,
                      videoUrl: item.videoUrl,
                      foodType: item.foodType,
                      isAvailable,
                      isRecommended: item.isRecommended,
                      approvalStatus: item.approvalStatus,
                      rejectionReason: item.rejectionReason,
                      preparationTime: item.preparationTime,
                      // Dropping these showed a sized dish with no sizes, and
                      // saving it then deleted them.
                      variants: item.variants,
                      rating: item.rating,
                      totalRatings: item.totalRatings,
                    })
                  : item,
              ),
            }),
        ),
      );
    }
    try {
      await this.ref.read(menuRepositoryProvider).updateFood(id, { isAvailable });
    } catch (e) {
      await this.refresh();
      throw e;
    }
  }
}

export const menuControllerProvider = AsyncNotifierProvider<MenuController, MenuSectionModel[]>(
  () => new MenuController(),
);
