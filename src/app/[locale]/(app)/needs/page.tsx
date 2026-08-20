import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { PageHeader } from '@/components/layout/page-header';
import { buttonClassName } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { HelpingHandIcon } from '@/components/ui/icons';
import { ShowMore } from '@/components/ui/show-more';
import { getSessionProfile } from '@/features/auth/session';
import { MatchList } from '@/features/matching/components/match-list';
import { listMatches } from '@/features/matching/queries';
import { NeedCard } from '@/features/needs/components/need-card';
import { NeedFilters } from '@/features/needs/components/need-filters';
import { listNeedsByAuthor, listOpenNeedsPage } from '@/features/needs/queries';
import { getProfileDetail } from '@/features/profiles/queries';
import { Link } from '@/lib/i18n/navigation';
import { pageMetadata, type LocaleRouteProps } from '@/lib/i18n/metadata';
import { filterQuery, hasActiveFilters, readNeedFilters } from '@/lib/validation/filters';

interface NeedsPageProps extends LocaleRouteProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: LocaleRouteProps): Promise<Metadata> {
  const { locale } = await params;
  return pageMetadata(locale, 'needs', { pathname: '/needs' });
}

/**
 * Open requests for help.
 *
 * Every Need here is read through `needs_public`, so an anonymous request
 * arrives with no author id at all — there is nothing for this page to
 * remember to hide.
 *
 * Filters and pagination are both URL state. That keeps the whole page a
 * Server Component and makes a filtered list a thing somebody can send to
 * somebody else: "the requests in Mainz that need French" is a link, which is
 * how a community organiser actually uses a page like this.
 */
export default async function NeedsPage({ params, searchParams }: NeedsPageProps) {
  const { locale } = await params;
  setRequestLocale(locale);

  const filters = readNeedFilters(await searchParams);
  const session = await getSessionProfile();

  const [page, mine, matches, profile, t, common] = await Promise.all([
    listOpenNeedsPage({ limit: 20, filters }),
    session ? listNeedsByAuthor(session.id) : Promise.resolve([]),
    // Signed out there is nobody to match, and nothing to ask the database.
    // Matching also reorders the unfiltered list, so it is hidden once the
    // reader has narrowed things themselves — two rankings on one page is one
    // too many, and theirs wins.
    session && !hasActiveFilters(filters) ? listMatches() : Promise.resolve([]),
    session ? getProfileDetail(session.id) : Promise.resolve(null),
    getTranslations({ locale, namespace: 'pages.needs' }),
    getTranslations({ locale, namespace: 'common' }),
  ]);

  const others = page.items.filter((need) => !session || need.authorId !== session.id);
  const filtered = hasActiveFilters(filters);

  return (
    <>
      <PageHeader
        title={t('title')}
        description={t('description')}
        action={
          <Link href="/needs/new" className={buttonClassName({ variant: 'primary' })}>
            {t('ask')}
          </Link>
        }
      />

      <div className="flex flex-col gap-6">
        {/*
          Above the full list, below your own requests. Matching reorders what
          is already on this page; putting it at the top would make it look
          like a separate, better feed.
        */}
        <MatchList locale={locale} matches={matches} />

        {mine.length > 0 && !filtered ? (
          <Card as="section">
            <h2 className="mb-4 text-base font-semibold">{t('yours')}</h2>
            <ul className="flex flex-col gap-4">
              {mine.map((need) => (
                <NeedCard key={need.id} need={need} showStatus />
              ))}
            </ul>
          </Card>
        ) : null}

        <NeedFilters
          locale={locale}
          filters={filters}
          languageOptions={profile?.languages ?? []}
        />

        {others.length === 0 ? (
          <EmptyState
            layout="page"
            icon={<HelpingHandIcon />}
            title={filtered ? t('noMatches.title') : t('empty.title')}
            description={filtered ? t('noMatches.description') : t('empty.description')}
            action={
              filtered ? (
                <Link href="/needs" className={buttonClassName({ variant: 'secondary' })}>
                  {t('noMatches.action')}
                </Link>
              ) : (
                <Link href="/needs/new" className={buttonClassName({ variant: 'primary' })}>
                  {t('ask')}
                </Link>
              )
            }
          />
        ) : (
          <section className="flex flex-col gap-4">
            <h2 className="text-base font-semibold">{t('open')}</h2>
            <ul className="flex flex-col gap-4">
              {others.map((need) => (
                <NeedCard key={need.id} need={need} />
              ))}
            </ul>

            <ShowMore
              href={
                page.nextCursor
                  ? `/needs${filterQuery(filters, { cursor: page.nextCursor })}`
                  : null
              }
              label={common('showMore')}
              startHref={filters.cursor ? `/needs${filterQuery(filters)}` : undefined}
              startLabel={common('backToStart')}
            />
          </section>
        )}
      </div>
    </>
  );
}
