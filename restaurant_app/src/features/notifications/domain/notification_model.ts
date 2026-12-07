export class NotificationModel {
  readonly id: string;
  readonly title: string;
  readonly message: string;
  readonly link: string;
  readonly category: string;
  readonly source: string;
  readonly isRead: boolean;
  readonly createdAt: Date;
  /// The push payload the row was saved with (`metadata`): type, order id, ...
  readonly metadata: Record<string, any>;

  constructor(p: {
    id: string;
    title: string;
    message: string;
    link: string;
    category: string;
    source: string;
    isRead: boolean;
    createdAt: Date;
    metadata?: Record<string, any>;
  }) {
    this.id = p.id;
    this.title = p.title;
    this.message = p.message;
    this.link = p.link;
    this.category = p.category;
    this.source = p.source;
    this.isRead = p.isRead;
    this.createdAt = p.createdAt;
    this.metadata = p.metadata ?? {};
  }

  static fromJson(json: Record<string, any>): NotificationModel {
    const raw = (json['createdAt'] ?? '').toString();
    const parsed = raw === '' ? null : new Date(raw);
    return new NotificationModel({
      id: (json['_id'] ?? json['id'] ?? '').toString(),
      title: (json['title'] ?? '').toString(),
      message: (json['message'] ?? '').toString(),
      link: (json['link'] ?? '').toString(),
      category: (json['category'] ?? 'broadcast').toString(),
      source: (json['source'] ?? 'ADMIN_BROADCAST').toString(),
      isRead: json['isRead'] === true,
      createdAt: parsed != null && !Number.isNaN(parsed.getTime()) ? parsed : new Date(),
      metadata: json['metadata'] != null && typeof json['metadata'] === 'object' ? json['metadata'] : {},
    });
  }

  copyWith({ isRead }: { isRead?: boolean }): NotificationModel {
    return new NotificationModel({ ...this, isRead: isRead ?? this.isRead });
  }

  /// What a tap routes by: the saved push data, its link, and a type
  /// inferred from [source] for rows written without one.
  get routeData(): Record<string, any> {
    const bySource: Record<string, string> = {
      FSSAI_EXPIRY: 'fssai_expiring',
      SUBSCRIPTION_BILLING: 'subscription_billing',
      ORDER_EVENT: 'order_status_update',
    };
    return {
      ...this.metadata,
      type: this.metadata['type'] ?? bySource[this.source] ?? this.category,
      link: this.metadata['link'] ?? this.link,
    };
  }

  /// Pill label shown on each card — mirrors the backend's [source] enum.
  get tag(): string {
    switch (this.source) {
      case 'FSSAI_EXPIRY':
        return 'Alert';
      case 'SUPPORT_RESPONSE':
        return 'Support';
      case 'ORDER_EVENT':
        return 'Order';
      case 'ADMIN_BROADCAST':
      default:
        return 'Broadcast';
    }
  }
}
