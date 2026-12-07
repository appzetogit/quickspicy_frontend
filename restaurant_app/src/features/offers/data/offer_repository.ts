import type { AxiosResponse } from 'axios';
import { Provider } from '../../../core/state/riverpod';
import { dioProvider, type Dio } from '../../../core/network/dio_client';
import { OfferModel, type OfferDraft } from '../domain/offer_model';

export class OfferRepository {
  constructor(private readonly _dio: Dio) {}

  private static readonly _base = '/food/restaurant/my-offers';

  async list(): Promise<OfferModel[]> {
    const response = await this._dio.get(OfferRepository._base);
    const data = { ...(response.data as Record<string, any>) };
    const list: any[] = Array.isArray(data['offers']) ? data['offers'] : [];
    return list.map((e) => OfferModel.fromJson({ ...(e as Record<string, any>) }));
  }

  async get(id: string): Promise<OfferModel> {
    const response = await this._dio.get(`${OfferRepository._base}/${id}`);
    return this._doc(response);
  }

  async create(draft: OfferDraft): Promise<OfferModel> {
    const response = await this._dio.post(OfferRepository._base, draft.toJson());
    return this._doc(response);
  }

  async update(id: string, draft: OfferDraft): Promise<OfferModel> {
    const response = await this._dio.put(`${OfferRepository._base}/${id}`, draft.toJson());
    return this._doc(response);
  }

  /** `active` resumes, `paused` pauses, `inactive` ends the offer. */
  async updateStatus(id: string, status: string): Promise<void> {
    await this._dio.patch(`${OfferRepository._base}/${id}/status`, { status });
  }

  async delete(id: string): Promise<void> {
    await this._dio.delete(`${OfferRepository._base}/${id}`);
  }

  private _doc(response: AxiosResponse): OfferModel {
    const data = { ...(response.data as Record<string, any>) };
    return OfferModel.fromJson({ ...(data['doc'] as Record<string, any>) });
  }
}

export const offerRepositoryProvider = Provider<OfferRepository>((ref) => {
  return new OfferRepository(ref.watch(dioProvider));
});
