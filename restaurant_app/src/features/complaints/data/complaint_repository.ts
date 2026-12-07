import type { AxiosInstance } from 'axios';
import { Provider } from '../../../core/state/riverpod';
import { dioProvider } from '../../../core/network/dio_client';
import { ComplaintModel } from '../domain/complaint_model';

export class ComplaintRepository {
  constructor(private readonly _dio: AxiosInstance) {}

  async list(): Promise<ComplaintModel[]> {
    const response = await this._dio.get('/food/restaurant/complaints');
    const data = { ...(response.data as Record<string, any>) };
    const list: any[] = Array.isArray(data['complaints']) ? data['complaints'] : [];
    return list.map((e) => ComplaintModel.fromJson({ ...(e as Record<string, any>) }));
  }
}

export const complaintRepositoryProvider = Provider<ComplaintRepository>((ref) => {
  return new ComplaintRepository(ref.watch(dioProvider));
});
