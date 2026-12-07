import { FutureProvider } from '../../../core/state/riverpod';
import type { ChatConversation } from '../../../data/models/chat_model';
import { chatRemoteDataSourceProvider } from '../../../di/chat_providers';

/**
 * Previous support threads for one order.
 *
 * Family-keyed by order id so each Order Details screen holds its own list and
 * two orders open in a back stack cannot overwrite each other's state.
 *
 * Returns an empty list rather than an error when the fetch fails: this is a
 * supplementary section, and a support outage should not put an error box on an
 * otherwise healthy order screen. The section simply stays hidden.
 */
export const orderConversationsProvider = FutureProvider.autoDispose.family<ChatConversation[], string>(
  async (ref, orderId) => {
    if (orderId.length === 0) return [];
    try {
      return await ref.read(chatRemoteDataSourceProvider).getConversations({ orderId });
    } catch {
      return [];
    }
  },
);
