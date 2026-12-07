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

export class WithdrawalModel {
  readonly id: string;
  readonly amount: number;
  readonly status: string; // pending | approved | rejected
  readonly rejectionReason: string;
  readonly createdAt: Date;

  constructor(p: { id: string; amount: number; status: string; rejectionReason: string; createdAt: Date }) {
    this.id = p.id;
    this.amount = p.amount;
    this.status = p.status;
    this.rejectionReason = p.rejectionReason;
    this.createdAt = p.createdAt;
  }

  static fromJson(json: Record<string, any>): WithdrawalModel {
    return new WithdrawalModel({
      id: String(json['_id'] ?? json['id'] ?? ''),
      amount: asNum(json['amount']) ?? 0,
      status: String(json['status'] ?? 'pending'),
      rejectionReason: String(json['rejectionReason'] ?? ''),
      createdAt: tryParseDate(json['createdAt']) ?? new Date(),
    });
  }
}
