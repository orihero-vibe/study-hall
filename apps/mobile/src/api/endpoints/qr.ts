import type { ApiSuccessResponse, QrCode } from '@studyhall/shared';
import { api } from '../client';

export interface QrCodeWithStatus extends QrCode {
  state: 'not_yet_active' | 'active' | 'expired' | 'checked_in' | 'completed';
  seconds_until_active: number | null;
  seconds_until_expiry: number | null;
}

export interface QrScanResult {
  session_id: string;
  action: 'checked_in' | 'checked_out';
  student_name: string;
  tutor_name: string;
  subject: string;
  scheduled_start: string;
  scheduled_end: string;
  location_name: string;
  total_cents: number;
  duration_minutes: number;
}

export const qrEndpoints = {
  getForSession: (sessionId: string) =>
    api.get<ApiSuccessResponse<QrCodeWithStatus>>(`/sessions/${sessionId}/qr`),

  scan: (sessionId: string, payload: string) =>
    api.post<ApiSuccessResponse<QrScanResult>>(`/sessions/${sessionId}/qr/scan`, {
      payload,
    }),
};
