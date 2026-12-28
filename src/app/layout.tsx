import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import Script from 'next/script';
import { cookies, headers } from 'next/headers';
import './globals.css';
import SWRegister from '@/components/SWRegister';
import LocaleProvider from '@/components/LocaleProvider';
import { LOCALE_COOKIE, MESSAGES, pickLocale } from '@/lib/i18n';

async function requestLocale() {
  return pickLocale((await cookies()).get(LOCALE_COOKIE)?.value, (await headers()).get('accept-language'));
}

export async function generateMetadata(): Promise<Metadata> {
  const { metaTitle: title, metaDescription: description } = MESSAGES[await requestLocale()];
  return {
    metadataBase: new URL('https://viewthetown.com'),
    title: { default: title, template: '%s | View the Town' },
    description,
    alternates: { canonical: '/' },
    robots: { index: true, follow: true },
    openGraph: {
      type: 'website',
      url: 'https://viewthetown.com',
      siteName: 'View the Town',
      title,
      description,
    },
    twitter: { card: 'summary', title, description },
    appleWebApp: {
      capable: true,
      statusBarStyle: 'black-translucent',
      title: 'View the Town',
    },
    other: {
      'apple-touch-icon': '/icons/apple-touch-icon.png',
    },
  };
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: '#020617',
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const locale = await requestLocale();
  return (
    <html lang={locale} className="h-full">
      <head>
        <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
        <Script
          src="https://www.googletagmanager.com/gtag/js?id=G-9HGYH8F5KL"
          strategy="afterInteractive"
        />
        <Script id="google-analytics" strategy="afterInteractive">
          {`window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());
gtag('config', 'G-9HGYH8F5KL');`}
        </Script>
      </head>
      <body className="h-full antialiased">
        <SWRegister />
        <LocaleProvider locale={locale}>{children}</LocaleProvider>
      </body>
    </html>
  );
}
