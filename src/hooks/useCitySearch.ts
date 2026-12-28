'use client';
import { useState, useEffect, useRef, useCallback } from 'react';

export interface CitySuggestion {
  name: string;
  country: string;
  countryCode: string;
  region: string;
  lat: number;
  lng: number;
  key: string;
}

interface PhotonFeature {
  geometry: { coordinates: [number, number] };
  properties: {
    name?: string;
    country?: string;
    countrycode?: string;
    state?: string;
    county?: string;
  };
}

interface NominatimResult {
  name?: string;
  lat: string;
  lon: string;
  category?: string;
  type?: string;
  address?: { country?: string; country_code?: string; state?: string; county?: string; municipality?: string };
}

function toSuggestions(places: Omit<CitySuggestion, 'key'>[]): CitySuggestion[] {
  const seen = new Set<string>();
  return places.flatMap((place) => {
    if (!place.name || !place.country) return [];
    // Villages in one region can share a name, so the location is part of the identity.
    const key = `${place.name}|${place.country}|${place.region}|${place.lat.toFixed(1)}|${place.lng.toFixed(1)}`;
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ ...place, key }];
  });
}

export function useCitySearch(query: string) {
  const [suggestions, setSuggestions] = useState<CitySuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const run = useCallback(async (search: (signal: AbortSignal) => Promise<CitySuggestion[]>) => {
    // A newer search replaces both a running and a still-waiting one.
    clearTimeout(timerRef.current);
    abortRef.current?.abort();
    const abort = new AbortController();
    abortRef.current = abort;
    setLoading(true);
    let results: CitySuggestion[] = [];
    try {
      results = await search(abort.signal);
    } catch {
      // Network error — show no suggestions, so the wider search is offered.
    }
    if (abort.signal.aborted) return;
    setSuggestions(results);
    setLoading(false);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    timerRef.current = setTimeout(() => run(async (signal) => {
      const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(trimmed)}&limit=6&layer=city&layer=district&lang=en`;
      const res = await fetch(url, { signal });
      if (!res.ok) throw new Error('fetch failed');
      const json = await res.json() as { features?: PhotonFeature[] };
      return toSuggestions((json.features ?? []).map(({ geometry, properties: p }) => ({
        name: p.name ?? '',
        country: p.country ?? '',
        countryCode: p.countrycode ?? '',
        region: p.state ?? p.county ?? '',
        lat: geometry.coordinates[1],
        lng: geometry.coordinates[0],
      })));
    }), 320);

    return () => {
      clearTimeout(timerRef.current);
      abortRef.current?.abort();
    };
  }, [query, run]);

  /** Second geocoder that also knows islands and translated names. Only call this on
   *  an explicit user action: Nominatim's policy forbids search-as-you-type. */
  const searchWider = useCallback(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) return;
    run(async (signal) => {
      const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(trimmed)}&format=jsonv2&addressdetails=1&limit=8&accept-language=en`;
      const res = await fetch(url, { signal });
      if (!res.ok) throw new Error('fetch failed');
      const results = await res.json() as NominatimResult[];
      return toSuggestions(results
        .filter((r) => r.category === 'place' || (r.category === 'boundary' && r.type === 'administrative'))
        .map((r) => ({
          name: r.name ?? '',
          country: r.address?.country ?? '',
          countryCode: r.address?.country_code ?? '',
          region: r.address?.state ?? r.address?.county ?? '',
          lat: parseFloat(r.lat),
          lng: parseFloat(r.lon),
        })));
    });
  }, [query, run]);

  return { suggestions, loading, searchWider };
}
