import { Provider } from '../../../core/state/riverpod';
import { dioProvider, type Dio } from '../../../core/network/dio_client';
import { SupportTicketModel } from '../domain/support_ticket_model';

export class SupportRepository {
  constructor(private readonly _dio: Dio) {}

  async list(): Promise<SupportTicketModel[]> {
    const response = await this._dio.get('/food/restaurant/support/tickets');
    const data = { ...(response.data as Record<string, any>) };
    const list: any[] = Array.isArray(data['tickets']) ? data['tickets'] : [];
    return list.map((e) => SupportTicketModel.fromJson({ ...(e as Record<string, any>) }));
  }

  /** One ticket, fresh from the server, with the support team's reply. */
  async get(id: string): Promise<SupportTicketModel> {
    const response = await this._dio.get(`/food/restaurant/support/tickets/${id}`);
    const data = { ...(response.data as Record<string, any>) };
    return SupportTicketModel.fromJson({ ...(data['ticket'] as Record<string, any>) });
  }

  async create({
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
  }): Promise<SupportTicketModel> {
    const response = await this._dio.post('/food/restaurant/support/tickets', {
      category,
      issueType,
      subject,
      description,
      orderRef,
      priority,
    });
    const data = { ...(response.data as Record<string, any>) };
    return SupportTicketModel.fromJson({ ...(data['ticket'] as Record<string, any>) });
  }
}

export const supportRepositoryProvider = Provider<SupportRepository>((ref) => {
  return new SupportRepository(ref.watch(dioProvider));
});
