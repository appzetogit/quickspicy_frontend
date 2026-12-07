import { FutureProvider, Provider } from '../../../core/state/riverpod';
import { dioProvider, type Dio } from '../../../core/network/dio_client';
import { ZoneModel } from '../domain/zone_model';

/**
 * Zones are admin-managed; restaurants can only view active zone boundaries
 * to make sure their pin lands inside one — see `/food/zones/public`.
 */
export class ZoneRepository {
  constructor(private readonly _dio: Dio) {}

  async listActiveZones(): Promise<ZoneModel[]> {
    const response = await this._dio.get('/food/zones/public');
    const data = { ...(response.data as Record<string, any>) };
    const list: any[] = Array.isArray(data['zones']) ? data['zones'] : [];
    return list.map((e) => ZoneModel.fromJson({ ...(e as Record<string, any>) }));
  }
}

export const zoneRepositoryProvider = Provider<ZoneRepository>((ref) => {
  return new ZoneRepository(ref.watch(dioProvider));
});

export const activeZonesProvider = FutureProvider<ZoneModel[]>((ref) => {
  return ref.read(zoneRepositoryProvider).listActiveZones();
});
