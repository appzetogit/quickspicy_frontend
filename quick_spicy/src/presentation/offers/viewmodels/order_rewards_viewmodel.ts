import { FutureProvider } from '../../../core/state/riverpod';
import type { OrderReward } from '../../../data/models/order_reward';
import { accountRemoteDataSourceProvider } from '../../../di/account_providers';
import { authViewModelProvider } from '../../auth/viewmodels/auth_viewmodel';

/**
 * Every order reward of the signed-in customer. The server keeps them, so they
 * are back after signing in on a new phone. autoDispose, like offersProvider:
 * one can expire or be used between two visits.
 */
export const orderRewardsProvider = FutureProvider.autoDispose<OrderReward[]>(async (ref) => {
  if (ref.watch(authViewModelProvider).value == null) return [];
  return (await ref.watch(accountRemoteDataSourceProvider).getOrderRewards()).rewards;
});
