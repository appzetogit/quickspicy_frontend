import { isAxiosError, type AxiosError } from 'axios';

import { Result, NetworkError, type AppError } from '../../../core/error/result';
import { ApiEndpoints } from '../../../core/network/api_endpoints';
import { dioProvider, type Dio } from '../../../core/network/dio_client';
import { Provider } from '../../../core/state/riverpod';
import { ChatConversation } from './models/chat_conversation';
import { ChatHistoryPage, ChatMessage } from './models/chat_message';

type Json = Record<string, any>;

function isMap(v: unknown): v is Json {
  return v != null && typeof v === 'object' && !Array.isArray(v);
}

/** `res.data['data'] ?? res.data` */
function bodyOf(data: any): Json {
  return (isMap(data?.['data']) ? data['data'] : data) as Json;
}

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
  }): Promise<Result<ChatMessage, AppError>> {
    try {
      const res = await this._dio.post(ApiEndpoints.chatMessages, {
        peerRole,
        ...(peerId != null ? { peerId } : {}),
        ...(orderId != null ? { orderId } : {}),
        text,
      });
      const body = bodyOf(res.data);
      const message = body['message'] as Json;
      return Result.success(ChatMessage.fromJson(message));
    } catch (e) {
      if (!isAxiosError(e)) throw e;
      return Result.failure(this._mapError(e));
    }
  }

  async getConversations(): Promise<Result<ChatConversation[], AppError>> {
    try {
      const res = await this._dio.get(ApiEndpoints.chatConversations);
      const body = bodyOf(res.data);
      const list: unknown[] = Array.isArray(body['conversations']) ? body['conversations'] : [];
      return Result.success(list.filter(isMap).map((j) => ChatConversation.fromJson(j)));
    } catch (e) {
      if (!isAxiosError(e)) throw e;
      return Result.failure(this._mapError(e));
    }
  }

  async getMessages({
    conversationId,
    page = 1,
    limit = 30,
  }: {
    conversationId: string;
    page?: number;
    limit?: number;
  }): Promise<Result<ChatHistoryPage, AppError>> {
    try {
      const res = await this._dio.get(ApiEndpoints.chatMessages, {
        params: { conversationId, page, limit },
      });
      const body = bodyOf(res.data);
      const list: unknown[] = Array.isArray(body['messages']) ? body['messages'] : [];
      const pagination: Json = isMap(body['pagination']) ? body['pagination'] : {};
      return Result.success(
        new ChatHistoryPage({
          messages: list.filter(isMap).map((j) => ChatMessage.fromJson(j)),
          page: typeof pagination['page'] === 'number' ? Math.trunc(pagination['page']) : page,
          totalPages: typeof pagination['totalPages'] === 'number' ? Math.trunc(pagination['totalPages']) : 1,
        }),
      );
    } catch (e) {
      if (!isAxiosError(e)) throw e;
      return Result.failure(this._mapError(e));
    }
  }

  async markRead(conversationId: string): Promise<Result<number, AppError>> {
    try {
      const res = await this._dio.patch(ApiEndpoints.chatConversationRead(conversationId));
      const body = bodyOf(res.data);
      return Result.success(typeof body['updated'] === 'number' ? Math.trunc(body['updated']) : 0);
    } catch (e) {
      if (!isAxiosError(e)) throw e;
      return Result.failure(this._mapError(e));
    }
  }

  private _mapError(e: AxiosError): AppError {
    const responseData = e.response?.data;
    const message = isMap(responseData)
      ? ((typeof responseData['message'] === 'string' ? responseData['message'] : null) ??
        (typeof responseData['error'] === 'string' ? responseData['error'] : null) ??
        e.message ??
        'Something went wrong')
      : (e.message ?? 'Something went wrong');
    return new NetworkError(message);
  }
}

export const chatRepositoryProvider = Provider<ChatRepository>((ref) => {
  return new ChatRepository(ref.read(dioProvider));
});
