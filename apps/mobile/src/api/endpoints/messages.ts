import type { ApiSuccessResponse, Message } from '@studyhall/shared';
import { api } from '../client';

export interface MessageThread {
  session_id: string;
  other_user_id: string;
  other_user_name: string;
  other_user_photo_url: string | null;
  subject: string;
  scheduled_start: string;
  last_message: string | null;
  last_message_at: string | null;
  unread_count: number;
}

export interface SendMessageRequest {
  content: string;
}

export const messageEndpoints = {
  listThreads: () =>
    api.get<ApiSuccessResponse<MessageThread[]>>('/messages/threads'),

  listMessages: (sessionId: string) =>
    api.get<ApiSuccessResponse<Message[]>>(`/messages/${sessionId}`),

  send: (sessionId: string, body: SendMessageRequest) =>
    api.post<ApiSuccessResponse<Message>>(`/messages/${sessionId}`, body),

  markRead: (sessionId: string) =>
    api.post<ApiSuccessResponse<void>>(`/messages/${sessionId}/read`),
};
