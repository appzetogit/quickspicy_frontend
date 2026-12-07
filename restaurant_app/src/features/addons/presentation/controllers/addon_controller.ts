import { AsyncNotifier, AsyncNotifierProvider, AsyncValue } from '../../../../core/state/riverpod';
import { addonRepositoryProvider } from '../../data/addon_repository';
import { AddonModel } from '../../domain/addon_model';

export class AddonController extends AsyncNotifier<AddonModel[]> {
  build(): Promise<AddonModel[]> {
    return this.ref.read(addonRepositoryProvider).list();
  }

  async refresh(): Promise<void> {
    this.state = AsyncValue.loading();
    this.state = await AsyncValue.guard(() => this.ref.read(addonRepositoryProvider).list());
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
  }): Promise<void> {
    await this.ref.read(addonRepositoryProvider).create({
      name,
      foodType,
      description,
      price,
      image,
      foodIds,
      group,
    });
    await this.refresh();
  }

  async updateAddon(
    id: string,
    opts: {
      name?: string | null;
      foodType?: string | null;
      description?: string | null;
      price?: number | null;
      image?: string | null;
      isAvailable?: boolean | null;
      foodIds?: string[] | null;
      group?: Record<string, any> | null;
    } = {},
  ): Promise<void> {
    await this.ref.read(addonRepositoryProvider).update(id, opts);
    await this.refresh();
  }

  async toggleAvailability(id: string, isAvailable: boolean): Promise<void> {
    const current = this.state.value;
    if (current != null) {
      this.state = AsyncValue.data(
        current.map((addon) =>
          addon.id === id
            ? new AddonModel({
                id: addon.id,
                name: addon.name,
                description: addon.description,
                foodType: addon.foodType,
                price: addon.price,
                image: addon.image,
                isAvailable,
                approvalStatus: addon.approvalStatus,
                rejectionReason: addon.rejectionReason,
              })
            : addon,
        ),
      );
    }
    try {
      await this.ref.read(addonRepositoryProvider).update(id, { isAvailable });
    } catch (e) {
      await this.refresh();
      throw e;
    }
  }

  async delete(id: string): Promise<void> {
    await this.ref.read(addonRepositoryProvider).delete(id);
    await this.refresh();
  }
}

export const addonControllerProvider = AsyncNotifierProvider<AddonController, AddonModel[]>(
  () => new AddonController(),
);
