import { isMap, str, type Json } from './json_utils';

/**
 * Result of `GET /food/zones/detect`.
 *
 * Out-of-coverage is still HTTP 200 with `status: "OUT_OF_SERVICE"` — always
 * branch on [isInService], never on the status code.
 */
export class ZoneModel {
  readonly status: string;
  readonly zoneId: string | null;
  readonly name: string | null;

  constructor(p: { status: string; zoneId?: string | null; name?: string | null }) {
    this.status = p.status;
    this.zoneId = p.zoneId ?? null;
    this.name = p.name ?? null;
  }

  get isInService(): boolean {
    return this.status === 'IN_SERVICE' && (this.zoneId != null && this.zoneId.length > 0);
  }

  static readonly unknown: ZoneModel = new ZoneModel({ status: 'UNKNOWN' });

  static fromApi(json: Json): ZoneModel {
    const zone = json['zone'];
    const zoneName = isMap(zone) ? (zone['zoneName'] ?? zone['name']) : null;
    return new ZoneModel({
      status: str(json['status'] ?? 'UNKNOWN'),
      zoneId: json['zoneId'] != null ? str(json['zoneId']) : null,
      name: zoneName != null ? str(zoneName) : null,
    });
  }
}
