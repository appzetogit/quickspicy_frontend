function asNum(v: any): number | null {
  if (typeof v === 'number') return v;
  const s = String(v ?? '').trim();
  if (s === '') return null;
  const n = Number(s);
  return Number.isNaN(n) ? null : n;
}

function tryParseDate(v: any): Date | null {
  const s = String(v ?? '');
  if (s === '') return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Dart `(v is num) ? v.toInt() : 0`. */
function numToInt(v: any): number {
  return typeof v === 'number' ? Math.trunc(v) : 0;
}

function asMap(v: any): Record<string, any> {
  return v != null && typeof v === 'object' && !Array.isArray(v) ? v : {};
}

function asList(v: any): any[] {
  return Array.isArray(v) ? v : [];
}

export class FinanceOrderRow {
  readonly orderId: string;
  readonly orderTotal: number;
  readonly totalAmount: number;
  readonly payout: number;
  readonly commission: number;
  readonly paymentMethod: string;
  readonly orderStatus: string;
  readonly status: string;
  readonly createdAt: Date;

  constructor(p: {
    orderId: string;
    orderTotal: number;
    totalAmount: number;
    payout: number;
    commission: number;
    paymentMethod: string;
    orderStatus: string;
    status: string;
    createdAt: Date;
  }) {
    this.orderId = p.orderId;
    this.orderTotal = p.orderTotal;
    this.totalAmount = p.totalAmount;
    this.payout = p.payout;
    this.commission = p.commission;
    this.paymentMethod = p.paymentMethod;
    this.orderStatus = p.orderStatus;
    this.status = p.status;
    this.createdAt = p.createdAt;
  }

  static fromJson(json: Record<string, any>): FinanceOrderRow {
    return new FinanceOrderRow({
      orderId: String(json['orderId'] ?? ''),
      orderTotal: asNum(json['orderTotal']) ?? 0,
      totalAmount: asNum(json['totalAmount']) ?? 0,
      payout: asNum(json['payout']) ?? 0,
      commission: asNum(json['commission']) ?? 0,
      paymentMethod: String(json['paymentMethod'] ?? ''),
      orderStatus: String(json['orderStatus'] ?? ''),
      status: String(json['status'] ?? ''),
      createdAt: tryParseDate(json['createdAt']) ?? new Date(),
    });
  }
}

export class FinanceModel {
  readonly restaurantName: string;
  readonly restaurantDisplayId: string;
  readonly subscriptionDueAmount: number;
  readonly subscriptionStatus: string;
  readonly lockedAmount: number;
  readonly lockedMonths: string;
  readonly openInvoices: number;
  readonly totalEarnings: number;
  readonly totalWithdrawn: number;
  readonly withdrawableBalance: number;
  readonly netAvailable: number;
  readonly totalOrders: number;
  readonly invoiceCount: number;
  readonly invoiceSubtotal: number;
  readonly invoiceTaxes: number;
  /** Lifetime platform commission (`invoiceSummary.commission`); null until the server sends it. */
  readonly invoiceCommission: number | null;
  readonly invoiceGross: number;
  readonly orders: FinanceOrderRow[];

  constructor(p: {
    restaurantName: string;
    restaurantDisplayId: string;
    subscriptionDueAmount: number;
    subscriptionStatus: string;
    lockedAmount: number;
    lockedMonths: string;
    openInvoices: number;
    totalEarnings: number;
    totalWithdrawn: number;
    withdrawableBalance: number;
    netAvailable: number;
    totalOrders: number;
    invoiceCount: number;
    invoiceSubtotal: number;
    invoiceTaxes: number;
    invoiceCommission: number | null;
    invoiceGross: number;
    orders: FinanceOrderRow[];
  }) {
    this.restaurantName = p.restaurantName;
    this.restaurantDisplayId = p.restaurantDisplayId;
    this.subscriptionDueAmount = p.subscriptionDueAmount;
    this.subscriptionStatus = p.subscriptionStatus;
    this.lockedAmount = p.lockedAmount;
    this.lockedMonths = p.lockedMonths;
    this.openInvoices = p.openInvoices;
    this.totalEarnings = p.totalEarnings;
    this.totalWithdrawn = p.totalWithdrawn;
    this.withdrawableBalance = p.withdrawableBalance;
    this.netAvailable = p.netAvailable;
    this.totalOrders = p.totalOrders;
    this.invoiceCount = p.invoiceCount;
    this.invoiceSubtotal = p.invoiceSubtotal;
    this.invoiceTaxes = p.invoiceTaxes;
    this.invoiceCommission = p.invoiceCommission;
    this.invoiceGross = p.invoiceGross;
    this.orders = p.orders;
  }

  static fromJson(json: Record<string, any>): FinanceModel {
    const restaurant = asMap(json['restaurant']);
    const subscription = asMap(json['subscription']);
    const wallet = asMap(json['wallet']);
    const invoiceSummary = asMap(json['invoiceSummary']);
    const orders = asList(wallet['orders']).map((e) => FinanceOrderRow.fromJson(asMap(e)));

    return new FinanceModel({
      restaurantName: String(restaurant['name'] ?? ''),
      restaurantDisplayId: String(restaurant['restaurantId'] ?? ''),
      subscriptionDueAmount: asNum(restaurant['subscriptionDueAmount']) ?? 0,
      subscriptionStatus: String(restaurant['subscriptionStatus'] ?? ''),
      lockedAmount: asNum(subscription['lockedAmount']) ?? 0,
      lockedMonths: String(subscription['lockedMonths'] ?? ''),
      // Backend sends the open invoices themselves (an array); count them.
      openInvoices: Array.isArray(subscription['openInvoices'])
        ? subscription['openInvoices'].length
        : numToInt(subscription['openInvoices']),
      totalEarnings: asNum(wallet['totalEarnings']) ?? 0,
      totalWithdrawn: asNum(wallet['totalWithdrawn']) ?? 0,
      withdrawableBalance: asNum(wallet['withdrawableBalance']) ?? 0,
      netAvailable: asNum(wallet['netAvailable']) ?? 0,
      totalOrders: numToInt(wallet['totalOrders']),
      invoiceCount: numToInt(invoiceSummary['count']),
      invoiceSubtotal: asNum(invoiceSummary['subtotal']) ?? 0,
      invoiceTaxes: asNum(invoiceSummary['taxes']) ?? 0,
      invoiceCommission: asNum(invoiceSummary['commission']) ?? null,
      invoiceGross: asNum(invoiceSummary['gross']) ?? 0,
      orders,
    });
  }
}

/** A payout the admin made to the restaurant from the balance sheet. */
export class PayoutEntry {
  readonly id: string;
  readonly amount: number;
  readonly reference: string;
  readonly paidAt: Date;
  readonly periodStart: Date | null;
  readonly periodEnd: Date | null;

  constructor(p: {
    id: string;
    amount: number;
    reference: string;
    paidAt: Date;
    periodStart?: Date | null;
    periodEnd?: Date | null;
  }) {
    this.id = p.id;
    this.amount = p.amount;
    this.reference = p.reference;
    this.paidAt = p.paidAt;
    this.periodStart = p.periodStart ?? null;
    this.periodEnd = p.periodEnd ?? null;
  }

  static fromJson(json: Record<string, any>): PayoutEntry {
    return new PayoutEntry({
      id: String(json['id'] ?? ''),
      amount: asNum(json['amount']) ?? 0,
      reference: String(json['reference'] ?? ''),
      paidAt: tryParseDate(json['paidAt']) ?? new Date(),
      periodStart: tryParseDate(json['periodStart']),
      periodEnd: tryParseDate(json['periodEnd']),
    });
  }
}

/** Earnings and payouts for a date range, for the Earning History screen. */
export class EarningHistory {
  readonly orders: FinanceOrderRow[];
  readonly payouts: PayoutEntry[];
  readonly totalOrders: number;
  readonly page: number;
  readonly totalPages: number;

  constructor(p: {
    orders: FinanceOrderRow[];
    payouts: PayoutEntry[];
    totalOrders: number;
    page: number;
    totalPages: number;
  }) {
    this.orders = p.orders;
    this.payouts = p.payouts;
    this.totalOrders = p.totalOrders;
    this.page = p.page;
    this.totalPages = p.totalPages;
  }

  static fromJson(json: Record<string, any>): EarningHistory {
    const wallet = asMap(json['wallet']);
    const pagination = asMap(wallet['pagination']);
    const asInt = (v: any, fallback: number): number => {
      if (typeof v === 'number') return Math.trunc(v);
      const s = String(v ?? '').trim();
      return /^[+-]?\d+$/.test(s) ? parseInt(s, 10) : fallback;
    };
    return new EarningHistory({
      orders: asList(wallet['orders']).map((e) => FinanceOrderRow.fromJson(asMap(e))),
      payouts: asList(json['payoutHistory'] ?? wallet['payouts']).map((e) => PayoutEntry.fromJson(asMap(e))),
      totalOrders: asInt(pagination['total'], 0),
      page: asInt(pagination['page'], 1),
      totalPages: asInt(pagination['totalPages'], 1),
    });
  }

  get earned(): number {
    return this.orders.reduce((sum, o) => sum + o.payout, 0);
  }

  get paidOut(): number {
    return this.payouts.reduce((sum, p) => sum + p.amount, 0);
  }
}
