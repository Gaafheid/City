'use client';
import { useState, useEffect } from 'react';
import { getCachedHighlights, setCachedHighlights } from '@/lib/storage';
import { MESSAGES, type ErrorCode, type Locale } from '@/lib/i18n';
import type { CityHighlights, HighlightCategory } from '@/types';

interface UseHighlightsResult {
  data: CityHighlights | null;
  loading: boolean;
  error: ErrorCode | null;
  loadingMore: boolean;
  moreError: ErrorCode | null;
  loadMore: (categories: HighlightCategory[]) => Promise<boolean>;
}

class RequestError extends Error {
  constructor(readonly code: ErrorCode) { super(code); }
}

async function requestError(res: Response): Promise<RequestError> {
  const json = await res.json().catch(() => ({}));
  return new RequestError(json.code in MESSAGES.en.errors ? json.code : 'unknown');
}

export function useHighlights(
  city: string,
  country: string,
  locale: Locale,
  center?: { lat: number; lng: number }
): UseHighlightsResult {
  const [data, setData] = useState<CityHighlights | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<ErrorCode | null>(null);

  useEffect(() => {
    if (!city) return;

    const cached = getCachedHighlights({ city, country, locale, center });
    if (cached) {
      setData(cached);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    let cancelled = false;
    let controller: AbortController | null = null;

    async function fetchHighlights(): Promise<void> {
      try {
        for (let attempt = 0; attempt < 2; attempt++) {
          controller = new AbortController();
          const timer = setTimeout(() => controller?.abort(), 60000);
          let res: Response;
          try {
            res = await fetch('/api/highlights', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ city, country, locale, lat: center?.lat, lng: center?.lng }),
              signal: controller.signal,
            });
          } finally {
            clearTimeout(timer);
          }

          if (!res.ok) {
            if (res.status === 422 && attempt === 0) continue;
            throw await requestError(res);
          }

          const json = await res.json();
          if (!cancelled) {
            setData(json.data);
            setCachedHighlights({ city, country, locale, center }, json.data);
          }
          return;
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof RequestError ? err.code
            : err instanceof Error && err.name === 'AbortError' ? 'timeout' : 'unknown');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    fetchHighlights();
    return () => { cancelled = true; controller?.abort(); };
  }, [city, country, locale, center?.lat, center?.lng]);

  async function loadMore(categories: HighlightCategory[]): Promise<boolean> {
    if (!data || loadingMore || categories.length === 0 || categories.length > 2) return false;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const res = await fetch('/api/highlights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          city,
          country,
          locale,
          lat: center?.lat,
          lng: center?.lng,
          more: true,
          categories,
          excludeNames: data.highlights.map((highlight) => highlight.name),
        }),
      });
      if (!res.ok) throw await requestError(res);
      const json = await res.json();

      const incoming = json.data as CityHighlights;
      const existingNames = new Set(data.highlights.map((highlight) => highlight.name.toLowerCase()));
      const additions = incoming.highlights.filter((highlight) => !existingNames.has(highlight.name.toLowerCase()));
      const merged = { ...data, highlights: [...data.highlights, ...additions], generatedAt: Date.now() };
      setData(merged);
      setCachedHighlights({ city, country, locale, center }, merged);
      return additions.length > 0;
    } catch (err) {
      setMoreError(err instanceof RequestError ? err.code : 'unknown');
      return false;
    } finally {
      setLoadingMore(false);
    }
  }

  return { data, loading, error, loadingMore, moreError, loadMore };
}
