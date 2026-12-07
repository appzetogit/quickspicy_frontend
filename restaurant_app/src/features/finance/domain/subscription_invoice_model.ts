function asNum(v: any): number | null {
  if (typeof v === 'number') return v;
  const s = String(v ?? '').trim();
  if (s === '') return null;
  const n = Number(s);
  return Number.isNaN(n) ? null : n;
}

export class SubscriptionInvoiceModel {
  readonly id: string;
  readonly billingMonthLabel: string;
  readonly planName: string;
  readonly totalAmount: number;
  readonly paidAmount: number;
  readonly outstandingAmount: number;
  readonly status: string;

  constructor(p: {
    id: string;
    billingMonthLabel: string;
    planName: string;
    totalAmount: number;
    paidAmount: number;
    outstandingAmount: number;
    status: string;
  }) {
    this.id = p.id;
    this.billingMonthLabel = p.billingMonthLabel;
    this.planName = p.planName;
    this.totalAmount = p.totalAmount;
    this.paidAmount = p.paidAmount;
    this.outstandingAmount = p.outstandingAmount;
    this.status = p.status;
  }

  static fromJson(json: Record<string, any>): SubscriptionInvoiceModel {
    return new SubscriptionInvoiceModel({
      id: String(json['_id'] ?? json['id'] ?? ''),
      billingMonthLabel: String(json['billingMonthLabel'] ?? json['billingMonth'] ?? ''),
      planName: String(json['planName'] ?? ''),
      totalAmount: asNum(json['totalAmount']) ?? 0,
      paidAmount: asNum(json['paidAmount']) ?? 0,
      outstandingAmount: asNum(json['outstandingAmount']) ?? 0,
      status: String(json['status'] ?? 'pending'),
    });
  }
}
