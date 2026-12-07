import { str, tryParseDate, tryParseDouble, type Json } from './json_utils';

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

export interface ChatConversationParams {
  conversationId: string;
  orderId?: string | null;
  peerToken?: string;
  lastMessage?: string;
  lastAt?: Date | null;
  unread?: number;
  title?: string;
  status?: string;
  createdAt?: Date | null;
  closedAt?: Date | null;
}

/** One row of `GET /food/chat/conversations`. */
export class ChatConversation {
  readonly conversationId: string;
  readonly orderId: string | null;

  /** `"DELIVERY_PARTNER:<id>"` or `"ADMIN"` — parsed apart by [peerRole]/[peerId]. */
  readonly peerToken: string;
  readonly lastMessage: string;
  readonly lastAt: Date | null;
  readonly unread: number;

  /**
   * Subject the user chose when opening a support thread, e.g.
   * "I want to cancel my order". Empty for plain order chats, which have no
   * subject — the UI falls back to the peer's name for those.
   */
  readonly title: string;

  /**
   * `open` | `in_progress` | `closed`. Threads predating support tracking have
   * no stored status and the server reports them as `open`.
   */
  readonly status: string;

  readonly createdAt: Date | null;

  /** Only set once the thread is closed. */
  readonly closedAt: Date | null;

  constructor(p: ChatConversationParams) {
    this.conversationId = p.conversationId;
    this.orderId = p.orderId ?? null;
    this.peerToken = p.peerToken ?? '';
    this.lastMessage = p.lastMessage ?? '';
    this.lastAt = p.lastAt ?? null;
    this.unread = p.unread ?? 0;
    this.title = p.title ?? '';
    this.status = p.status ?? 'open';
    this.createdAt = p.createdAt ?? null;
    this.closedAt = p.closedAt ?? null;
  }

  get peerRole(): string {
    return this.peerToken.includes(':') ? this.peerToken.split(':')[0] : this.peerToken;
  }
  get peerId(): string | null {
    if (!this.peerToken.includes(':')) return null;
    const parts = this.peerToken.split(':');
    return parts[parts.length - 1];
  }

  get isClosed(): boolean {
    return this.status === 'closed';
  }

  /** Human label for [status], for a badge. */
  get statusLabel(): string {
    switch (this.status) {
      case 'closed':
        return 'Closed';
      case 'in_progress':
        return 'In Progress';
      default:
        return 'Open';
    }
  }

  private static _date(value: unknown): Date | null {
    const raw = value == null ? null : str(value);
    return raw == null || raw.length === 0 ? null : tryParseDate(raw);
  }

  static fromApi(json: Json): ChatConversation {
    const unread = _numOrNull(json['unread']);
    return new ChatConversation({
      conversationId: str(json['conversationId'] ?? ''),
      orderId: json['orderId'] != null ? str(json['orderId']) : null,
      peerToken: str(json['peerToken'] ?? ''),
      lastMessage: str(json['lastMessage'] ?? ''),
      lastAt: ChatConversation._date(json['lastAt']),
      unread: unread != null ? Math.trunc(unread) : 0,
      title: str(json['title'] ?? ''),
      status: str(json['status'] ?? 'open'),
      createdAt: ChatConversation._date(json['createdAt']),
      closedAt: ChatConversation._date(json['closedAt']),
    });
  }
}

export interface ChatMessageParams {
  id: string;
  conversationId?: string;
  orderId?: string | null;
  senderRole?: string;
  senderId?: string;
  recipientRole?: string;
  recipientId?: string;
  text: string;
  readAt?: Date | null;
  createdAt?: Date | null;
}

/** One row of `GET /food/chat/messages` and the `POST` response / socket push. */
export class ChatMessage {
  readonly id: string;
  readonly conversationId: string;
  readonly orderId: string | null;
  readonly senderRole: string;
  readonly senderId: string;
  readonly recipientRole: string;
  readonly recipientId: string;
  readonly text: string;
  readonly readAt: Date | null;
  readonly createdAt: Date | null;

  constructor(p: ChatMessageParams) {
    this.id = p.id;
    this.conversationId = p.conversationId ?? '';
    this.orderId = p.orderId ?? null;
    this.senderRole = p.senderRole ?? '';
    this.senderId = p.senderId ?? '';
    this.recipientRole = p.recipientRole ?? '';
    this.recipientId = p.recipientId ?? '';
    this.text = p.text;
    this.readAt = p.readAt ?? null;
    this.createdAt = p.createdAt ?? null;
  }

  isMine(myUserId: string): boolean {
    return this.senderId === myUserId;
  }

  static fromApi(json: Json): ChatMessage {
    const read = json['readAt'] != null ? str(json['readAt']) : null;
    const created = json['createdAt'] != null ? str(json['createdAt']) : null;
    return new ChatMessage({
      id: str(json['id'] ?? json['_id'] ?? ''),
      conversationId: str(json['conversationId'] ?? ''),
      orderId: json['orderId'] != null ? str(json['orderId']) : null,
      senderRole: str(json['senderRole'] ?? ''),
      senderId: str(json['senderId'] ?? ''),
      recipientRole: str(json['recipientRole'] ?? ''),
      recipientId: str(json['recipientId'] ?? ''),
      text: str(json['text'] ?? ''),
      readAt: read == null ? null : tryParseDate(read),
      createdAt: created == null ? null : tryParseDate(created),
    });
  }
}
