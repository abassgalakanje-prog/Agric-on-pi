export const GHANA_POST_REGEX = /^[A-Z]{2}-\d{3,4}-\d{4}$/;
export const POSTAL_OR_DIGITAL_CODE_REGEX = /^[A-Z0-9][A-Z0-9\s\-/]{1,19}$/;
export const PLUS_CODE_REGEX = /^[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,4}$/i;
export const W3W_REGEX = /^(\/{0,3})[a-z]+\.[a-z]+\.[a-z]+$/i;

export interface GeoPoint {
  latitude: number;
  longitude: number;
}

const GHANA_POST_REGION_MAP: Record<
  string,
  { region: string; center: GeoPoint }
> = {
  G: { region: 'Greater Accra, Ghana', center: { latitude: 5.6037, longitude: -0.187 } },
  A: { region: 'Ashanti, Ghana', center: { latitude: 6.6885, longitude: -1.6244 } },
  N: { region: 'Northern Region, Ghana', center: { latitude: 9.4034, longitude: -0.8424 } },
  B: { region: 'Bono East, Ghana', center: { latitude: 7.583, longitude: -1.933 } },
  E: { region: 'Eastern Region, Ghana', center: { latitude: 6.0869, longitude: -0.2583 } },
  C: { region: 'Central Region, Ghana', center: { latitude: 5.1053, longitude: -1.2466 } },
  W: { region: 'Western Region, Ghana', center: { latitude: 4.9016, longitude: -1.7831 } },
  V: { region: 'Volta Region, Ghana', center: { latitude: 6.6008, longitude: 0.4713 } },
  U: { region: 'Upper East, Ghana', center: { latitude: 10.7856, longitude: -0.8514 } },
  X: { region: 'Upper West, Ghana', center: { latitude: 10.0601, longitude: -2.5099 } },
};

export function normalizeGhanaPostGps(input: string): string {
  const cleaned = input.trim().toUpperCase().replace(/\s+/g, ' ');
  if (!cleaned) return '';
  if (GHANA_POST_REGEX.test(cleaned)) return cleaned;
  // Auto-hyphenate compact GhanaPost inputs like GA1838164 or NT00452189
  const compact = cleaned.replace(/[\s-]+/g, '');
  const match = compact.match(/^([A-Z]{2})(\d{3,4})(\d{4})$/);
  if (match) {
    return `${match[1]}-${match[2]}-${match[3]}`;
  }
  return cleaned;
}

export const normalizePostalOrDigitalCode = normalizeGhanaPostGps;

export function isValidPostalOrDigitalCode(input: string): boolean {
  const trimmed = input.trim();
  if (!trimmed) return true;
  const normalized = normalizeGhanaPostGps(trimmed);
  return POSTAL_OR_DIGITAL_CODE_REGEX.test(normalized);
}

export function isValidGhanaPostGps(input: string): boolean {
  return isValidPostalOrDigitalCode(input);
}

export function decodeGhanaPostRegion(
  code: string
): { region: string; center: GeoPoint } | null {
  const normalized = normalizeGhanaPostGps(code);
  if (!GHANA_POST_REGEX.test(normalized)) return null;
  const prefix = normalized[0];
  return GHANA_POST_REGION_MAP[prefix] || null;
}

export function normalizeWhat3Words(input: string): string {
  const trimmed = input.trim().toLowerCase();
  if (!trimmed) return '';
  const bare = trimmed.replace(/^\/+/, '');
  return `///${bare}`;
}

export function parseCoordinatesInput(input: string): GeoPoint | null {
  const match = input.trim().match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
  if (!match) return null;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return null;
  }
  return { latitude: Number(lat.toFixed(6)), longitude: Number(lng.toFixed(6)) };
}

export function resolveReferencePoint(input: string): GeoPoint | null {
  const coords = parseCoordinatesInput(input);
  if (coords) return coords;
  const gp = decodeGhanaPostRegion(input);
  if (gp) return gp.center;
  return null;
}

export function haversineDistanceKm(a: GeoPoint, b: GeoPoint): number {
  const R = 6371;
  const dLat = ((b.latitude - a.latitude) * Math.PI) / 180;
  const dLon = ((b.longitude - a.longitude) * Math.PI) / 180;
  const lat1 = (a.latitude * Math.PI) / 180;
  const lat2 = (b.latitude * Math.PI) / 180;

  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * (2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h)));
}

export function buildMapDirectionsHref(params: {
  latitude?: number;
  longitude?: number;
  plusCode?: string;
  ghanaPostGps?: string;
  landmark?: string;
  region?: string;
}): string {
  if (
    typeof params.latitude === 'number' &&
    typeof params.longitude === 'number' &&
    Number.isFinite(params.latitude) &&
    Number.isFinite(params.longitude)
  ) {
    return `https://www.google.com/maps/search/?api=1&query=${params.latitude},${params.longitude}`;
  }
  const queryParts = [
    params.plusCode?.trim(),
    params.ghanaPostGps?.trim(),
    params.landmark?.trim(),
    params.region?.trim(),
  ].filter(Boolean);
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    queryParts.join(', ')
  )}`;
}

export function captureDeviceGps(): Promise<GeoPoint> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('GPS geolocation is not supported in this browser.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          latitude: Number(pos.coords.latitude.toFixed(6)),
          longitude: Number(pos.coords.longitude.toFixed(6)),
        });
      },
      (err) => {
        reject(new Error(err.message || 'Unable to capture device GPS location.'));
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  });
}
