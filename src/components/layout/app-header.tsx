import { getTranslations } from 'next-intl/server';
import { SearchIcon } from '@/components/ui/icons';
import { SearchForm } from '@/features/search/components/search-form';
import { Link } from '@/lib/i18n/navigation';
import { cn } from '@/lib/utils/cn';
import { AccountMenu } from './account-menu';
import { LocaleSwitcher } from './locale-switcher';
import { ThemeToggle } from './theme-toggle';
import { Wordmark } from './wordmark';

/**
 * The top bar.
 *
 * It carries almost nothing on purpose: search, language, appearance, and who
 * you are. The comment here used to say search would arrive "with the phase
 * that gives it something to point at"; that was Phase 18, and this is it.
 *
 * The box itself is only drawn from `sm` upwards. On a phone the header is
 * fourteen accessible pixels of vertical space shared with a wordmark and
 * three controls, and a text input in that row is a text input nobody can hit
 * — so small screens get an icon that goes to `/search`, where the field has
 * the whole page and is focused on arrival.
 *
 * The wordmark is mobile-only — on md and up the sidebar already carries it,
 * and repeating it would push the content column down for no reason.
 */
export async function AppHeader({ locale }: { locale: string }) {
  const t = await getTranslations({ locale, namespace: 'header' });
  const search = await getTranslations({ locale, namespace: 'search' });

  return (
    <header
      className={cn(
        'sticky top-0 z-30 flex min-h-14 items-center gap-3 px-4 md:px-6 lg:px-8',
        'border-b border-border-subtle bg-surface-page/85 backdrop-blur',
        'pt-[env(safe-area-inset-top)]',
      )}
    >
      <div className="md:hidden">
        <Wordmark />
      </div>

      <SearchForm locale={locale} className="hidden min-w-0 max-w-sm flex-1 sm:block" />

      <div
        role="group"
        aria-label={t('actionsLabel')}
        className="ml-auto flex items-center gap-2"
      >
        <Link
          href="/search"
          aria-label={search('label')}
          className={cn(
            'flex size-9 items-center justify-center rounded-full sm:hidden',
            'text-text-muted transition-colors hover:text-text-strong',
          )}
        >
          <SearchIcon className="size-5" />
        </Link>

        <LocaleSwitcher />
        <ThemeToggle />
        <AccountMenu locale={locale} />
      </div>
    </header>
  );
}
