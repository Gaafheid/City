import type { Coordinates } from '@/types';

export function haversineDistanceMeters(a: Coordinates, b: Coordinates): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const a2 =
    sinDLat * sinDLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinDLng * sinDLng;
  return R * 2 * Math.atan2(Math.sqrt(a2), Math.sqrt(1 - a2));
}

// ── Place lookup (Nominatim) ─────────────────────────────────────────────

interface GeoJSONPolygon {
  type: 'Polygon';
  coordinates: number[][][];
}

interface GeoJSONMultiPolygon {
  type: 'MultiPolygon';
  coordinates: number[][][][];
}

export type CityBoundary = GeoJSONPolygon | GeoJSONMultiPolygon;

// Ray-casting point-in-polygon (outer ring only — sufficient for city outlines)
function raycast(lng: number, lat: number, ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]; // GeoJSON order: [lng, lat]
    const [xj, yj] = ring[j];
    if ((yi > lat) !== (yj > lat) && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

export function pointInBoundary(lng: number, lat: number, boundary: CityBoundary): boolean {
  if (boundary.type === 'Polygon') {
    return raycast(lng, lat, boundary.coordinates[0]);
  }
  return boundary.coordinates.some((poly) => raycast(lng, lat, poly[0]));
}

const DEFAULT_RADIUS_METERS = 5000;
const MAX_AREA_RADIUS_METERS = 15000;

const SETTLEMENT_TYPES = ['city', 'town', 'village'];
const ISLAND_TYPES = ['island', 'archipelago'];
const AREA_TYPES = [...ISLAND_TYPES, 'municipality', 'county', 'district', 'state_district', 'region', 'state'];

interface NominatimPlace {
  name?: string;
  lat: string;
  lon: string;
  addresstype?: string;
  boundingbox: [string, string, string, string]; // south, north, west, east
  geojson?: { type: string };
  address?: { country_code?: string };
}

export interface ResolvedPlace {
  center: Coordinates;
  /** How far from the centre a highlight may be. */
  radius: number;
  boundary: CityBoundary | null;
  countryCode: string;
  /** An island or municipality without one obvious centre, rather than a town. */
  isArea: boolean;
  isCity: boolean;
}

function placeCenter(place: NominatimPlace): Coordinates {
  return { lat: parseFloat(place.lat), lng: parseFloat(place.lon) };
}

function inBoundingBox(place: NominatimPlace, point: Coordinates): boolean {
  const [south, north, west, east] = place.boundingbox.map(Number);
  return point.lat >= south && point.lat <= north && point.lng >= west && point.lng <= east;
}

function areaRadius(place: NominatimPlace): number {
  const [south, north, west, east] = place.boundingbox.map(Number);
  const halfDiagonal = haversineDistanceMeters({ lat: south, lng: west }, { lat: north, lng: east }) / 2;
  return Math.min(MAX_AREA_RADIUS_METERS, Math.max(DEFAULT_RADIUS_METERS, halfDiagonal));
}

/** Pick the result the visitor selected. Names repeat (the Netherlands has several
 *  villages called Nes), so the selected coordinates decide, not the result order. */
export function pickPlace(results: NominatimPlace[], selected?: Coordinates): ResolvedPlace | null {
  const matches = selected ? results.filter((result) => inBoundingBox(result, selected)) : results;
  if (!matches.length) return null;
  const primary = selected
    ? matches.reduce((best, result) =>
        haversineDistanceMeters(selected, placeCenter(result)) < haversineDistanceMeters(selected, placeCenter(best)) ? result : best)
    : matches[0];

  // A municipality's midpoint can be in open water or farmland. Prefer the town of
  // the same name, then the island, as the centre.
  let focus = primary;
  if (AREA_TYPES.includes(primary.addresstype ?? '')) {
    const within = results.filter((result) => inBoundingBox(primary, placeCenter(result)));
    focus = within.find((result) => SETTLEMENT_TYPES.includes(result.addresstype ?? '') && result.name === primary.name)
      ?? within.find((result) => ISLAND_TYPES.includes(result.addresstype ?? ''))
      ?? primary;
  }

  const isArea = AREA_TYPES.includes(focus.addresstype ?? '');
  const shape = [primary.geojson, focus.geojson].find((geo) => geo?.type === 'Polygon' || geo?.type === 'MultiPolygon');
  return {
    center: focus === primary && selected ? selected : placeCenter(focus),
    radius: isArea ? areaRadius(focus) : DEFAULT_RADIUS_METERS,
    boundary: (shape as CityBoundary | undefined) ?? null,
    countryCode: primary.address?.country_code ?? '',
    isArea,
    isCity: focus.addresstype === 'city',
  };
}

/** Look up a place's centre, extent and boundary. Returns null if Nominatim is
 *  unavailable or does not know the place, so callers can degrade gracefully. */
export async function resolvePlace(
  city: string,
  country: string,
  selected?: Coordinates,
  signal?: AbortSignal
): Promise<ResolvedPlace | null> {
  try {
    const url = new URL('https://nominatim.openstreetmap.org/search');
    url.search = new URLSearchParams({
      q: [city, country].filter(Boolean).join(', '),
      format: 'jsonv2',
      polygon_geojson: '1',
      polygon_threshold: '0.0003',
      addressdetails: '1',
      limit: '10',
      'accept-language': 'en',
    }).toString();
    const res = await fetch(url, {
      signal,
      // Browsers identify themselves; a custom User-Agent there would force a CORS preflight.
      headers: typeof window === 'undefined' ? { 'User-Agent': 'ViewTheTown/1.0 (https://viewthetown.com)' } : undefined,
    });
    if (!res.ok) {
      console.warn('Place lookup failed:', res.status);
      return null;
    }
    return pickPlace(await res.json() as NominatimPlace[], selected);
  } catch (err) {
    console.warn('Place lookup failed:', err);
    return null;
  }
}
