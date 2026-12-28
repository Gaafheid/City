import { NextRequest, NextResponse } from 'next/server';
import { generateCityHighlights } from '@/lib/claude';
import { validateAndFilterHighlights } from '@/lib/validateHighlights';
import { resolvePlace, type ResolvedPlace } from '@/lib/geo';
import { centralCandidate, fetchNearbyPlaces } from '@/lib/places';
import { DEFAULT_LOCALE, isLocale, type Locale } from '@/lib/i18n';
import { trackSearch } from '@/lib/analytics';
import { getCloudflareContext } from '@opennextjs/cloudflare';
import type { HighlightCategory } from '@/types';

const VALID_CATEGORIES: HighlightCategory[] = [
  'monument', 'museum', 'church', 'viewpoint', 'market', 'park', 'restaurant', 'neighbourhood', 'other',
];

// Verified places are trusted, so a small village may have just a few. Without them
// the model works from memory, where a larger set must agree with the map.
const MIN_VERIFIED = 2;
const MIN_UNVERIFIED = 3;

interface RateLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export async function POST(req: NextRequest) {
  const t0 = Date.now();
  let city: string;
  let country: string;
  let locale: Locale;
  let center: { lat: number; lng: number } | undefined;
  let moreCategories: HighlightCategory[] = [];
  let excludeNames: string[] = [];
  try {
    const payload = await req.text();
    if (payload.length > 4096) {
      return NextResponse.json({ code: 'invalid', error: 'Request body is too large.' }, { status: 413 });
    }
    const body = JSON.parse(payload);
    city = String(body.city ?? '').trim().slice(0, 100);
    country = String(body.country ?? '').trim().slice(0, 100);
    locale = isLocale(body.locale) ? body.locale : DEFAULT_LOCALE;
    const lat = parseFloat(body.lat);
    const lng = parseFloat(body.lng);
    if (body.more === true) {
      const categories = Array.isArray(body.categories) ? body.categories : [];
      const validCategories = categories.filter((value: unknown) =>
        typeof value === 'string' && VALID_CATEGORIES.includes(value as HighlightCategory)
      ) as HighlightCategory[];
      moreCategories = [...new Set(validCategories)].slice(0, 2);
      excludeNames = Array.isArray(body.excludeNames)
        ? body.excludeNames.filter((value: unknown): value is string => typeof value === 'string').slice(0, 100)
        : [];
      if (moreCategories.length === 0) {
        return NextResponse.json({ code: 'invalid', error: 'Choose at least one category.' }, { status: 400 });
      }
    }
    if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      center = { lat, lng };
    }
  } catch {
    return NextResponse.json({ code: 'invalid', error: 'Invalid request body.' }, { status: 400 });
  }

  if (!city) {
    return NextResponse.json({ code: 'invalid', error: 'City name is required.' }, { status: 400 });
  }

  const isMoreRequest = moreCategories.length > 0;
  const cache = isMoreRequest ? undefined : typeof caches === 'undefined'
    ? undefined
    : (caches as CacheStorage & { default?: Cache }).default;
  const cacheUrl = new URL('https://viewthetown.com/api/highlights/cached');
  cacheUrl.searchParams.set('v', '5');
  cacheUrl.searchParams.set('lang', locale);
  cacheUrl.searchParams.set('city', city.toLowerCase());
  cacheUrl.searchParams.set('country', country.toLowerCase());
  if (center) {
    cacheUrl.searchParams.set('lat', center.lat.toFixed(3));
    cacheUrl.searchParams.set('lng', center.lng.toFixed(3));
  }
  const cacheKey = new Request(cacheUrl);
  if (cache) {
    try {
      const hit = await cache.match(cacheKey);
      if (hit) {
        trackSearch(city, country, 'cached', Date.now() - t0, '', locale);
        return NextResponse.json(await hit.json(), { headers: { 'X-Highlights-Cache': 'hit' } });
      }
    } catch (err) {
      console.warn('Highlight cache read failed:', err);
    }
  }

  const clientIp = req.headers.get('cf-connecting-ip');
  if (clientIp) {
    let limiter: RateLimiter | undefined;
    try {
      limiter = (getCloudflareContext().env as unknown as { HIGHLIGHTS_RATE_LIMIT?: RateLimiter }).HIGHLIGHTS_RATE_LIMIT;
    } catch {
      // The binding is unavailable under the plain Next.js local server.
    }
    if (!limiter) {
      console.error('Highlight rate limit binding is unavailable.');
      return NextResponse.json({ code: 'unavailable', error: 'Highlights are temporarily unavailable.' }, { status: 503 });
    }
    const { success } = await limiter.limit({ key: clientIp });
    if (!success) {
      return NextResponse.json({ code: 'rate_limited', error: 'Too many searches. Please try again in a minute.' }, { status: 429 });
    }
  }

  const place: ResolvedPlace | null = await resolvePlace(city, country, center, AbortSignal.timeout(6000))
    ?? (center ? { center, radius: 5000, boundary: null, countryCode: '', isArea: false, isCity: false } : null);
  const { candidates, radius } = place
    ? await fetchNearbyPlaces(city, place, locale, { categories: moreCategories, excludeNames })
    : { candidates: [], radius: 5000 };
  const grounded = candidates.length >= MIN_VERIFIED;
  if (!grounded) console.warn('No verified places, relying on the model:', JSON.stringify({ city, country, candidates: candidates.length }));

  let raw: unknown;
  try {
    raw = await generateCityHighlights(
      city,
      country,
      grounded ? candidates : [],
      locale,
      { categories: moreCategories, excludeNames },
    );
  } catch (err) {
    console.error('Claude API error:', err);
    trackSearch(city, country, 'error', Date.now() - t0, 'generation_failed', locale);
    return NextResponse.json({ code: 'generation_failed', error: 'Failed to generate highlights. Please try again.' }, { status: 500 });
  }

  let validated;
  try {
    validated = validateAndFilterHighlights(raw, {
      center: grounded && place?.isArea ? centralCandidate(candidates) : place?.center,
      // Verified places were already checked against the place and its surroundings.
      radius: grounded ? Infinity : radius,
      boundary: grounded ? null : place?.boundary,
      minimum: isMoreRequest ? 1 : grounded ? MIN_VERIFIED : MIN_UNVERIFIED,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    const tooFew = msg === 'TOO_FEW_VALID_HIGHLIGHTS';
    trackSearch(city, country, 'error', Date.now() - t0, `${tooFew ? 'too_few' : 'invalid_data'}:${candidates.length}_candidates`, locale);
    if (tooFew) {
      return NextResponse.json(
        { code: 'too_few', error: 'Could not generate reliable highlights for this city. Please try again or try a different city.' },
        { status: 422 }
      );
    }
    console.error('Validation error:', err);
    return NextResponse.json({ code: 'generation_failed', error: 'Highlight data validation failed. Please try again.' }, { status: 422 });
  }

  if (isMoreRequest) {
    validated.highlights = validated.highlights.filter((highlight) =>
      moreCategories.includes(highlight.category) &&
      !excludeNames.some((name) => name.toLowerCase() === highlight.name.toLowerCase())
    );
    if (validated.highlights.length === 0) {
      return NextResponse.json({ code: 'no_more', error: 'Could not find more places in those categories. Try another category.' }, { status: 422 });
    }
  }

  trackSearch(city, country, 'success', Date.now() - t0, grounded ? '' : 'unverified', locale);
  const result = { data: validated };
  if (cache) {
    try {
      await cache.put(cacheKey, new Response(JSON.stringify(result), {
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=604800' },
      }));
    } catch (err) {
      console.warn('Highlight cache write failed:', err);
    }
  }
  return NextResponse.json(result, { headers: { 'X-Highlights-Cache': cache ? 'miss' : 'unavailable' } });
}
