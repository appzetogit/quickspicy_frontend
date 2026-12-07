import { FutureProvider } from '../../../core/state/riverpod';
import { restaurantRepositoryProvider } from '../../../di/restaurant_providers';
import type { FoodModel } from '../../../data/models/food_model';

export const restaurantMenuProvider = FutureProvider.family<FoodModel[], string>(async (ref, restaurantId) => {
  const repository = ref.watch(restaurantRepositoryProvider);
  const response = await repository.getRestaurantMenu(restaurantId);
  if (response.isSuccess) {
    return response.data ?? [];
  } else {
    throw new Error(response.message ?? 'Failed to load menu');
  }
});
