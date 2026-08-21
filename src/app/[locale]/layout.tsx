import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { hasLocale, NextIntlClientProvider } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { ReactNode } from 'react';
import { THEME_INIT_SCRIPT } from '@/components/layout/theme-script';
import { InstallInvitation } from '@/components/pwa/install-invitation';
import { ServiceWorkerRegistrar } from '@/components/pwa/service-worker-registrar';
import { ToastProvider } from '@/components/ui/toast';
import { publicEnv } from '@/lib/env';
import type { LocaleRouteProps } from '@/lib/i18n/metadata';
import { routing } from '@/lib/i18n/routing';
import { NONCE_HEADER } from '@/lib/security/csp';
import '../globals.css';

/**
 * This is the root layout. There is deliberately no `src/app/layout.tsx`: every
 * URL in this product carries its language (`localePrefix: 'always'`), so the
 * locale segment is the outermost thing that exists and `<html lang>` can be
 * set correctly on the server for the very first byte.
 *
 * It holds the document and the providers, and nothing else. The application
 * shell lives one level down in the `(app)` route group, because the
 * authentication screens are a different kind of page: someone who is not
 * signed in yet should not be looking at navigation to places they cannot go.
 */

/** Pre-renders all three languages at build time. */
export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export const viewport: Viewport = {
  // Matches the page background in both themes so the browser chrome on
  // mobile does not sit on a colour the product never uses.
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#fbfaf8' },
    { media: '(prefers-color-scheme: dark)', color: '#1f1d1b' },
  ],
};

export async function generateMetadata({ params }: LocaleRouteProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'app' });

  return {
    metadataBase: new URL(publicEnv.NEXT_PUBLIC_SITE_URL),
    title: { default: `${t('name')} — ${t('tagline')}`, template: `%s · ${t('name')}` },
    description: t('description'),
    applicationName: t('name'),
    // Standalone mode: the installed app should look like an app, not like a
    // browser tab that lost its chrome.
    appleWebApp: { capable: true, title: t('name'), statusBarStyle: 'default' },
    manifest: '/manifest.webmanifest',
    icons: {
      icon: [{ url: '/favicon-32.png', sizes: '32x32', type: 'image/png' }],
      apple: [{ url: '/apple-touch-icon.png', sizes: '180x180' }],
    },
    openGraph: {
      type: 'website',
      siteName: t('name'),
      title: t('name'),
      description: t('description'),
      locale,
    },
    // Staging and preview deployments must never compete with production in
    // search results.
    robots:
      publicEnv.NEXT_PUBLIC_APP_ENV === 'production' ? undefined : { index: false, follow: false },
  };
}

export default async function LocaleLayout({
  children,
  params,
}: LocaleRouteProps & { children: ReactNode }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

  // Opts this subtree into static rendering; without it every page becomes
  // dynamic the moment it reads a translation.
  setRequestLocale(locale);

  const t = await getTranslations({ locale, namespace: 'common' });

  // The nonce the proxy minted for this response. Reading it makes every route
  // under this layout dynamic, which is the price of a CSP that constrains
  // inline scripts rather than allowing all of them — see lib/security/csp.
  const nonce = (await headers()).get(NONCE_HEADER) ?? undefined;

  return (
    // The theme attribute is written by the inline script below before React
    // sees the document, so the server and client markup differ by design.
    <html lang={locale} suppressHydrationWarning>
      <head>
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>
        <NextIntlClientProvider>
          <ToastProvider dismissLabel={t('dismiss')}>
            {children}
            <ServiceWorkerRegistrar />
            <InstallInvitation />
          </ToastProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
