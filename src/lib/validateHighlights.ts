import { z } from 'zod';
import type { CityHighlights } from '@/types';
import { haversineDistanceMeters, pointInBoundary, type CityBoundary } from './geo';
import { isTransportInfrastructure } from './places';

const CoordinatesSchema = z.object({
  lat: z.number(),
  lng: z.number(),
});

const HighlightSchema = z.object({
  id: z.string(),
  name: z.string(),
  category: z.enum([
    'monument', 'museum', 'church', 'viewpoint',
    'market', 'park', 'restaurant', 'neighbourhood', 'other',
  ]),
  coordinates: CoordinatesSchema,
  shortDescription: z.string(),
  backgroundInfo: z.string(),
  tips: z.string(),
  address: z.string(),
  openingHours: z.string().optional(),
  entryFee: z.string().optional(),
});

export const CityHighlightsSchema = z.object({
  city: z.string(),
  country: z.string(),
  centerCoordinates: CoordinatesSchema,
  highlights: z.array(HighlightSchema),
});

function isCoordinateSane(coords: { lat: number; lng: number }): boolean {
  if (coords.lat === 0 && coords.lng === 0) return false;
  if (coords.lat < -90 || coords.lat > 90) return false;
  if (coords.lng < -180 || coords.lng > 180) return false;
  return true;
}

interface ValidationOptions {
  /** Geocoded centre. Overrides the model's, which can be wrong. */
  center?: { lat: number; lng: number };
  radius: number;
  boundary?: CityBoundary | null;
  minimum: number;
}

export function validateAndFilterHighlights(
  raw: unknown,
  { center: preferredCenter, radius, boundary, minimum }: ValidationOptions
): CityHighlights {
  const parsed = CityHighlightsSchema.parse(raw);
  const center = preferredCenter ?? parsed.centerCoordinates;

  const filtered = parsed.highlights.filter((h) => {
    if (!isCoordinateSane(h.coordinates)) return false;
    // Museums remain valid even when their name references railway history.
    const isMuseum = h.category === 'museum' && /museum/i.test(h.name);
    if (!isMuseum && isTransportInfrastructure(h.name)) return false;

    // Keep highlights visitor-relevant and close to the centre even when the
    // boundary is a large municipality or county polygon.
    if (haversineDistanceMeters(center, h.coordinates) > radius) return false;
    return !boundary || pointInBoundary(h.coordinates.lng, h.coordinates.lat, boundary);
  });

  if (filtered.length < minimum) {
    console.warn('Too few valid highlights:', JSON.stringify({
      city: parsed.city, returned: parsed.highlights.length, valid: filtered.length, minimum,
    }));
    throw new Error('TOO_FEW_VALID_HIGHLIGHTS');
  }

  return {
    ...parsed,
    centerCoordinates: center,
    highlights: filtered,
    generatedAt: Date.now(),
  };
}
