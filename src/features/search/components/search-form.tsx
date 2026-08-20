import { getTranslations } from 'next-intl/server';
import { SearchIcon } from '@/components/ui/icons';
import { cn } from '@/lib/utils/cn';

/**
 * The search box.
 *
 * A plain `GET` form: no state, no debounce, no request per keystroke. That is
 * partly restraint about a search index over private content — a query is only
 * ever run because somebody decided to run it — and partly that a result page
 * with a URL is a result page you can send to somebody.
 *
 * It needs no JavaScript at all, which matters more here than on most screens:
 * this is the control a person reaches for when they cannot find something,
 * and that is the worst moment for it to be waiting on hydration.
 */
export async function SearchForm({
  locale,
  defaultValue,
  className,
  autoFocus = false,
}: {
  locale: string;
  defaultValue?: string;
  className?: string;
  autoFocus?: boolean;
}) {
  const t = await getTranslations({ locale, namespace: 'search' });

  return (
    <form action={`/${locale}/search`} role="search" className={cn('relative', className)}>
      <label htmlFor="search-q" className="sr-only">
        {t('label')}
      </label>

      <SearchIcon
        aria-hidden
        className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-muted"
      />

      <input
        id="search-q"
        name="q"
        type="search"
        defaultValue={defaultValue}
        placeholder={t('placeholder')}
        autoComplete="off"
        // Only on /search, where the reader arrived specifically to type
        // something. Never in the header, where it would steal the caret from
        // whatever page they were reading.
        autoFocus={autoFocus}
        className={cn(
          'w-full rounded-full border border-border-strong bg-surface-raised',
          'py-2 pl-9 pr-4 text-sm text-text-default placeholder:text-text-muted',
          'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2',
          'focus-visible:outline-focus-ring',
        )}
      />
    </form>
  );
}
