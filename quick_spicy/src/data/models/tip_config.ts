import { asList, tryParseDouble, tryParseInt, type Json } from './json_utils';

/**
 * Admin-configured tip options from `GET /food/tips/config`.
 *
 * Only an explicit `tipsEnabled: false` hides tipping (QA #150: the section
 * vanished whenever the config call failed or the admin list was empty).
 * Otherwise the admin presets, or [DEFAULT_TIP_PRESETS] when there are none.
 * The server still validates every tip against the live settings.
 */
export const DEFAULT_TIP_PRESETS = [10, 20, 30, 50];

export class TipConfig {
  readonly enabled: boolean;
  readonly presets: number[];
  readonly maxAmount: number | null;

  constructor(p: { enabled?: boolean; presets?: number[]; maxAmount?: number | null } = {}) {
    this.enabled = p.enabled ?? false;
    this.presets = p.presets ?? [];
    this.maxAmount = p.maxAmount ?? null;
  }

  /** Used when the config could not be loaded: offer the defaults. */
  static fallback(): TipConfig {
    return new TipConfig({ enabled: true, presets: DEFAULT_TIP_PRESETS });
  }

  static fromJson(json: Json): TipConfig {
    const presets = (asList(json['presets']) ?? []).map((e) => tryParseInt(`${e}`) ?? 0).filter((n) => n > 0);
    return new TipConfig({
      enabled: json['tipsEnabled'] !== false,
      presets: presets.length > 0 ? presets : DEFAULT_TIP_PRESETS,
      maxAmount: json['maxAmount'] == null ? null : tryParseDouble(`${json['maxAmount']}`),
    });
  }
}
