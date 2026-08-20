import type { ReactNode } from 'react';
import { setRequestLocale } from 'next-intl/server';
import { AppShell } from '@/components/layout/app-shell';
import { getSessionProfile } from '@/features/auth/session';
import { hasBetaAccess } from '@/lib/access';
import { redirectTo } from '@/lib/i18n/redirect';
import type { LocaleRouteProps } from '@/lib/i18n/metadata';

/**
 * Everything inside the application shell.
 *
 * The group exists to draw a line the URL does not: `/de/needs` and
 * `/de/sign-in` are siblings in the address bar but not in the product. One is
 * a place you navigate around in; the other is a door.
 *
 * The closed-beta gate lives here rather than in each page's `requireProfile`,
 * and the reason is a test that failed: browsing pages do not call
 * `requireProfile` at all, because public Impact Stories are readable signed
 * out on purpose. A gate spread across the guards that happen to exist is a
 * gate with holes in it. One layout wraps every route in the product, so this
 * is the only place it cannot be forgotten.
 *
 * It gates accounts, not visitors. Somebody signed out still reads a public
 * story — that is Phase 8's whole point, and a beta does not change who a
 * published story was published to.
 */
export default async function AppLayout({
  children,
  params,
}: LocaleRouteProps & { children: ReactNode }) {
  const { locale } = await params;
  setRequestLocale(locale);

  const session = await getSessionProfile();
  if (session && !(await hasBetaAccess())) redirectTo(locale, '/waiting-list');

  return <AppShell locale={locale}>{children}</AppShell>;
}
