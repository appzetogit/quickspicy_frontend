export class ChatConversation {
  readonly conversationId: string;
  readonly orderId: string | null;
  readonly peerRole: string;
  readonly peerId: string | null;
  readonly lastMessage: string | null;
  readonly lastAt: Date | null;
  readonly unread: number;

  constructor(p: {
    conversationId: string;
    orderId?: string | null;
    peerRole: string;
    peerId?: string | null;
    lastMessage?: string | null;
    lastAt?: Date | null;
    unread: number;
  }) {
    this.conversationId = p.conversationId;
    this.orderId = p.orderId ?? null;
    this.peerRole = p.peerRole;
    this.peerId = p.peerId ?? null;
    this.lastMessage = p.lastMessage ?? null;
    this.lastAt = p.lastAt ?? null;
    this.unread = p.unread;
  }

  static fromJson(json: Record<string, any>): ChatConversation {
    const peerToken: string = typeof json['peerToken'] === 'string' ? json['peerToken'] : '';
    const parts = peerToken.split(':');
    const peerRole = parts.length > 0 ? parts[0] : '';
    const peerId = parts.length > 1 ? parts.slice(1).join(':') : null;

    return new ChatConversation({
      conversationId: String(json['conversationId'] ?? ''),
      orderId: json['orderId'] != null ? String(json['orderId']) : null,
      peerRole,
      peerId,
      lastMessage: typeof json['lastMessage'] === 'string' ? json['lastMessage'] : null,
      lastAt: json['lastAt'] != null ? tryParseDate(String(json['lastAt'])) : null,
      unread: typeof json['unread'] === 'number' ? Math.trunc(json['unread']) : 0,
    });
  }
}

/** Dart `DateTime.tryParse`. */
export function tryParseDate(s: string): Date | null {
  if (!s) return null;
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}
