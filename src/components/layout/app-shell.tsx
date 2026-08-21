import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { AppHeader } from './app-header';
import { BottomNav } from './bottom-nav';
import { ContextualPanel } from './contextual-panel';
import { LegalFooter } from './legal-footer';
import { SidebarNav } from './sidebar-nav';

/**
 * The application shell.
 *
 * Three genuinely different layouts, not one layout with things hidden:
 *
 *  - mobile  : content plus a bottom bar with the create action at the centre;
 *  - tablet  : an icon rail on the left, one content column;
 *  - desktop : sidebar with labels, content column, contextual panel.
 *
 * The shell is a Server Component. Only the pieces that genuinely need the
 * browser — the navigation's active state, the create sheet, the language and
 * theme controls — are client components, so a first paint does not wait on
 * hydration for the frame around the page.
 *
 * The header shows who is signed in, which reads a cookie and therefore makes
 * every route inside this shell dynamic. That is the right trade for an
 * application whose screens are personal anyway; the public, cacheable pages
 * of Phase 8 will render outside it.
 */
export function AppShell({ locale, children }: { locale: string; children: ReactNode }) {
  const t = useTranslations('app');

  return (
    <div className="flex min-h-dvh">
      <a
        href="#main"
        className="sr-only-focusable absolute left-4 top-4 z-50 rounded-control bg-surface-raised px-4 py-2 text-sm font-medium text-text-strong shadow-raised"
      >
        {t('skipToContent')}
      </a>

      <SidebarNav />

      <div className="flex min-w-0 flex-1 flex-col">
        <AppHeader locale={locale} />

        <div className="flex min-w-0 flex-1">
          <main
            id="main"
            // The bottom padding clears the mobile navigation bar; without it
            // the last card of every list sits underneath it.
            className="mx-auto w-full min-w-0 max-w-3xl flex-1 px-4 pb-28 pt-6 sm:px-6 md:pb-12 lg:px-8"
          >
            {children}

            {/* Two clicks to the operator from anywhere, which is what §5 DDG
                asks for. Inside the content column so it scrolls with the
                page rather than competing with it. */}
            <LegalFooter locale={locale} />
          </main>

          <ContextualPanel locale={locale} />
        </div>
      </div>

      <BottomNav />
    </div>
  );
}
