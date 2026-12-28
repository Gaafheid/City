import type { Coordinates, HighlightCategory } from '@/types';
import type { Locale } from './i18n';
import { haversineDistanceMeters, pointInBoundary, type ResolvedPlace } from './geo';

export interface PlaceCandidate {
  name: string;
  coordinates: Coordinates;
  /** OpenStreetMap type, such as "museum", when known. */
  kind?: string;
}

interface SourcedPlace extends PlaceCandidate {
  wikidata?: string;
  /** Combined length of its Wikipedia articles: a rough measure of how notable it is. */
  notability?: number;
}

const USER_AGENT = 'ViewTheTown/1.0 (https://viewthetown.com)';
const WIKIPEDIA_MAX_RADIUS_METERS = 10000;
const NEARBY_RADIUS_METERS = 10000;
const MIN_CANDIDATES = 5;
// Below this, Wikipedia alone gives too little choice, so OpenStreetMap is added.
const ENOUGH_CANDIDATES = 12;
const MAX_CANDIDATES = 50;
// Nominatim's usage policy allows one request per second.
const NOMINATIM_INTERVAL_MS = 1000;

const WIKIPEDIA_LANGUAGES: Record<string, string> = {
  nl: 'nl', be: 'nl', de: 'de', at: 'de', ch: 'de', fr: 'fr', lu: 'fr', it: 'it', es: 'es', pt: 'pt', br: 'pt',
  dk: 'da', se: 'sv', no: 'no', fi: 'fi', is: 'is', pl: 'pl', cz: 'cs', sk: 'sk', hu: 'hu', ro: 'ro', bg: 'bg',
  gr: 'el', hr: 'hr', si: 'sl', rs: 'sr', ee: 'et', lv: 'lv', lt: 'lt', ua: 'uk', tr: 'tr', il: 'he', jp: 'ja',
  kr: 'ko', cn: 'zh', tw: 'zh', id: 'id', vn: 'vi', th: 'th', mx: 'es', ar: 'es', cl: 'es', co: 'es', pe: 'es',
};

// Nominatim search phrases per highlight category.
const OSM_PHRASES: Record<HighlightCategory, string> = {
  monument: 'monument', museum: 'museum', church: 'church', viewpoint: 'viewpoint', market: 'marketplace',
  park: 'park', restaurant: 'restaurant', neighbourhood: 'neighbourhood', other: 'attraction',
};
const DEFAULT_OSM_CATEGORIES: HighlightCategory[] = ['museum', 'other', 'church', 'viewpoint'];

export function isTransportInfrastructure(name: string): boolean {
  return /\b(?:railway|train|bus|metro|tram) station\b|\b(?:airport|motorway|highway|treinstation|busstation|metrostation|luchthaven|vliegveld|snelweg|bahnhof|flughafen)\b|\bcentra(?:al|l) station\b|^station /i.test(name);
}

async function fetchWikipediaPlaces(language: string, center: Coordinates, radius: number): Promise<SourcedPlace[]> {
  try {
    const url = new URL(`https://${language}.wikipedia.org/w/api.php`);
    url.search = new URLSearchParams({
      action: 'query',
      generator: 'geosearch',
      ggscoord: `${center.lat}|${center.lng}`,
      ggsradius: String(Math.round(Math.min(radius, WIKIPEDIA_MAX_RADIUS_METERS))),
      // Results come nearest first, so a city centre needs many to reach its main sights.
      ggslimit: '500',
      prop: 'coordinates|pageprops|info',
      ppprop: 'wikibase_item',
      colimit: 'max',
      format: 'json',
      formatversion: '2',
    }).toString();
    const res = await fetch(url, { signal: AbortSignal.timeout(5000), headers: { 'User-Agent': USER_AGENT } });
    if (!res.ok) {
      console.warn(`Wikipedia (${language}) lookup failed:`, res.status);
      return [];
    }
    const json = await res.json() as {
      query?: { pages?: Array<{ title: string; length?: number; coordinates?: Array<{ lat: number; lon: number }>; pageprops?: { wikibase_item?: string } }> };
    };
    return (json.query?.pages ?? []).flatMap((page) => {
      const point = page.coordinates?.[0];
      if (!point || !Number.isFinite(point.lat) || !Number.isFinite(point.lon)) return [];
      return [{ name: page.title, coordinates: { lat: point.lat, lng: point.lon }, wikidata: page.pageprops?.wikibase_item, notability: page.length }];
    });
  } catch (err) {
    console.warn(`Wikipedia (${language}) lookup failed:`, err);
    return [];
  }
}

async function fetchOsmPlaces(
  center: Coordinates, radius: number, categories: HighlightCategory[], locale: Locale,
): Promise<SourcedPlace[]> {
  const dLat = radius / 111195;
  const dLng = dLat / Math.max(0.05, Math.cos((center.lat * Math.PI) / 180));
  const viewbox = [center.lng - dLng, center.lat + dLat, center.lng + dLng, center.lat - dLat].join(',');
  const places: SourcedPlace[] = [];

  for (const category of categories) {
    // Also spaces the first request from the place lookup that came before it.
    await new Promise((resolve) => setTimeout(resolve, NOMINATIM_INTERVAL_MS));
    try {
      const url = new URL('https://nominatim.openstreetmap.org/search');
      url.search = new URLSearchParams({
        q: OSM_PHRASES[category], format: 'jsonv2', limit: '30', bounded: '1', viewbox,
        extratags: '1', 'accept-language': locale,
      }).toString();
      const res = await fetch(url, { signal: AbortSignal.timeout(4000), headers: { 'User-Agent': USER_AGENT } });
      if (!res.ok) {
        console.warn('OpenStreetMap sights lookup failed:', res.status);
        break;
      }
      const results = await res.json() as Array<{
        name?: string; lat: string; lon: string; type?: string; extratags?: { wikidata?: string } | null;
      }>;
      for (const result of results) {
        if (!result.name) continue;
        places.push({
          name: result.name,
          coordinates: { lat: parseFloat(result.lat), lng: parseFloat(result.lon) },
          kind: result.type,
          wikidata: result.extratags?.wikidata,
        });
      }
    } catch (err) {
      console.warn('OpenStreetMap sights lookup failed:', err);
      break;
    }
  }
  return places;
}

/** Merge sources in order of preference: the first one to name a place wins. */
export function mergePlaces(sources: SourcedPlace[][], excludeNames: string[]): SourcedPlace[] {
  const excluded = new Set(excludeNames.map((name) => name.toLowerCase()));
  const byName = new Map<string, SourcedPlace>();
  const byWikidata = new Map<string, SourcedPlace>();
  for (const place of sources.flat()) {
    const name = place.name.toLowerCase();
    const known = (place.wikidata && byWikidata.get(place.wikidata)) || byName.get(name);
    if (known) {
      known.kind ??= place.kind;
      known.notability = (known.notability ?? 0) + (place.notability ?? 0);
      // Remember this name too, so other entries for the same place also merge.
      if (!byName.has(name)) byName.set(name, known);
      if (excluded.has(name)) excluded.add(known.name.toLowerCase());
      continue;
    }
    const entry = { ...place };
    byName.set(name, entry);
    if (entry.wikidata) byWikidata.set(entry.wikidata, entry);
  }
  return [...new Set(byName.values())].filter((place) =>
    !excluded.has(place.name.toLowerCase()) && !isTransportInfrastructure(place.name));
}

/** Choose candidates, widening the search only when the place itself has too few. */
function selectCandidates(places: SourcedPlace[], place: ResolvedPlace): { candidates: SourcedPlace[]; radius: number } {
  const { boundary, center, radius } = place;
  const within = (limit: number, inside: boolean) => places.filter((candidate) =>
    haversineDistanceMeters(center, candidate.coordinates) <= limit &&
    (!inside || !boundary || pointInBoundary(candidate.coordinates.lng, candidate.coordinates.lat, boundary)));

  const own = within(radius, true);
  if (own.length >= MIN_CANDIDATES || place.isArea || place.isCity) return { candidates: own, radius };
  const around = within(radius, false);
  if (around.length >= MIN_CANDIDATES) return { candidates: around, radius };
  return { candidates: within(NEARBY_RADIUS_METERS, false), radius: NEARBY_RADIUS_METERS };
}

export async function fetchNearbyPlaces(
  city: string,
  place: ResolvedPlace,
  locale: Locale,
  options: { categories?: HighlightCategory[]; excludeNames?: string[] } = {},
): Promise<{ candidates: PlaceCandidate[]; radius: number }> {
  // Small places may borrow sights from just outside, so look further from the start.
  const searchRadius = place.isArea || place.isCity ? place.radius : NEARBY_RADIUS_METERS;
  const languages = [...new Set([locale, 'en', WIKIPEDIA_LANGUAGES[place.countryCode] ?? 'en'])];
  const excludeNames = [city, ...(options.excludeNames ?? [])];

  const sources = await Promise.all(languages.map((language) => fetchWikipediaPlaces(language, place.center, searchRadius)));
  let selection = selectCandidates(mergePlaces(sources, excludeNames), place);

  if (options.categories?.length || selection.candidates.length < ENOUGH_CANDIDATES) {
    const categories = options.categories?.length ? options.categories : DEFAULT_OSM_CATEGORIES;
    sources.push(await fetchOsmPlaces(place.center, searchRadius, categories, locale));
    selection = selectCandidates(mergePlaces(sources, excludeNames), place);
  }

  // Requested categories come from OpenStreetMap, so those must survive the cut.
  const priority = (candidate: SourcedPlace) => (options.categories?.length && candidate.kind ? 0 : 1);
  return {
    radius: selection.radius,
    candidates: selection.candidates
      .sort((a, b) => priority(a) - priority(b) || (b.notability ?? 0) - (a.notability ?? 0))
      .slice(0, MAX_CANDIDATES)
      .map(({ name, coordinates, kind }) => ({ name, coordinates, ...(kind && { kind }) })),
  };
}

/** The candidate nearest to the middle of all candidates: a centre that is a real place. */
export function centralCandidate(candidates: PlaceCandidate[]): Coordinates {
  const mean = {
    lat: candidates.reduce((sum, { coordinates }) => sum + coordinates.lat, 0) / candidates.length,
    lng: candidates.reduce((sum, { coordinates }) => sum + coordinates.lng, 0) / candidates.length,
  };
  return candidates.reduce((best, candidate) =>
    haversineDistanceMeters(mean, candidate.coordinates) < haversineDistanceMeters(mean, best.coordinates) ? candidate : best).coordinates;
}
