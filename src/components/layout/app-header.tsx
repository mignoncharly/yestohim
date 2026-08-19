import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils/cn';
import { AccountMenu } from './account-menu';
import { LocaleSwitcher } from './locale-switcher';
import { ThemeToggle } from './theme-toggle';
import { Wordmark } from './wordmark';

/**
 * The top bar.
 *
 * It carries almost nothing on purpose: language, appearance, and who you are.
 * Search and notifications arrive with the phases that give them something to
 * point at, and until then the bar stays empty rather than showing controls
 * that do nothing.
 *
 * The wordmark is mobile-only — on md and up the sidebar already carries it,
 * and repeating it would push the content column down for no reason.
 */
export function AppHeader({ locale }: { locale: string }) {
  const t = useTranslations('header');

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

      <div
        role="group"
        aria-label={t('actionsLabel')}
        className="ml-auto flex items-center gap-2"
      >
        <LocaleSwitcher />
        <ThemeToggle />
        <AccountMenu locale={locale} />
      </div>
    </header>
  );
}
