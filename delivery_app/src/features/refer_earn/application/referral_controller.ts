import { AsyncNotifier, AsyncNotifierProvider, AsyncLoading, AsyncData, AsyncError } from '../../../core/state/riverpod';
import { ReferralStats } from '../data/models/referral_stats';
import { referralRepositoryProvider } from '../data/referral_repository';

export class ReferralController extends AsyncNotifier<ReferralStats | null> {
  async build(): Promise<ReferralStats | null> {
    return this._fetchStats();
  }

  private async _fetchStats(): Promise<ReferralStats | null> {
    const repo = this.ref.read(referralRepositoryProvider);
    const result = await repo.getReferralStats();

    return result.when({
      success: (stats) => stats,
      failure: (err) => {
        throw new Error(err.message);
      },
    });
  }

  async refreshStats(): Promise<void> {
    this.state = new AsyncLoading();
    try {
      const stats = await this._fetchStats();
      this.state = new AsyncData(stats);
    } catch (e) {
      this.state = new AsyncError(e, (e as Error)?.stack);
    }
  }
}

export const referralControllerProvider = AsyncNotifierProvider<ReferralController, ReferralStats | null>(
  () => new ReferralController(),
);
