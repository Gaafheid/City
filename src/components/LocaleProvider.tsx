'use client';
import { createContext, useContext, type ReactNode } from 'react';
import { DEFAULT_LOCALE, MESSAGES, type Locale } from '@/lib/i18n';

const LocaleContext = createContext<Locale>(DEFAULT_LOCALE);

export default function LocaleProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  return <LocaleContext value={locale}>{children}</LocaleContext>;
}

export function useLocale() {
  const locale = useContext(LocaleContext);
  return { locale, t: MESSAGES[locale] };
}
