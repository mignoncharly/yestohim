import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { PageHeader } from '@/components/layout/page-header';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { SearchIcon } from '@/components/ui/icons';
import { SearchForm } from '@/features/search/components/search-form';
import { hrefFor, search } from '@/features/search/queries';
import { Link } from '@/lib/i18n/navigation';
import { localeParamSchema } from '@/lib/validation/common';
import type { LocaleRouteProps } from '@/lib/i18n/metadata';

interface SearchPageProps extends LocaleRouteProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: LocaleRouteProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'search' });
  // Never indexed. A crawlable search page turns every query somebody has ever
  // run into a public URL, and the queries people run here are "Aufenthalt",
  // "Schulden", "Pflege".
  return { title: t('title'), robots: { index: false, follow: false } };
}

/**
 * Search results.
 *
 * Everything that makes this safe is in `search_everything()`, which runs
 * every branch under the reader's own policies. A story they may not read
 * produces nothing — not a title, not a snippet, not the knowledge that
 * something matched. That last part is why the query could not be written
 * here: a search index is the one surface where "found it but will not show
 * you" is itself a disclosure.
 *
 * Results are ranked by textual relevance and nothing else. No recency, no
 * reactions, no reach. A search that quietly prefers popular results is a
 * popularity ranking under another name, and this product does not have one of
 * those anywhere else either.
 */
export default async function SearchPage({ params, searchParams }: SearchPageProps) {
  const { locale } = await params;
  setRequestLocale(locale);

  const raw = (await searchParams).q;
  const query = (Array.isArray(raw) ? raw[0] : raw)?.slice(0, 200).trim() ?? '';

  const parsedLocale = localeParamSchema.safeParse(locale);
  const [hits, t, kinds] = await Promise.all([
    query ? search(query, parsedLocale.success ? parsedLocale.data : 'de') : Promise.resolve([]),
    getTranslations({ locale, namespace: 'search' }),
    getTranslations({ locale, namespace: 'search.kinds' }),
  ]);

  return (
    <>
      <PageHeader title={t('title')} description={t('description')} />

      <div className="flex flex-col gap-6">
        <SearchForm locale={locale} defaultValue={query} autoFocus={!query} />

        {!query ? (
          <p className="text-sm text-text-muted">{t('prompt')}</p>
        ) : hits.length === 0 ? (
          <EmptyState
            layout="page"
            icon={<SearchIcon />}
            title={t('empty.title', { query })}
            description={t('empty.description')}
          />
        ) : (
          <section className="flex flex-col gap-4">
            <h2 className="text-base font-semibold">{t('results', { count: hits.length })}</h2>

            <ul className="flex flex-col gap-3">
              {hits.map((hit) => (
                <Card as="li" key={`${hit.kind}-${hit.id}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="accent">{kinds(hit.kind)}</Badge>
                    {hit.city ? <Badge tone="neutral">{hit.city}</Badge> : null}
                  </div>

                  <h3 className="mt-2 text-base font-semibold">
                    <Link href={hrefFor(hit)} className="hover:underline">
                      {hit.title}
                    </Link>
                  </h3>

                  {hit.snippet ? (
                    <p className="mt-1 line-clamp-2 text-pretty text-sm text-text-muted">
                      {hit.snippet}
                    </p>
                  ) : null}
                </Card>
              ))}
            </ul>

            <p className="text-xs text-text-muted">{t('scopeNote')}</p>
          </section>
        )}
      </div>
    </>
  );
}
