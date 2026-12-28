import type { CityHighlights, CachedCity, Coordinates } from '@/types';
import type { Locale } from './i18n';

const CACHE_PREFIX = 'v5:highlights:';
const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export interface CacheId {
  city: string;
  country: string;
  locale: Locale;
  /** Tells apart places that share a name, such as the Dutch villages called Nes. */
  center?: Coordinates;
}

function cacheKey({ city, country, locale, center }: CacheId): string {
  const position = center ? `${center.lat.toFixed(2)},${center.lng.toFixed(2)}` : '';
  return CACHE_PREFIX + `${locale}|${city}|${country}|${position}`.toLowerCase().replace(/\s+/g, '-');
}

export function getCachedHighlights(id: CacheId): CityHighlights | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(cacheKey(id));
    if (!raw) return null;
    const entry: CachedCity = JSON.parse(raw);
    if (Date.now() - entry.cachedAt > CACHE_TTL_MS) {
      localStorage.removeItem(cacheKey(id));
      return null;
    }
    return entry.data;
  } catch {
    return null;
  }
}

export function setCachedHighlights(id: CacheId, data: CityHighlights): void {
  if (typeof window === 'undefined') return;
  try {
    const entry: CachedCity = { data, cachedAt: Date.now() };
    localStorage.setItem(cacheKey(id), JSON.stringify(entry));
  } catch {
    // Storage quota exceeded — silently skip caching
  }
}
