import type { AxiosInstance } from 'axios';
import { Provider } from '../../../core/state/riverpod';
import { dioProvider } from '../../../core/network/dio_client';

export class FeedbackRepository {
  constructor(private readonly dio: AxiosInstance) {}

  /// [rating] is 1-5 (mongoose `min:1,max:5`) — callers with a 0-10 NPS-style
  /// UI scale must map it first, e.g. `Math.min(5, Math.max(1, Math.ceil(npsRating / 2)))`.
  async submit({ rating, comment = '' }: { rating: number; comment?: string }): Promise<void> {
    await this.dio.post('/food/restaurant/feedback-experience', { rating, comment, module: 'restaurant' });
  }
}

export const feedbackRepositoryProvider = Provider<FeedbackRepository>((ref) => {
  return new FeedbackRepository(ref.watch(dioProvider));
});
