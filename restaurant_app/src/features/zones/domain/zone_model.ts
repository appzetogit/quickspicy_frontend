export class ZoneModel {
  readonly id: string;
  readonly name: string;
  readonly points: Array<{ lat: number; lng: number }>;

  constructor(p: { id: string; name: string; points: Array<{ lat: number; lng: number }> }) {
    this.id = p.id;
    this.name = p.name;
    this.points = p.points;
  }

  static fromJson(json: Record<string, any>): ZoneModel {
    const rawCoordinates: any[] = Array.isArray(json['coordinates']) ? json['coordinates'] : [];
    // Backend (`toPublicZone`) sends `{ latitude, longitude }` objects; older
    // payloads used `[lat, lng]` pairs, so both are accepted.
    const points = rawCoordinates
      .map((c) => {
        if (Array.isArray(c)) return c.length >= 2 ? { lat: Number(c[0]), lng: Number(c[1]) } : null;
        if (c != null && typeof c === 'object') {
          return { lat: Number(c['latitude'] ?? c['lat']), lng: Number(c['longitude'] ?? c['lng']) };
        }
        return null;
      })
      .filter((p): p is { lat: number; lng: number } => p != null && Number.isFinite(p.lat) && Number.isFinite(p.lng));

    return new ZoneModel({
      id: (json['_id'] ?? json['id'] ?? '').toString(),
      name: (json['name'] ?? json['zoneName'] ?? 'Zone').toString(),
      points,
    });
  }
}
