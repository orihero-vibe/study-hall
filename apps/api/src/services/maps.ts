const MOCK_LATITUDE = 37.5407;   // Richmond, VA
const MOCK_LONGITUDE = -77.436;

const isDev = !process.env.GOOGLE_MAPS_API_KEY || process.env.NODE_ENV === 'test';

/**
 * Geocode a street address into latitude/longitude coordinates.
 * In dev/test (no GOOGLE_MAPS_API_KEY), returns Richmond VA mock coordinates.
 */
export async function geocodeAddress(
  address: string,
): Promise<{ latitude: number; longitude: number }> {
  if (isDev) {
    console.warn('[maps] GOOGLE_MAPS_API_KEY not set — returning mock coordinates for:', address);
    return { latitude: MOCK_LATITUDE, longitude: MOCK_LONGITUDE };
  }

  const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
  url.searchParams.set('address', address);
  url.searchParams.set('key', process.env.GOOGLE_MAPS_API_KEY!);

  const response = await fetch(url.toString());

  if (!response.ok) {
    throw new Error(`Geocoding HTTP error: ${response.status}`);
  }

  const data = (await response.json()) as {
    status: string;
    results: Array<{
      geometry: {
        location: { lat: number; lng: number };
      };
    }>;
  };

  if (data.status !== 'OK' || !data.results.length) {
    throw new Error(`Geocoding failed: ${data.status}`);
  }

  const { lat, lng } = data.results[0].geometry.location;
  return { latitude: lat, longitude: lng };
}

/**
 * Calculate the great-circle distance between two points using the Haversine formula.
 * Returns distance in miles.
 */
export function calculateDistance(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const EARTH_RADIUS_MILES = 3958.8;

  const toRad = (deg: number) => (deg * Math.PI) / 180;

  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_MILES * c;
}
