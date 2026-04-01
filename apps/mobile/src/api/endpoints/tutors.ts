import type {
  ApiSuccessResponse,
  TutorProfile,
  TutorAvailability,
} from '@studyhall/shared';
import { api } from '../client';

export interface TutorSearchParams {
  subject?: string;
  query?: string;
  sort?: 'rate_asc' | 'rate_desc' | 'rating_desc';
  page?: number;
  limit?: number;
}

export interface TutorListItem {
  id: string;
  full_name: string;
  bio: string | null;
  subjects: string[];
  hourly_rate_cents: number;
  photo_url: string | null;
  rating: number;
  review_count: number;
  is_available_now: boolean;
  title: string | null;
}

export interface TutorDetail extends TutorListItem {
  subject_rates: Array<{ subject: string; rate_cents: number }>;
  availability: TutorAvailability[];
}

export interface TutorAvailableSlot {
  date: string;
  start_time: string;
  end_time: string;
}

export const tutorEndpoints = {
  search: (params: TutorSearchParams) => {
    const query = new URLSearchParams();
    if (params.subject) query.set('subject', params.subject);
    if (params.query) query.set('q', params.query);
    if (params.sort) query.set('sort', params.sort);
    if (params.page) query.set('page', String(params.page));
    if (params.limit) query.set('limit', String(params.limit));
    const qs = query.toString();
    return api.get<ApiSuccessResponse<{ tutors: TutorListItem[]; total: number }>>(
      `/tutors${qs ? `?${qs}` : ''}`
    );
  },

  getById: (tutorId: string) =>
    api.get<ApiSuccessResponse<TutorDetail>>(`/tutors/${tutorId}`),

  getAvailableSlots: (tutorId: string, date: string) =>
    api.get<ApiSuccessResponse<TutorAvailableSlot[]>>(
      `/tutors/${tutorId}/available-slots?date=${date}`
    ),
};
