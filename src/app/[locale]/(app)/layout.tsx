import type { ReactNode } from 'react';
import { setRequestLocale } from 'next-intl/server';
import { AppShell } from '@/components/layout/app-shell';
import type { LocaleRouteProps } from '@/lib/i18n/metadata';

/**
 * Everything inside the application shell.
 *
 * The group exists to draw a line the URL does not: `/de/needs` and
 * `/de/sign-in` are siblings in the address bar but not in the product. One is
 * a place you navigate around in; the other is a door.
 */
export default async function AppLayout({
  children,
  params,
}: LocaleRouteProps & { children: ReactNode }) {
  const { locale } = await params;
  setRequestLocale(locale);

  return <AppShell locale={locale}>{children}</AppShell>;
}
