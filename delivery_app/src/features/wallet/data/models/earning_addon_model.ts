import { rupees } from '../../../../core/utils/money';
/** Port of features/wallet/data/models/earning_addon_model.dart. */

/** Where a rider stands on one incentive offer. */
export enum AddonStatus {
  inProgress = 'inProgress',
  pendingApproval = 'pendingApproval',
  credited = 'credited',
  rejected = 'rejected',
}

/** Dart `DateTime.tryParse(s)?.toLocal()` — null for an empty / invalid value. */
function _tryParseDate(s: string): Date | null {
  if (s.trim().length === 0) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Dart `double.tryParse` / `int.tryParse`: the whole string must be a number. */
function _tryParseNum(s: string): number | null {
  const t = s.trim();
  if (t.length === 0) return null;
  const n = Number(t);
  return Number.isNaN(n) ? null : n;
}

/**
 * One live incentive ("earning add-on") and the rider's progress on it, from
 * `GET /food/delivery/earning-addons/active` → `data.offers[]`.
 *
 * Progress is the server's own count inside the offer window (orders by
 * delivery time, or online minutes including the running session) — never
 * the rider's totals for today, which the window may not match.
 */
export class EarningAddon {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly isOnlineHours: boolean;
  readonly targetAmount: number;
  readonly targetOrders: number;
  readonly currentOrders: number;
  readonly targetOnlineMinutes: number;
  readonly currentOnlineMinutes: number;
  readonly currentEarnings: number;
  readonly validTill: Date | null;
  readonly status: AddonStatus;
  readonly creditedAt: Date | null;
  readonly rejectedReason: string;

  constructor(p: {
    id: string;
    title: string;
    description: string;
    isOnlineHours: boolean;
    targetAmount: number;
    targetOrders: number;
    currentOrders: number;
    targetOnlineMinutes: number;
    currentOnlineMinutes: number;
    currentEarnings: number;
    validTill: Date | null;
    status: AddonStatus;
    creditedAt: Date | null;
    rejectedReason: string;
  }) {
    this.id = p.id;
    this.title = p.title;
    this.description = p.description;
    this.isOnlineHours = p.isOnlineHours;
    this.targetAmount = p.targetAmount;
    this.targetOrders = p.targetOrders;
    this.currentOrders = p.currentOrders;
    this.targetOnlineMinutes = p.targetOnlineMinutes;
    this.currentOnlineMinutes = p.currentOnlineMinutes;
    this.currentEarnings = p.currentEarnings;
    this.validTill = p.validTill;
    this.status = p.status;
    this.creditedAt = p.creditedAt;
    this.rejectedReason = p.rejectedReason;
  }

  private static _d(v: any): number {
    return typeof v === 'number' ? v : (_tryParseNum(`${v}`) ?? 0);
  }

  private static _i(v: any): number {
    if (typeof v === 'number') return Math.trunc(v);
    const n = _tryParseNum(`${v}`);
    return n != null && Number.isInteger(n) ? n : 0;
  }

  private static _status(s: any): AddonStatus {
    switch (s) {
      case 'pending_approval':
        return AddonStatus.pendingApproval;
      case 'credited':
        return AddonStatus.credited;
      case 'rejected':
        return AddonStatus.rejected;
      default:
        return AddonStatus.inProgress;
    }
  }

  static fromJson(j: Record<string, any>): EarningAddon {
    return new EarningAddon({
      id: `${j['id'] ?? ''}`,
      title: `${j['title'] ?? ''}`,
      description: `${j['description'] ?? ''}`,
      isOnlineHours: j['criteria'] === 'online_hours',
      targetAmount: EarningAddon._d(j['targetAmount']),
      targetOrders: EarningAddon._i(j['targetOrders']),
      currentOrders: EarningAddon._i(j['currentOrders']),
      targetOnlineMinutes: EarningAddon._i(j['targetOnlineMinutes']),
      currentOnlineMinutes: EarningAddon._i(j['currentOnlineMinutes']),
      currentEarnings: EarningAddon._d(j['currentEarnings']),
      validTill: _tryParseDate(`${j['validTill'] ?? ''}`),
      status: EarningAddon._status(j['status']),
      creditedAt: _tryParseDate(`${j['creditedAt'] ?? ''}`),
      rejectedReason: `${j['rejectedReason'] ?? ''}`,
    });
  }

  get current(): number {
    return this.isOnlineHours ? this.currentOnlineMinutes : this.currentOrders;
  }

  get target(): number {
    return this.isOnlineHours ? this.targetOnlineMinutes : this.targetOrders;
  }

  /** 0.0 to 1.0 for the progress dial / bar. */
  get progress(): number {
    return this.target <= 0 ? 0 : Math.min(1, Math.max(0, this.current / this.target));
  }

  get remaining(): number {
    return Math.min(this.target, Math.max(0, this.target - this.current));
  }

  get targetReached(): boolean {
    return this.target > 0 && this.current >= this.target;
  }

  /** "7 / 20 orders" or "3h 20m / 10h online" */
  get progressLabel(): string {
    return this.isOnlineHours
      ? `${EarningAddon._hm(this.currentOnlineMinutes)} / ${EarningAddon._hm(this.targetOnlineMinutes)} online`
      : `${this.currentOrders} / ${this.targetOrders} orders`;
  }

  /** "Complete 13 more orders to earn ₹300" */
  get ctaLabel(): string {
    return this.isOnlineHours
      ? `Stay online ${EarningAddon._hm(this.remaining)} more to earn ${rupees(this.targetAmount)}`
      : `Complete ${this.remaining} more order${this.remaining === 1 ? '' : 's'} to earn ${rupees(this.targetAmount)}`;
  }

  private static _hm(minutes: number): string {
    const h = Math.trunc(minutes / 60);
    const m = minutes % 60;
    if (h === 0) return `${m}m`;
    return m === 0 ? `${h}h` : `${h}h ${m}m`;
  }
}
