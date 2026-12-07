import { ApiConfig } from '../../core/config/api_config';
import { asBool, asList, isMap, str, tryParseDate, tryParseDouble, type Json } from './json_utils';

/**
 * Parses a number that the API may send as a string.
 *
 * Prisma serializes `Decimal` columns as strings, so a bare `as num?` cast
 * throws (or silently nulls) on values like "4.5" and takes the whole parse
 * down with it.
 */
function _numOrNull(v: unknown): number | null {
  if (typeof v === 'number') return v;
  if (typeof v === 'string') return tryParseDouble(v.trim());
  return null;
}

function _intOrNull(v: unknown): number | null {
  const n = _numOrNull(v);
  return n == null ? null : Math.trunc(n);
}

function _strOrNull(v: unknown): string | null {
  return v == null ? null : str(v);
}

/** A single wallet ledger row from `GET /food/user/wallet`. */
export class WalletTransaction {
  readonly id: string;

  /**
   * `addition` credits the wallet, anything else debits it. The backend also
   * emits refund rows through this same `type` field.
   */
  readonly type: string;
  readonly amount: number;
  readonly status: string;
  readonly description: string;
  readonly date: Date | null;
  readonly source: string | null;

  /** Ledger `category` (order_refund, wallet_topup, adjustment, referral_reward, order_payment, …). */
  readonly category: string;

  /** `metadata.kind` — e.g. `cod_change_credit`, `tip_return`. */
  readonly kind: string;

  constructor(p: {
    id: string;
    type: string;
    amount: number;
    status: string;
    description: string;
    date?: Date | null;
    source?: string | null;
    category?: string;
    kind?: string;
  }) {
    this.id = p.id;
    this.type = p.type;
    this.amount = p.amount;
    this.status = p.status;
    this.description = p.description;
    this.date = p.date ?? null;
    this.source = p.source ?? null;
    this.category = (p.category ?? '').toLowerCase();
    this.kind = (p.kind ?? '').toLowerCase();
  }

  // `type` is `addition | deduction | refund` — a refund credits the wallet
  // just like an addition, so both count as credits.
  get isCredit(): boolean {
    return this.type.toLowerCase() === 'addition' || this.type.toLowerCase() === 'refund';
  }
  /**
   * Only the ledger's `order_refund` money (QA 165). Change credits, tip returns,
   * cashback and referral rewards are other credits, even when on an order.
   */
  get isRefund(): boolean {
    if (this.category.length > 0) return this.category === 'order_refund';
    return this.type.toLowerCase() === 'refund';
  }

  /** What kind of money this was, for the row's second line. */
  get kindLabel(): string {
    if (this.isRefund) return 'Refund';
    if (this.kind === 'cod_change_credit') return 'Change credit';
    if (this.kind === 'tip_return') return 'Tip returned';
    const d = this.description.toLowerCase();
    switch (this.category) {
      case 'wallet_topup':
        if (d.startsWith('cashback')) return 'Cashback';
        if (d.includes('bonus') || (this.source ?? '').includes('bonus')) return 'Top-up bonus';
        return 'Money added';
      case 'referral_reward':
        return 'Referral reward';
      case 'order_payment':
      case 'wallet_debit':
        return 'Order payment';
      case 'adjustment':
        return this.isCredit ? 'Credit' : 'Adjustment';
      default:
        return this.isCredit ? 'Credit' : 'Payment';
    }
  }

  static fromApi(json: Json): WalletTransaction {
    const raw = _strOrNull(json['date'] ?? json['createdAt']);
    const metadata = json['metadata'];
    return new WalletTransaction({
      id: str(json['id'] ?? json['_id'] ?? ''),
      type: str(json['type'] ?? ''),
      amount: _numOrNull(json['amount']) ?? 0.0,
      status: str(json['status'] ?? ''),
      description: str(json['description'] ?? ''),
      date: raw == null ? null : tryParseDate(raw),
      source: isMap(metadata) ? _strOrNull(metadata['source']) : null,
      category: str(json['category'] ?? ''),
      kind: isMap(metadata) ? str(metadata['kind'] ?? '') : '',
    });
  }
}

/**
 * `GET /food/user/wallet` → `{ wallet }`.
 *
 * A user with no wallet row gets zeros rather than a 404.
 */
export class WalletModel {
  readonly balance: number;
  readonly referralEarnings: number;
  readonly transactions: WalletTransaction[];

  constructor(p: { balance?: number; referralEarnings?: number; transactions?: WalletTransaction[] } = {}) {
    this.balance = p.balance ?? 0.0;
    this.referralEarnings = p.referralEarnings ?? 0.0;
    this.transactions = p.transactions ?? [];
  }

  get credits(): WalletTransaction[] {
    return this.transactions.filter((t) => t.isCredit);
  }
  get debits(): WalletTransaction[] {
    return this.transactions.filter((t) => !t.isCredit);
  }
  get refunds(): WalletTransaction[] {
    return this.transactions.filter((t) => t.isRefund);
  }

  static fromApi(json: Json): WalletModel {
    return new WalletModel({
      balance: _numOrNull(json['balance']) ?? 0.0,
      referralEarnings: _numOrNull(json['referralEarnings']) ?? 0.0,
      transactions: (asList(json['transactions']) ?? []).filter(isMap).map((e) => WalletTransaction.fromApi(e)),
    });
  }
}

/** One row of `GET /food/user/cashback`. */
export class CashbackEntry {
  readonly id: string;
  readonly amount: number;
  readonly description: string;
  readonly orderId: string;
  readonly orderDisplayId: string;
  readonly status: string;
  readonly date: Date | null;

  constructor(p: {
    id: string;
    amount: number;
    description: string;
    orderId?: string;
    orderDisplayId?: string;
    status?: string;
    date?: Date | null;
  }) {
    this.id = p.id;
    this.amount = p.amount;
    this.description = p.description;
    this.orderId = p.orderId ?? '';
    this.orderDisplayId = p.orderDisplayId ?? '';
    this.status = p.status ?? '';
    this.date = p.date ?? null;
  }

  static fromApi(json: Json): CashbackEntry {
    const raw = _strOrNull(json['date'] ?? json['createdAt']);
    return new CashbackEntry({
      id: str(json['id'] ?? json['_id'] ?? ''),
      amount: _numOrNull(json['amount']) ?? 0.0,
      description: str(json['description'] ?? ''),
      orderId: str(json['orderId'] ?? ''),
      orderDisplayId: str(json['orderDisplayId'] ?? ''),
      status: str(json['status'] ?? ''),
      date: raw == null ? null : tryParseDate(raw),
    });
  }
}

/** `GET /food/user/cashback` → `{ totalEarned, items, pagination }`. */
export class CashbackHistory {
  readonly totalEarned: number;
  readonly items: CashbackEntry[];
  readonly totalPages: number;

  constructor(p: { totalEarned?: number; items?: CashbackEntry[]; totalPages?: number } = {}) {
    this.totalEarned = p.totalEarned ?? 0;
    this.items = p.items ?? [];
    this.totalPages = p.totalPages ?? 1;
  }

  static fromApi(json: Json): CashbackHistory {
    const pagination: Json = isMap(json['pagination']) ? json['pagination'] : {};
    return new CashbackHistory({
      totalEarned: _numOrNull(json['totalEarned']) ?? 0.0,
      items: (asList(json['items']) ?? []).filter(isMap).map((e) => CashbackEntry.fromApi(e)),
      totalPages: _intOrNull(pagination['totalPages']) ?? 1,
    });
  }
}

/** One row of `GET /food/user/refunds`. */
export class RefundEntry {
  readonly orderId: string;
  readonly orderDisplayId: string;
  readonly restaurantName: string;
  readonly amount: number;

  /** `pending` | `processed` | `failed`. */
  readonly status: string;
  readonly method: string;
  readonly refundId: string;
  readonly reason: string;

  /** `true` — refunded to wallet; `false` — refunded to the original card/UPI. */
  readonly creditedToWallet: boolean;
  readonly processedAt: Date | null;
  readonly createdAt: Date | null;

  constructor(p: {
    orderId: string;
    orderDisplayId?: string;
    restaurantName?: string;
    amount: number;
    status?: string;
    method?: string;
    refundId?: string;
    reason?: string;
    creditedToWallet?: boolean;
    processedAt?: Date | null;
    createdAt?: Date | null;
  }) {
    this.orderId = p.orderId;
    this.orderDisplayId = p.orderDisplayId ?? '';
    this.restaurantName = p.restaurantName ?? '';
    this.amount = p.amount;
    this.status = p.status ?? '';
    this.method = p.method ?? '';
    this.refundId = p.refundId ?? '';
    this.reason = p.reason ?? '';
    this.creditedToWallet = p.creditedToWallet ?? false;
    this.processedAt = p.processedAt ?? null;
    this.createdAt = p.createdAt ?? null;
  }

  static fromApi(json: Json): RefundEntry {
    const processed = _strOrNull(json['processedAt']);
    const created = _strOrNull(json['createdAt']);
    return new RefundEntry({
      orderId: str(json['orderId'] ?? ''),
      orderDisplayId: str(json['orderDisplayId'] ?? ''),
      restaurantName: str(json['restaurantName'] ?? ''),
      amount: _numOrNull(json['amount']) ?? 0.0,
      status: str(json['status'] ?? ''),
      method: str(json['method'] ?? ''),
      refundId: str(json['refundId'] ?? ''),
      reason: str(json['reason'] ?? ''),
      creditedToWallet: asBool(json['creditedToWallet']) ?? false,
      processedAt: processed == null ? null : tryParseDate(processed),
      createdAt: created == null ? null : tryParseDate(created),
    });
  }
}

/** `GET /food/user/refunds` → `{ totalRefunded, refunds, pagination }`. */
export class RefundHistory {
  readonly totalRefunded: number;
  readonly refunds: RefundEntry[];
  readonly totalPages: number;

  constructor(p: { totalRefunded?: number; refunds?: RefundEntry[]; totalPages?: number } = {}) {
    this.totalRefunded = p.totalRefunded ?? 0;
    this.refunds = p.refunds ?? [];
    this.totalPages = p.totalPages ?? 1;
  }

  static fromApi(json: Json): RefundHistory {
    const pagination: Json = isMap(json['pagination']) ? json['pagination'] : {};
    return new RefundHistory({
      totalRefunded: _numOrNull(json['totalRefunded']) ?? 0.0,
      refunds: (asList(json['refunds']) ?? []).filter(isMap).map((e) => RefundEntry.fromApi(e)),
      totalPages: _intOrNull(pagination['totalPages']) ?? 1,
    });
  }
}

/** `GET /food/admin/cashback-settings/public` — no auth required. */
export class CashbackSettings {
  readonly isEnabled: boolean;
  readonly cashbackType: string;
  readonly cashbackValue: number;
  readonly minOrderValue: number;
  readonly maxCashback: number;

  constructor(
    p: {
      isEnabled?: boolean;
      cashbackType?: string;
      cashbackValue?: number;
      minOrderValue?: number;
      maxCashback?: number;
    } = {},
  ) {
    this.isEnabled = p.isEnabled ?? false;
    this.cashbackType = p.cashbackType ?? 'percentage';
    this.cashbackValue = p.cashbackValue ?? 0;
    this.minOrderValue = p.minOrderValue ?? 0;
    this.maxCashback = p.maxCashback ?? 0;
  }

  /**
   * "Get 10% cashback up to ₹50 on orders above ₹200" — built from live
   * settings only; never shown when disabled.
   */
  get bannerText(): string {
    const value =
      this.cashbackType === 'percentage' ? `${this.cashbackValue.toFixed(0)}%` : `₹${this.cashbackValue.toFixed(0)}`;
    return `Get ${value} cashback up to ₹${this.maxCashback.toFixed(0)} on orders above ₹${this.minOrderValue.toFixed(0)}`;
  }

  static fromApi(json: Json): CashbackSettings {
    const settings: Json = isMap(json['cashbackSettings']) ? json['cashbackSettings'] : json;
    return new CashbackSettings({
      isEnabled: asBool(settings['isEnabled']) ?? false,
      cashbackType: str(settings['cashbackType'] ?? 'percentage'),
      cashbackValue: _numOrNull(settings['cashbackValue']) ?? 0.0,
      minOrderValue: _numOrNull(settings['minOrderValue']) ?? 0.0,
      maxCashback: _numOrNull(settings['maxCashback']) ?? 0.0,
    });
  }
}

/** One invited friend from `GET /food/user/referrals/details`. */
export class ReferralInvite {
  readonly id: string;
  readonly name: string;

  /** Server-masked, e.g. `98****3210`. */
  readonly phone: string;
  readonly profileImage: string;

  /** `credited` | `pending` | `rejected` */
  readonly status: string;
  readonly reason: string | null;
  readonly earnedAmount: number;
  readonly invitedAt: Date | null;

  constructor(p: {
    id: string;
    name: string;
    phone: string;
    profileImage: string;
    status: string;
    reason?: string | null;
    earnedAmount?: number;
    invitedAt?: Date | null;
  }) {
    this.id = p.id;
    this.name = p.name;
    this.phone = p.phone;
    this.profileImage = p.profileImage;
    this.status = p.status;
    this.reason = p.reason ?? null;
    this.earnedAmount = p.earnedAmount ?? 0;
    this.invitedAt = p.invitedAt ?? null;
  }

  static fromApi(json: Json): ReferralInvite {
    const raw = _strOrNull(json['invitedAt']);
    const image = _strOrNull(json['profileImage']);
    return new ReferralInvite({
      id: str(json['id'] ?? json['refereeId'] ?? ''),
      name: str(json['name'] ?? 'Friend'),
      phone: str(json['phone'] ?? ''),
      profileImage: ApiConfig.resolveMedia(image),
      status: str(json['status'] ?? ''),
      reason: _strOrNull(json['reason']),
      earnedAmount: _numOrNull(json['earnedAmount']) ?? 0.0,
      invitedAt: raw == null ? null : tryParseDate(raw),
    });
  }
}

/** `GET /food/user/referrals/details`. */
export class ReferralDetails {
  readonly referralCount: number;
  readonly totalEarnings: number;
  readonly rewardAmount: number;
  readonly totalInvited: number;
  readonly creditedCount: number;
  readonly pendingCount: number;
  readonly rejectedCount: number;
  readonly invitedFriends: ReferralInvite[];

  /** The user's unique referral code (e.g. "TANU25"). */
  readonly referralCode: string;

  /** A shareable deep-link URL, if the backend provides one. */
  readonly referralLink: string;

  /** A pre-composed share message from the backend, or empty string. */
  readonly shareText: string;

  /** Most friends that earn a reward (0 = no limit); `stats.referralLimit`. */
  readonly referralLimit: number;

  constructor(
    p: {
      referralCount?: number;
      totalEarnings?: number;
      rewardAmount?: number;
      totalInvited?: number;
      creditedCount?: number;
      pendingCount?: number;
      rejectedCount?: number;
      invitedFriends?: ReferralInvite[];
      referralCode?: string;
      referralLink?: string;
      shareText?: string;
      referralLimit?: number;
    } = {},
  ) {
    this.referralCount = p.referralCount ?? 0;
    this.totalEarnings = p.totalEarnings ?? 0;
    this.rewardAmount = p.rewardAmount ?? 0;
    this.totalInvited = p.totalInvited ?? 0;
    this.creditedCount = p.creditedCount ?? 0;
    this.pendingCount = p.pendingCount ?? 0;
    this.rejectedCount = p.rejectedCount ?? 0;
    this.invitedFriends = p.invitedFriends ?? [];
    this.referralCode = p.referralCode ?? '';
    this.referralLink = p.referralLink ?? '';
    this.shareText = p.shareText ?? '';
    this.referralLimit = p.referralLimit ?? 0;
  }

  static fromApi(json: Json): ReferralDetails {
    const dataMap: Json = isMap(json['data']) ? json['data'] : json;
    const stats: Json = isMap(dataMap['stats']) ? dataMap['stats'] : isMap(json['stats']) ? json['stats'] : {};

    const invitesRaw =
      dataMap['invitedFriends'] ??
      dataMap['referralHistory'] ??
      dataMap['history'] ??
      json['invitedFriends'] ??
      json['referralHistory'];

    return new ReferralDetails({
      referralCount: _intOrNull(stats['referralCount'] ?? dataMap['referralCount'] ?? stats['totalReferrals']) ?? 0,
      totalEarnings:
        _numOrNull(
          stats['totalReferralEarnings'] ??
            stats['totalEarnings'] ??
            dataMap['totalEarnings'] ??
            dataMap['totalReferralEarnings'],
        ) ?? 0.0,
      rewardAmount: _numOrNull(stats['rewardAmount'] ?? dataMap['rewardAmount'] ?? stats['referralReward']) ?? 0.0,
      referralLimit: _numOrNull(stats['referralLimit'] ?? dataMap['referralLimit']) ?? 0,
      totalInvited: _intOrNull(stats['totalInvited'] ?? dataMap['totalInvited'] ?? stats['referralCount']) ?? 0,
      creditedCount: _intOrNull(stats['creditedCount'] ?? dataMap['creditedCount']) ?? 0,
      pendingCount: _intOrNull(stats['pendingCount'] ?? dataMap['pendingCount']) ?? 0,
      rejectedCount: _intOrNull(stats['rejectedCount'] ?? dataMap['rejectedCount']) ?? 0,
      invitedFriends: (asList(invitesRaw) ?? []).filter(isMap).map((e) => ReferralInvite.fromApi(e)),
      referralCode: str(dataMap['referralCode'] ?? json['referralCode'] ?? stats['referralCode'] ?? dataMap['code'] ?? ''),
      referralLink: str(dataMap['referralLink'] ?? json['referralLink'] ?? dataMap['link'] ?? json['link'] ?? ''),
      shareText: str(dataMap['shareText'] ?? json['shareText'] ?? dataMap['message'] ?? json['message'] ?? ''),
    });
  }
}

/** One row of `GET /food/notifications/inbox`. */
export class AppNotification {
  readonly id: string;
  readonly title: string;
  readonly message: string;

  /** Deep link, e.g. `/food/user/orders/<id>`. */
  readonly link: string | null;
  readonly category: string;
  readonly isRead: boolean;
  readonly createdAt: Date | null;

  /** Picture the admin attached to a broadcast. */
  readonly imageUrl: string | null;

  /** The push payload (`type`, `orderId`, …) — what a tap routes by. */
  readonly data: Json;

  constructor(p: {
    id: string;
    title: string;
    message: string;
    link?: string | null;
    category?: string;
    isRead?: boolean;
    createdAt?: Date | null;
    imageUrl?: string | null;
    data?: Json;
  }) {
    this.id = p.id;
    this.title = p.title;
    this.message = p.message;
    this.data = p.data ?? {};
    this.link = p.link ?? null;
    this.category = p.category ?? '';
    this.isRead = p.isRead ?? false;
    this.createdAt = p.createdAt ?? null;
    this.imageUrl = p.imageUrl ?? null;
  }

  static fromApi(json: Json): AppNotification {
    const raw = _strOrNull(json['createdAt']);
    const meta: Json = isMap(json['metadata']) ? json['metadata'] : {};
    const image = str(json['imageUrl'] ?? meta['imageUrl'] ?? '').trim();
    return new AppNotification({
      id: str(json['_id'] ?? json['id'] ?? ''),
      title: str(json['title'] ?? ''),
      message: str(json['message'] ?? ''),
      link: _strOrNull(json['link']),
      category: str(json['category'] ?? ''),
      isRead: asBool(json['isRead']) ?? false,
      createdAt: raw == null ? null : tryParseDate(raw),
      imageUrl: image.length === 0 ? null : image,
      data: meta,
    });
  }
}
