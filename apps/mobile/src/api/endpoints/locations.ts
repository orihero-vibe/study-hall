import type { ApiSuccessResponse, Location } from '@studyhall/shared';
import { api } from '../client';

export interface LocationWithDistance extends Location {
  distance_miles: number;
  photo_url: string | null;
  is_available: boolean;
}

export const locationEndpoints = {
  getAvailable: (params: { date?: string; start_time?: string; end_time?: string }) => {
    const query = new URLSearchParams();
    if (params.date) query.set('date', params.date);
    if (params.start_time) query.set('start_time', params.start_time);
    if (params.end_time) query.set('end_time', params.end_time);
    const qs = query.toString();
    return api.get<ApiSuccessResponse<LocationWithDistance[]>>(
      `/locations${qs ? `?${qs}` : ''}`
    );
  },

  getById: (locationId: string) =>
    api.get<ApiSuccessResponse<LocationWithDistance>>(`/locations/${locationId}`),
};
