function _tryParseDate(v: string): Date | null {
  if (v.length === 0) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

export class SupportTicketModel {
  readonly id: string;
  readonly category: string;
  readonly issueType: string;
  readonly subject: string;
  readonly description: string;
  readonly orderRef: string;
  readonly priority: string;
  readonly status: string; // open | in-progress | resolved
  readonly adminResponse: string;
  readonly createdAt: Date;
  readonly updatedAt: Date | null;

  constructor(p: {
    id: string;
    category: string;
    issueType: string;
    subject: string;
    description: string;
    orderRef: string;
    priority: string;
    status: string;
    adminResponse: string;
    createdAt: Date;
    updatedAt?: Date | null;
  }) {
    this.id = p.id;
    this.category = p.category;
    this.issueType = p.issueType;
    this.subject = p.subject;
    this.description = p.description;
    this.orderRef = p.orderRef;
    this.priority = p.priority;
    this.status = p.status;
    this.adminResponse = p.adminResponse;
    this.createdAt = p.createdAt;
    this.updatedAt = p.updatedAt ?? null;
  }

  static fromJson(json: Record<string, any>): SupportTicketModel {
    return new SupportTicketModel({
      id: (json['_id'] ?? json['id'] ?? '').toString(),
      category: (json['category'] ?? '').toString(),
      issueType: (json['issueType'] ?? '').toString(),
      subject: (json['subject'] ?? '').toString(),
      description: (json['description'] ?? '').toString(),
      orderRef: (json['orderRef'] ?? '').toString(),
      priority: (json['priority'] ?? 'medium').toString(),
      // The server once sent the enum name (in_progress) instead of in-progress.
      status: (json['status'] ?? 'open').toString().replace(/_/g, '-'),
      adminResponse: (json['adminResponse'] ?? '').toString(),
      createdAt: _tryParseDate((json['createdAt'] ?? '').toString()) ?? new Date(),
      updatedAt: _tryParseDate((json['updatedAt'] ?? '').toString()),
    });
  }

  get hasReply(): boolean {
    return this.adminResponse.trim().length > 0;
  }
}
