import { Provider } from '../../../core/state/riverpod';
import { dioProvider, type Dio } from '../../../core/network/dio_client';
import { ChatConversation } from './models/chat_conversation';
import { ChatHistoryPage, ChatMessage } from './models/chat_message';

/** `res.data['data'] ?? res.data`, as a map. */
function bodyOf(data: any): Record<string, any> {
  const inner = data != null && typeof data === 'object' ? data['data'] : undefined;
  if (inner != null && typeof inner === 'object') return inner;
  return (data ?? {}) as Record<string, any>;
}

const isMap = (v: unknown): v is Record<string, any> => v != null && typeof v === 'object' && !Array.isArray(v);

/**
 * `/food/chat` — conversations with the ADMIN support desk, optionally
 * scoped to one order. Errors surface as the shared `ApiException` via the
 * app's dio interceptor, same as `SupportRepository`.
 */
export class ChatRepository {
  constructor(private readonly _dio: Dio) {}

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
    const res = await this._dio.post('/food/chat/messages', {
      peerRole,
      ...(peerId != null ? { peerId } : {}),
      ...(orderId != null ? { orderId } : {}),
      text,
    });
    const body = bodyOf(res.data);
    return ChatMessage.fromJson(body['message'] as Record<string, any>);
  }

  async getConversations({ orderId }: { orderId?: string | null } = {}): Promise<ChatConversation[]> {
    const res = await this._dio.get('/food/chat/conversations', {
      params: orderId != null && orderId.length > 0 ? { orderId } : {},
    });
    const body = bodyOf(res.data);
    const list: any[] = Array.isArray(body['conversations']) ? body['conversations'] : [];
    return list.filter(isMap).map((j) => ChatConversation.fromJson(j));
  }

  async getMessages({
    conversationId,
    page = 1,
    limit = 30,
  }: {
    conversationId: string;
    page?: number;
    limit?: number;
  }): Promise<ChatHistoryPage> {
    const res = await this._dio.get('/food/chat/messages', {
      params: { conversationId, page, limit },
    });
    const body = bodyOf(res.data);
    const list: any[] = Array.isArray(body['messages']) ? body['messages'] : [];
    const pagination: Record<string, any> = isMap(body['pagination']) ? body['pagination'] : {};
    return new ChatHistoryPage({
      messages: list.filter(isMap).map((j) => ChatMessage.fromJson(j)),
      page: typeof pagination['page'] === 'number' ? Math.trunc(pagination['page']) : page,
      totalPages: typeof pagination['totalPages'] === 'number' ? Math.trunc(pagination['totalPages']) : 1,
    });
  }

  async markRead(conversationId: string): Promise<number> {
    const res = await this._dio.patch(`/food/chat/conversations/${conversationId}/read`);
    const body = bodyOf(res.data);
    return typeof body['updated'] === 'number' ? Math.trunc(body['updated']) : 0;
  }
}

export const chatRepositoryProvider = Provider<ChatRepository>((ref) => {
  return new ChatRepository(ref.watch(dioProvider));
});
