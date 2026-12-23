import { AsyncData, AsyncNotifier, AsyncNotifierProvider, AsyncValue } from '../../../../core/state/riverpod';
import { menuRepositoryProvider, type FoodFields } from '../../data/menu_repository';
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
  toggleAvailability(id: string, isAvailable: boolean): Promise<void> {
    return this._flip(id, { isAvailable });
  }

  /**
   * Adds the dish to, or takes it off, the Must Try strip customers see on
   * this restaurant's card. The server refuses a sixth one; its message is
   * thrown for the screen to show, and the star flips back.
   */
  toggleMustTry(id: string, isMustTry: boolean): Promise<void> {
    return this._flip(id, { isMustTry });
  }

  private async _flip(id: string, changes: { isAvailable?: boolean; isMustTry?: boolean }): Promise<void> {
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
              items: section.items.map((item) => (item.id === id ? item.copyWith(changes) : item)),
            }),
        ),
      );
    }
    try {
      await this.ref.read(menuRepositoryProvider).updateFood(id, changes);
    } catch (e) {
      await this.refresh();
      throw e;
    }
  }
}

export const menuControllerProvider = AsyncNotifierProvider<MenuController, MenuSectionModel[]>(
  () => new MenuController(),
);
