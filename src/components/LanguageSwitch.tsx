'use client';
import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { LOCALES, LOCALE_COOKIE, type Locale } from '@/lib/i18n';
import { useLocale } from './LocaleProvider';

const LABELS: Record<Locale, string> = { en: 'English', nl: 'Nederlands' };

export default function LanguageSwitch() {
  const { locale, t } = useLocale();
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function choose(next: Locale) {
    document.cookie = `${LOCALE_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    startTransition(() => router.refresh());
  }

  return (
    <div role="group" aria-label={t.language} className="absolute top-4 right-4 z-20 flex rounded-full p-1" style={{ background: 'rgba(15,23,42,0.8)', border: '1px solid rgba(34,211,238,0.2)' }}>
      {LOCALES.map((option) => (
        <button
          key={option}
          type="button"
          lang={option}
          aria-label={LABELS[option]}
          aria-pressed={option === locale}
          disabled={isPending}
          onClick={() => choose(option)}
          className="px-3 py-1.5 rounded-full text-xs font-bold uppercase"
          style={option === locale ? { background: '#22d3ee', color: '#020617' } : { color: '#94a3b8' }}
        >
          {option}
        </button>
      ))}
    </div>
  );
}
