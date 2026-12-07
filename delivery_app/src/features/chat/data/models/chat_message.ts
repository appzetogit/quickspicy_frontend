function tryParseDate(v: unknown): Date | null {
  if (v == null) return null;
  const d = new Date(String(v));
  return isNaN(d.getTime()) ? null : d;
}

export class ChatMessage {
  readonly id: string;
  readonly conversationId: string;
  readonly orderId: string | null;
  readonly senderRole: string;
  readonly senderId: string;
  readonly recipientRole: string;
  readonly recipientId: string | null;
  readonly text: string;
  readonly readAt: Date | null;
  readonly createdAt: Date;

  constructor(p: {
    id: string;
    conversationId: string;
    orderId?: string | null;
    senderRole: string;
    senderId: string;
    recipientRole: string;
    recipientId?: string | null;
    text: string;
    readAt?: Date | null;
    createdAt: Date;
  }) {
    this.id = p.id;
    this.conversationId = p.conversationId;
    this.orderId = p.orderId ?? null;
    this.senderRole = p.senderRole;
    this.senderId = p.senderId;
    this.recipientRole = p.recipientRole;
    this.recipientId = p.recipientId ?? null;
    this.text = p.text;
    this.readAt = p.readAt ?? null;
    this.createdAt = p.createdAt;
  }

  get isFromDeliveryPartner(): boolean {
    return this.senderRole === 'DELIVERY_PARTNER';
  }

  static fromJson(json: Record<string, any>): ChatMessage {
    return new ChatMessage({
      id: String(json['id'] ?? json['_id'] ?? ''),
      conversationId: String(json['conversationId'] ?? ''),
      orderId: json['orderId'] != null ? String(json['orderId']) : null,
      senderRole: typeof json['senderRole'] === 'string' ? json['senderRole'] : '',
      senderId: String(json['senderId'] ?? ''),
      recipientRole: typeof json['recipientRole'] === 'string' ? json['recipientRole'] : '',
      recipientId: json['recipientId'] != null ? String(json['recipientId']) : null,
      text: typeof json['text'] === 'string' ? json['text'] : '',
      readAt: tryParseDate(json['readAt']),
      createdAt: tryParseDate(json['createdAt'] ?? '') ?? new Date(),
    });
  }
}

export class ChatHistoryPage {
  readonly messages: ChatMessage[];
  readonly page: number;
  readonly totalPages: number;

  constructor(p: { messages: ChatMessage[]; page: number; totalPages: number }) {
    this.messages = p.messages;
    this.page = p.page;
    this.totalPages = p.totalPages;
  }
}
