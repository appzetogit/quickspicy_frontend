import { AsyncNotifier, AsyncNotifierProvider, AsyncValue } from '../../../../core/state/riverpod';
import { OrderListPage, orderRepositoryProvider } from '../../data/order_repository';

export class OrderHistoryController extends AsyncNotifier<OrderListPage> {
  private searchQuery = '';

  build(): Promise<OrderListPage> {
    return this.ref.read(orderRepositoryProvider).list({ search: this.searchQuery });
  }

  async refresh(): Promise<void> {
    this.state = AsyncValue.loading();
    this.state = await AsyncValue.guard(() => this.ref.read(orderRepositoryProvider).list({ search: this.searchQuery }));
  }

  async search(query: string): Promise<void> {
    this.searchQuery = query;
    await this.refresh();
  }
}

export const orderHistoryControllerProvider = AsyncNotifierProvider<OrderHistoryController, OrderListPage>(
  () => new OrderHistoryController(),
);
