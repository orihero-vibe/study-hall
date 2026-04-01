import type { ApiSuccessResponse, Session } from '@studyhall/shared';
import { api } from '../client';

export interface CreateSessionRequest {
  tutor_id: string;
  student_id: string;
  location_id: string;
  subject: string;
  scheduled_start: string;
  scheduled_end: string;
  payment_method_id: string;
}

export interface SessionWithDetails extends Session {
  tutor_name: string;
  tutor_photo_url: string | null;
  student_name: string;
  location_name: string;
  location_address: string;
}

export interface PaymentMethod {
  id: string;
  last4: string;
  brand: string;
  exp_month: number;
  exp_year: number;
}

export const sessionEndpoints = {
  create: (body: CreateSessionRequest) =>
    api.post<ApiSuccessResponse<Session>>('/sessions', body),

  list: (filter?: 'upcoming' | 'pending' | 'past') =>
    api.get<ApiSuccessResponse<SessionWithDetails[]>>(
      `/sessions${filter ? `?filter=${filter}` : ''}`
    ),

  getById: (sessionId: string) =>
    api.get<ApiSuccessResponse<SessionWithDetails>>(`/sessions/${sessionId}`),

  cancel: (sessionId: string, reason?: string) =>
    api.post<ApiSuccessResponse<Session>>(`/sessions/${sessionId}/cancel`, {
      reason,
    }),

  getPaymentMethods: () =>
    api.get<ApiSuccessResponse<PaymentMethod[]>>('/payments/methods'),
};
