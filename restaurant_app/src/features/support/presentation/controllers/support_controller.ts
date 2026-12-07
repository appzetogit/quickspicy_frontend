import { AsyncNotifier, AsyncNotifierProvider, AsyncValue } from '../../../../core/state/riverpod';
import { supportRepositoryProvider } from '../../data/support_repository';
import type { SupportTicketModel } from '../../domain/support_ticket_model';

export class SupportController extends AsyncNotifier<SupportTicketModel[]> {
  build(): Promise<SupportTicketModel[]> {
    return this.ref.read(supportRepositoryProvider).list();
  }

  async refresh(): Promise<void> {
    this.state = AsyncValue.loading();
    this.state = await AsyncValue.guard(() => this.ref.read(supportRepositoryProvider).list());
  }

  async createTicket({
    category,
    issueType,
    subject = '',
    description = '',
    orderRef = '',
    priority = 'medium',
  }: {
    category: string;
    issueType: string;
    subject?: string;
    description?: string;
    orderRef?: string;
    priority?: string;
  }): Promise<void> {
    await this.ref.read(supportRepositoryProvider).create({
      category,
      issueType,
      subject,
      description,
      orderRef,
      priority,
    });
    await this.refresh();
  }
}

export const supportControllerProvider = AsyncNotifierProvider<SupportController, SupportTicketModel[]>(
  () => new SupportController(),
);
