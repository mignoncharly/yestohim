import type { ReactNode } from 'react';
import { setRequestLocale } from 'next-intl/server';
import { LocaleSwitcher } from '@/components/layout/locale-switcher';
import { ThemeToggle } from '@/components/layout/theme-toggle';
import { Wordmark } from '@/components/layout/wordmark';
import type { LocaleRouteProps } from '@/lib/i18n/metadata';

/**
 * Onboarding sits between the door and the product, and its frame says so: a
 * little wider than the auth screens, still without navigation.
 *
 * Withholding the navigation is not about locking anyone in — it is that the
 * destinations behind it are empty until these questions are answered, and
 * offering them first would be an invitation to a blank page.
 */
export default async function OnboardingLayout({
  children,
  params,
}: LocaleRouteProps & { children: ReactNode }) {
  const { locale } = await params;
  setRequestLocale(locale);

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex items-center gap-3 px-4 py-4 sm:px-6">
        <Wordmark />
        <div className="ml-auto flex items-center gap-2">
          <LocaleSwitcher />
          <ThemeToggle />
        </div>
      </header>

      <main id="main" className="mx-auto w-full max-w-2xl flex-1 px-4 pb-16 pt-4 sm:px-6">
        {children}
      </main>
    </div>
  );
}
