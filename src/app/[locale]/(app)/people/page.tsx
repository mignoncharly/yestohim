import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { PageHeader } from '@/components/layout/page-header';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { UsersIcon } from '@/components/ui/icons';
import { getSessionProfile } from '@/features/auth/session';
import { getActivePeoplePage } from '@/features/feed/queries';
import { getPublicAvatarUrl } from '@/features/profiles/avatar';
import { getProfileDetail } from '@/features/profiles/queries';
import { Link } from '@/lib/i18n/navigation';
import { pageMetadata, type LocaleRouteProps } from '@/lib/i18n/metadata';
import { readCursorParam } from '@/lib/pagination';
import { ShowMore } from '@/components/ui/show-more';

export async function generateMetadata({ params }: LocaleRouteProps): Promise<Metadata> {
  const { locale } = await params;
  return pageMetadata(locale, 'people', { pathname: '/people' });
}

/**
 * People.
 *
 * The last of the Phase 1 placeholders, and the one that outlived its excuse
 * by the longest: `/people/[id]` has been a complete profile since Phase 2 and
 * Discover has been running `getActivePeople()` since Phase 5, while this
 * route still rendered a card explaining what would eventually go here.
 *
 * What a directory of people must not become is the reason it took a phase to
 * decide. Any ordering here is a statement, and most of the obvious ones are
 * league tables: by number of stories, by recognitions received, by anything
 * cumulative. So the order is **who documented something most recently** —
 * which rewards nothing, changes constantly, and puts a person who wrote one
 * story yesterday above a person who wrote forty last year.
 *
 * There is no count on any card. Not stories, not recognitions, not
 * communities. A profile earns its place by being a person, and what they have
 * done is on their own page where the evidence is.
 */
interface PeoplePageProps extends LocaleRouteProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function PeoplePage({ params, searchParams }: PeoplePageProps) {
  const { locale } = await params;
  setRequestLocale(locale);

  const cursor = readCursorParam(await searchParams);

  const session = await getSessionProfile();
  const viewer = session ? await getProfileDetail(session.id) : null;

  const [page, t, common] = await Promise.all([
    getActivePeoplePage({ limit: 24, cursor }),
    getTranslations({ locale, namespace: 'pages.people' }),
    getTranslations({ locale, namespace: 'common' }),
  ]);

  // Their own card would be the first thing they see and the least useful.
  const others = page.items.filter((person) => person.id !== session?.id);
  const place = viewer?.city ?? viewer?.region ?? null;

  return (
    <>
      <PageHeader title={t('title')} description={t('description')} />

      {others.length === 0 ? (
        <EmptyState
          layout="page"
          icon={<UsersIcon />}
          title={t('empty.title')}
          description={t('empty.description')}
        />
      ) : (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-text-muted">{t('ordering')}</p>

          <ul className="grid gap-3 sm:grid-cols-2">
            {others.map((person) => (
              <Card as="li" key={person.id}>
                <Link href={`/people/${person.id}`} className="flex items-start gap-3">
                  <Avatar
                    src={getPublicAvatarUrl(person.avatar_path)}
                    name={person.display_name}
                    fallbackLabel={t('someone')}
                    size="md"
                  />
                  <div className="min-w-0">
                    <p className="font-medium text-text-strong">
                      {person.display_name ?? t('someone')}
                    </p>
                    {person.mission ? (
                      <p className="mt-1 line-clamp-2 text-sm text-text-muted">{person.mission}</p>
                    ) : null}
                    {person.city ? (
                      <Badge
                        tone={
                          place && person.city.toLowerCase() === place.toLowerCase()
                            ? 'accent'
                            : 'neutral'
                        }
                        className="mt-2"
                      >
                        {person.city}
                      </Badge>
                    ) : null}
                  </div>
                </Link>
              </Card>
            ))}
          </ul>

          <ShowMore
            href={page.nextCursor ? `/people?cursor=${encodeURIComponent(page.nextCursor)}` : null}
            label={common('showMore')}
            startHref={cursor ? '/people' : undefined}
            startLabel={common('backToStart')}
          />
        </div>
      )}
    </>
  );
}
