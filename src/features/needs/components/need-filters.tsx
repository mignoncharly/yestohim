import { getTranslations } from 'next-intl/server';
import { Card } from '@/components/ui/card';
import { Link } from '@/lib/i18n/navigation';
import { buttonClassName } from '@/components/ui/button';
import {
  filterQuery,
  hasActiveFilters,
  type ResolvedNeedFilters,
} from '@/lib/validation/filters';
import {
  IMPACT_CATEGORY_SLUGS,
  NEED_URGENCIES,
  type ImpactCategorySlug,
} from '@/lib/validation/enums';
import { cn } from '@/lib/utils/cn';

/**
 * Filtering the list of requests.
 *
 * The form has collected category, place, language, urgency and remote since
 * Phase 4; the list offered no way to filter by any of them, which made five
 * of the fields people fill in decoration.
 *
 * Links rather than a form, and therefore no JavaScript at all: every state of
 * this control is a URL, so a filtered list can be sent to somebody, bookmarked
 * by a community organiser, or returned to next week. A `<select>` with an
 * onChange handler would be less code and would lose all three.
 *
 * Each chip toggles: clicking the active one removes it. A filter you cannot
 * see how to undo is a trap, and the alternative — a "clear" button somewhere
 * else on the page — is one more thing to find.
 *
 * Place and language are not offered as chips. There are two hundred cities
 * and a hundred languages, and a chip row that long is a wall; they arrive
 * through the URL and show here as removable chips once set. A proper picker
 * belongs with search, not with a filter bar.
 */
export async function NeedFilters({
  locale,
  filters,
  languageOptions,
}: {
  locale: string;
  filters: ResolvedNeedFilters;
  /** Languages the reader can actually help in, from their own profile. */
  languageOptions: readonly string[];
}) {
  const [t, categories, urgencies] = await Promise.all([
    getTranslations({ locale, namespace: 'need.filters' }),
    getTranslations({ locale, namespace: 'taxonomy.impactCategory' }),
    getTranslations({ locale, namespace: 'taxonomy.needUrgency' }),
  ]);

  const active = hasActiveFilters(filters);

  return (
    <Card as="section" aria-labelledby="need-filters-heading">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="need-filters-heading" className="text-base font-semibold">
          {t('title')}
        </h2>
        {active ? (
          <Link href="/needs" className={buttonClassName({ variant: 'quiet', size: 'sm' })}>
            {t('clear')}
          </Link>
        ) : null}
      </div>

      <div className="mt-4 flex flex-col gap-4">
        <FilterRow label={t('urgency')}>
          {NEED_URGENCIES.map((urgency) => (
            <Chip
              key={urgency}
              label={urgencies(urgency)}
              selected={filters.urgency === urgency}
              href={`/needs${filterQuery(filters, {
                urgency: filters.urgency === urgency ? undefined : urgency,
              })}`}
            />
          ))}
        </FilterRow>

        <FilterRow label={t('where')}>
          <Chip
            label={t('remoteOnly')}
            selected={filters.remote === true}
            href={`/needs${filterQuery(filters, {
              remote: filters.remote === true ? undefined : 'yes',
            })}`}
          />
          <Chip
            label={t('inPerson')}
            selected={filters.remote === false}
            href={`/needs${filterQuery(filters, {
              remote: filters.remote === false ? undefined : 'no',
            })}`}
          />
          {filters.city ? (
            <Chip
              label={filters.city}
              selected
              href={`/needs${filterQuery(filters, { city: undefined })}`}
            />
          ) : null}
          {filters.region ? (
            <Chip
              label={filters.region}
              selected
              href={`/needs${filterQuery(filters, { region: undefined })}`}
            />
          ) : null}
        </FilterRow>

        {languageOptions.length > 0 ? (
          <FilterRow label={t('language')}>
            {languageOptions.map((code) => (
              <Chip
                key={code}
                label={code.toUpperCase()}
                selected={filters.language === code}
                href={`/needs${filterQuery(filters, {
                  language: filters.language === code ? undefined : code,
                })}`}
              />
            ))}
          </FilterRow>
        ) : null}

        <FilterRow label={t('category')}>
          {IMPACT_CATEGORY_SLUGS.map((slug: ImpactCategorySlug) => (
            <Chip
              key={slug}
              label={categories(slug)}
              selected={filters.category === slug}
              href={`/needs${filterQuery(filters, {
                category: filters.category === slug ? undefined : slug,
              })}`}
            />
          ))}
        </FilterRow>
      </div>
    </Card>
  );
}

function FilterRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-xs font-medium uppercase tracking-wide text-text-muted">{label}</p>
      <ul className="mt-2 flex flex-wrap gap-2">{children}</ul>
    </div>
  );
}

function Chip({
  label,
  selected,
  href,
}: {
  label: string;
  selected: boolean;
  href: string;
}) {
  return (
    <li>
      <Link
        href={href}
        /*
         * `aria-current`, not `aria-pressed`. These are links that navigate to
         * a filtered URL, not toggle buttons, and `aria-pressed` on an anchor
         * is invalid ARIA — axe rates it critical, and a screen reader is
         * entitled to ignore it entirely. `aria-current` says the thing that
         * is actually true: this is the view you are looking at.
         */
        aria-current={selected ? true : undefined}
        className={cn(
          'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm',
          'transition-colors duration-150 ease-gentle',
          selected
            ? 'border-accent bg-accent-subtle font-medium text-accent-text'
            : 'border-border-strong text-text-default hover:border-text-muted',
        )}
      >
        {label}
      </Link>
    </li>
  );
}
