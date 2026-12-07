import { ApiPaths } from '../../core/config/api_config';
import type { ApiClient } from '../../core/network/api_client';
import { ChatConversation, ChatMessage } from '../models/chat_model';

function isMap(v: unknown): v is Record<string, any> {
  return v != null && typeof v === 'object' && !Array.isArray(v);
}

/**
 * `/food/chat` — conversations with the delivery partner (or admin support)
 * on an active order. Real-time delivery is the shared [SocketService];
 * this datasource is the REST seed + fallback.
 */
export class ChatRemoteDataSource {
  constructor(private readonly _client: ApiClient) {}

  /**
   * `GET /food/chat/conversations`, optionally narrowed to one order.
   *
   * The server sorts newest first and only returns threads this user takes part
   * in, so there is nothing to filter or re-order client-side.
   */
  async getConversations({ orderId }: { orderId?: string | null } = {}): Promise<ChatConversation[]> {
    const query: Record<string, any> = {};
    if (orderId != null && orderId.length > 0) query['orderId'] = orderId;
    const data = await this._client.get<Record<string, any>>(ApiPaths.chatConversations, { query });
    return ((Array.isArray(data['conversations']) ? data['conversations'] : []) as unknown[])
      .filter(isMap)
      .map((e) => ChatConversation.fromApi(e));
  }

  /** Calling this auto-marks incoming messages as read server-side. */
  async getMessages({
    conversationId,
    page = 1,
    limit = 30,
  }: {
    conversationId: string;
    page?: number;
    limit?: number;
  }): Promise<{ messages: ChatMessage[]; totalPages: number }> {
    const data = await this._client.get<Record<string, any>>(ApiPaths.chatMessages, {
      query: { conversationId, page, limit },
    });
    const messages = ((Array.isArray(data['messages']) ? data['messages'] : []) as unknown[])
      .filter(isMap)
      .map((e) => ChatMessage.fromApi(e));
    const pagination: Record<string, any> = isMap(data['pagination']) ? data['pagination'] : {};
    return {
      messages,
      totalPages: typeof pagination['totalPages'] === 'number' ? Math.trunc(pagination['totalPages']) : 1,
    };
  }

  /**
   * `peerRole: ADMIN` omits [peerId]/[orderId] (support chat); any other
   * peer role requires both.
   */
  async sendMessage({
    peerRole,
    peerId,
    orderId,
    text,
  }: {
    peerRole: string;
    peerId?: string | null;
    orderId?: string | null;
    text: string;
  }): Promise<ChatMessage> {
    const body: Record<string, any> = { peerRole };
    if (peerId != null) body['peerId'] = peerId;
    if (orderId != null) body['orderId'] = orderId;
    body['text'] = text;
    const data = await this._client.post<Record<string, any>>(ApiPaths.chatMessages, { body });
    const message = data['message'];
    return ChatMessage.fromApi(isMap(message) ? message : data);
  }

  async markRead(conversationId: string): Promise<number> {
    const data = await this._client.patch<Record<string, any>>(ApiPaths.chatConversationRead(conversationId));
    return typeof data['updated'] === 'number' ? Math.trunc(data['updated']) : 0;
  }
}
