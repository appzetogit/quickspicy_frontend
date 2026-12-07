import { AsyncNotifier, AsyncNotifierProvider, AsyncValue } from '../../../../core/state/riverpod';
import { complaintRepositoryProvider } from '../../data/complaint_repository';
import type { ComplaintModel } from '../../domain/complaint_model';

export class ComplaintController extends AsyncNotifier<ComplaintModel[]> {
  build(): Promise<ComplaintModel[]> {
    return this.ref.read(complaintRepositoryProvider).list();
  }

  async refresh(): Promise<void> {
    this.state = AsyncValue.loading();
    this.state = await AsyncValue.guard(() => this.ref.read(complaintRepositoryProvider).list());
  }
}

export const complaintControllerProvider = AsyncNotifierProvider<ComplaintController, ComplaintModel[]>(
  () => new ComplaintController(),
);
