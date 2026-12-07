import { AsyncNotifier, AsyncNotifierProvider, AsyncValue } from '../../../../core/state/riverpod';
import { offerRepositoryProvider } from '../../data/offer_repository';
import type { OfferDraft, OfferModel } from '../../domain/offer_model';

export class OfferController extends AsyncNotifier<OfferModel[]> {
  build(): Promise<OfferModel[]> {
    return this.ref.read(offerRepositoryProvider).list();
  }

  async refresh(): Promise<void> {
    this.state = AsyncValue.loading();
    this.state = await AsyncValue.guard(() => this.ref.read(offerRepositoryProvider).list());
  }

  async create(draft: OfferDraft): Promise<void> {
    await this.ref.read(offerRepositoryProvider).create(draft);
    await this.refresh();
  }

  async save(id: string, draft: OfferDraft): Promise<void> {
    await this.ref.read(offerRepositoryProvider).update(id, draft);
    await this.refresh();
  }

  /** `active` resumes, `paused` pauses, `inactive` ends the offer for good. */
  async setStatus(id: string, status: string): Promise<void> {
    await this.ref.read(offerRepositoryProvider).updateStatus(id, status);
    await this.refresh();
  }

  async delete(id: string): Promise<void> {
    await this.ref.read(offerRepositoryProvider).delete(id);
    await this.refresh();
  }
}

export const offerControllerProvider = AsyncNotifierProvider<OfferController, OfferModel[]>(
  () => new OfferController(),
);
