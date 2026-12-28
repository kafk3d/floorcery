import { zoneOffset } from '../services/solarPosition.ts';
import type { Site } from '../types/project.ts';

export const cities = (
  [
    ['Amsterdam', 'Netherlands', 52.3676, 4.9041, 'Europe/Amsterdam'],
    ['Athens', 'Greece', 37.9838, 23.7275, 'Europe/Athens'],
    ['Auckland', 'New Zealand', -36.8485, 174.7633, 'Pacific/Auckland'],
    ['Bangkok', 'Thailand', 13.7563, 100.5018, 'Asia/Bangkok'],
    ['Barcelona', 'Spain', 41.3874, 2.1686, 'Europe/Madrid'],
    ['Beijing', 'China', 39.9042, 116.4074, 'Asia/Shanghai'],
    ['Berlin', 'Germany', 52.52, 13.405, 'Europe/Berlin'],
    ['Bogotá', 'Colombia', 4.711, -74.0721, 'America/Bogota'],
    ['Boston', 'United States', 42.3601, -71.0589, 'America/New_York'],
    ['Brussels', 'Belgium', 50.8503, 4.3517, 'Europe/Brussels'],
    ['Bucharest', 'Romania', 44.4268, 26.1025, 'Europe/Bucharest'],
    ['Budapest', 'Hungary', 47.4979, 19.0402, 'Europe/Budapest'],
    ['Buenos Aires', 'Argentina', -34.6037, -58.3816, 'America/Argentina/Buenos_Aires'],
    ['Cairo', 'Egypt', 30.0444, 31.2357, 'Africa/Cairo'],
    ['Cape Town', 'South Africa', -33.9249, 18.4241, 'Africa/Johannesburg'],
    ['Chicago', 'United States', 41.8781, -87.6298, 'America/Chicago'],
    ['Copenhagen', 'Denmark', 55.6761, 12.5683, 'Europe/Copenhagen'],
    ['Dallas', 'United States', 32.7767, -96.797, 'America/Chicago'],
    ['Denver', 'United States', 39.7392, -104.9903, 'America/Denver'],
    ['Dubai', 'United Arab Emirates', 25.2048, 55.2708, 'Asia/Dubai'],
    ['Dublin', 'Ireland', 53.3498, -6.2603, 'Europe/Dublin'],
    ['Helsinki', 'Finland', 60.1699, 24.9384, 'Europe/Helsinki'],
    ['Ho Chi Minh City', 'Vietnam', 10.8231, 106.6297, 'Asia/Ho_Chi_Minh'],
    ['Hong Kong', 'China', 22.3193, 114.1694, 'Asia/Hong_Kong'],
    ['Honolulu', 'United States', 21.3069, -157.8583, 'Pacific/Honolulu'],
    ['Istanbul', 'Türkiye', 41.0082, 28.9784, 'Europe/Istanbul'],
    ['Jakarta', 'Indonesia', -6.2088, 106.8456, 'Asia/Jakarta'],
    ['Johannesburg', 'South Africa', -26.2041, 28.0473, 'Africa/Johannesburg'],
    ['Kaohsiung', 'Taiwan', 22.6273, 120.3014, 'Asia/Taipei'],
    ['Kharkiv', 'Ukraine', 49.9935, 36.2304, 'Europe/Kyiv'],
    ['Kraków', 'Poland', 50.0647, 19.945, 'Europe/Warsaw'],
    ['Kuala Lumpur', 'Malaysia', 3.139, 101.6869, 'Asia/Kuala_Lumpur'],
    ['Kyiv', 'Ukraine', 50.4501, 30.5234, 'Europe/Kyiv'],
    ['Lagos', 'Nigeria', 6.5244, 3.3792, 'Africa/Lagos'],
    ['Lisbon', 'Portugal', 38.7223, -9.1393, 'Europe/Lisbon'],
    ['London', 'United Kingdom', 51.5074, -0.1278, 'Europe/London'],
    ['Los Angeles', 'United States', 34.0522, -118.2437, 'America/Los_Angeles'],
    ['Lviv', 'Ukraine', 49.8397, 24.0297, 'Europe/Kyiv'],
    ['Madrid', 'Spain', 40.4168, -3.7038, 'Europe/Madrid'],
    ['Manila', 'Philippines', 14.5995, 120.9842, 'Asia/Manila'],
    ['Melbourne', 'Australia', -37.8136, 144.9631, 'Australia/Melbourne'],
    ['Mexico City', 'Mexico', 19.4326, -99.1332, 'America/Mexico_City'],
    ['Miami', 'United States', 25.7617, -80.1918, 'America/New_York'],
    ['Milan', 'Italy', 45.4642, 9.19, 'Europe/Rome'],
    ['Montreal', 'Canada', 45.5019, -73.5674, 'America/Toronto'],
    ['Moscow', 'Russia', 55.7558, 37.6173, 'Europe/Moscow'],
    ['Mumbai', 'India', 19.076, 72.8777, 'Asia/Kolkata'],
    ['Munich', 'Germany', 48.1351, 11.582, 'Europe/Berlin'],
    ['Nairobi', 'Kenya', -1.2921, 36.8219, 'Africa/Nairobi'],
    ['New Delhi', 'India', 28.6139, 77.209, 'Asia/Kolkata'],
    ['New York', 'United States', 40.7128, -74.006, 'America/New_York'],
    ['Odesa', 'Ukraine', 46.4825, 30.7233, 'Europe/Kyiv'],
    ['Osaka', 'Japan', 34.6937, 135.5023, 'Asia/Tokyo'],
    ['Oslo', 'Norway', 59.9139, 10.7522, 'Europe/Oslo'],
    ['Paris', 'France', 48.8566, 2.3522, 'Europe/Paris'],
    ['Prague', 'Czechia', 50.0755, 14.4378, 'Europe/Prague'],
    ['Pune', 'India', 18.5204, 73.8567, 'Asia/Kolkata'],
    ['Reykjavík', 'Iceland', 64.1466, -21.9426, 'Atlantic/Reykjavik'],
    ['Riga', 'Latvia', 56.9496, 24.1052, 'Europe/Riga'],
    ['Rio de Janeiro', 'Brazil', -22.9068, -43.1729, 'America/Sao_Paulo'],
    ['Riyadh', 'Saudi Arabia', 24.7136, 46.6753, 'Asia/Riyadh'],
    ['Rome', 'Italy', 41.9028, 12.4964, 'Europe/Rome'],
    ['San Francisco', 'United States', 37.7749, -122.4194, 'America/Los_Angeles'],
    ['Santiago', 'Chile', -33.4489, -70.6693, 'America/Santiago'],
    ['São Paulo', 'Brazil', -23.5505, -46.6333, 'America/Sao_Paulo'],
    ['Seattle', 'United States', 47.6062, -122.3321, 'America/Los_Angeles'],
    ['Seoul', 'South Korea', 37.5665, 126.978, 'Asia/Seoul'],
    ['Shanghai', 'China', 31.2304, 121.4737, 'Asia/Shanghai'],
    ['Shenzhen', 'China', 22.5431, 114.0579, 'Asia/Shanghai'],
    ['Singapore', 'Singapore', 1.3521, 103.8198, 'Asia/Singapore'],
    ['Stockholm', 'Sweden', 59.3293, 18.0686, 'Europe/Stockholm'],
    ['Sydney', 'Australia', -33.8688, 151.2093, 'Australia/Sydney'],
    ['Taichung', 'Taiwan', 24.1477, 120.6736, 'Asia/Taipei'],
    ['Taipei', 'Taiwan', 25.033, 121.5654, 'Asia/Taipei'],
    ['Tbilisi', 'Georgia', 41.7151, 44.8271, 'Asia/Tbilisi'],
    ['Tehran', 'Iran', 35.6892, 51.389, 'Asia/Tehran'],
    ['Tel Aviv', 'Israel', 32.0853, 34.7818, 'Asia/Jerusalem'],
    ['Tokyo', 'Japan', 35.6762, 139.6503, 'Asia/Tokyo'],
    ['Toronto', 'Canada', 43.6532, -79.3832, 'America/Toronto'],
    ['Vancouver', 'Canada', 49.2827, -123.1207, 'America/Vancouver'],
    ['Vienna', 'Austria', 48.2082, 16.3738, 'Europe/Vienna'],
    ['Vilnius', 'Lithuania', 54.6872, 25.2797, 'Europe/Vilnius'],
    ['Warsaw', 'Poland', 52.2297, 21.0122, 'Europe/Warsaw'],
    ['Washington', 'United States', 38.9072, -77.0369, 'America/New_York'],
    ['Zurich', 'Switzerland', 47.3769, 8.5417, 'Europe/Zurich'],
  ] as const
).map(([name, country, latitude, longitude, timeZone]) => ({
  name,
  country,
  latitude,
  longitude,
  timeZone,
}));

export function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function siteFromCity(city: (typeof cities)[number]): Site {
  return {
    latitude: city.latitude,
    longitude: city.longitude,
    timeZone: city.timeZone,
    label: `${city.name}, ${city.country}`,
    north: 0,
  };
}

const legacyZones: Record<string, string> = {
  'America/Buenos_Aires': 'America/Argentina/Buenos_Aires',
  'Asia/Calcutta': 'Asia/Kolkata',
  'Asia/Saigon': 'Asia/Ho_Chi_Minh',
  'Europe/Kiev': 'Europe/Kyiv',
};

export function defaultSite(): Site {
  const reported = browserTimeZone();
  const timeZone = legacyZones[reported] || reported;
  const city = cities.find((item) => item.timeZone === timeZone);
  if (city) return siteFromCity(city);
  const offset = zoneOffset(timeZone, new Date());
  return {
    latitude: 45,
    longitude: Math.max(-180, Math.min(180, offset / 4)),
    timeZone,
    label: timeZone.split('/').pop()!.replaceAll('_', ' '),
    north: 0,
  };
}
