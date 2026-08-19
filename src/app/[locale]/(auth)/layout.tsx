import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { LocaleSwitcher } from '@/components/layout/locale-switcher';
import { ThemeToggle } from '@/components/layout/theme-toggle';
import { Wordmark } from '@/components/layout/wordmark';
import type { LocaleRouteProps } from '@/lib/i18n/metadata';

/**
 * The authentication screens.
 *
 * No sidebar, no bottom bar, no create button — nothing that suggests places a
 * person cannot go yet. What does stay is the language switcher: someone who
 * landed here in the wrong language needs it more than anyone, and burying it
 * until after sign-up would be the one moment it is genuinely needed.
 */
export default async function AuthLayout({
  children,
  params,
}: LocaleRouteProps & { children: ReactNode }) {
  const { locale } = await params;
  setRequestLocale(locale);

  return <AuthFrame>{children}</AuthFrame>;
}

function AuthFrame({ children }: { children: ReactNode }) {
  const t = useTranslations('app');

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex items-center gap-3 px-4 py-4 sm:px-6">
        <Wordmark />
        <div className="ml-auto flex items-center gap-2">
          <LocaleSwitcher />
          <ThemeToggle />
        </div>
      </header>

      <main
        id="main"
        className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 pb-16 pt-4 sm:px-6"
      >
        {children}
      </main>

      <footer className="px-4 pb-8 text-center text-xs text-text-muted sm:px-6">
        {t('tagline')}
      </footer>
    </div>
  );
}
