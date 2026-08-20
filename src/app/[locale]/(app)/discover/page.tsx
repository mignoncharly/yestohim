import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { PageHeader } from '@/components/layout/page-header';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { getSessionProfile } from '@/features/auth/session';
import { FeedItemCard } from '@/features/feed/components/feed-item-card';
import { getActivePeople, getFeedByEventType, getNeedsNear } from '@/features/feed/queries';
import { getProfileDetail } from '@/features/profiles/queries';
import { listCommunitiesNear } from '@/features/communities/queries';
import { buttonClassName } from '@/components/ui/button';
import { NeedCard } from '@/features/needs/components/need-card';
import { getPublicAvatarUrl } from '@/features/profiles/avatar';
import { Link } from '@/lib/i18n/navigation';
import { pageMetadata, type LocaleRouteProps } from '@/lib/i18n/metadata';
import type { NeedSummary } from '@/features/needs/queries';

export async function generateMetadata({ params }: LocaleRouteProps): Promise<Metadata> {
  const { locale } = await params;
  return pageMetadata(locale, 'discover', { pathname: '/discover' });
}

/**
 * Discover.
 *
 * The roadmap's six sections, in its order, and that order is an argument:
 * requests near you come before people, people before ideas, and nothing on
 * this page is "trending". Every section answers "who around here could use
 * something, or has done something worth copying" — none of them answers
 * "what is getting attention".
 *
 * Local means city or region, because city or region is all the product
 * stores. There is no distance anywhere on this page and there will not be
 * one until there is a coordinate to compute it from.
 */
export default async function DiscoverPage({ params }: LocaleRouteProps) {
  const { locale } = await params;
  setRequestLocale(locale);

  const session = await getSessionProfile();
  const profile = session ? await getProfileDetail(session.id) : null;

  const [nearby, replicable, spreading, people, communities, recognitions, t] =
    await Promise.all([
      getNeedsNear(profile?.city ?? null, profile?.region ?? null, { limit: 6 }),
      getFeedByEventType(['need.resolved'], { limit: 6 }),
      getFeedByEventType(['impact.replicated'], { limit: 6 }),
      getActivePeople({ limit: 6 }),
      listCommunitiesNear(profile?.city ?? null, profile?.region ?? null, { limit: 6 }),
      // Invisible Heroes, read from the one surface where it is safe to read
      // it. A nomination is invisible until the person it names arrives and
      // agrees, so what belongs here is not the queue of nominations — it is
      // the recognitions people have already consented to publish.
      getFeedByEventType(['recognition.created'], { limit: 4 }),
      getTranslations({ locale, namespace: 'discover' }),
    ]);

  const place = profile?.city ?? profile?.region ?? null;

  return (
    <>
      <PageHeader title={t('title')} description={t('description')} />

      <div className="flex flex-col gap-8">
        <Section
          title={place ? t('needsNear', { place }) : t('needsNearNoPlace')}
          hint={place ? t('needsNearHint') : t('setLocationHint')}
          empty={t('nothingHere')}
          isEmpty={nearby.length === 0}
        >
          <ul className="flex flex-col gap-4">
            {nearby.map((need) => (
              <NeedCard
                key={need.id as string}
                need={toNeedSummary(need as unknown as Record<string, unknown>)}
              />
            ))}
          </ul>
        </Section>

        <Section
          title={t('peopleCreatingImpact')}
          hint={t('peopleHint')}
          empty={t('nothingHere')}
          isEmpty={people.length === 0}
        >
          <ul className="grid gap-3 sm:grid-cols-2">
            {people.map((person) => (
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
                      <Badge tone="neutral" className="mt-2">
                        {person.city}
                      </Badge>
                    ) : null}
                  </div>
                </Link>
              </Card>
            ))}
          </ul>
        </Section>

        <Section
          title={t('worthReplicating')}
          hint={t('worthReplicatingHint')}
          empty={t('nothingHere')}
          isEmpty={replicable.length === 0}
        >
          <ul className="flex flex-col gap-4">
            {replicable.map((item) => (
              <FeedItemCard key={item.eventId} item={item} />
            ))}
          </ul>
        </Section>

        <Section
          title={t('spreadingNow')}
          hint={t('spreadingNowHint')}
          empty={t('nothingHere')}
          isEmpty={spreading.length === 0}
        >
          <ul className="flex flex-col gap-4">
            {spreading.map((item) => (
              <FeedItemCard key={item.eventId} item={item} />
            ))}
          </ul>
        </Section>

        {/* The last two sections. Both said "arrives in the next phase, with
            communities" for the three phases after communities arrived. */}
        <Section
          title={place ? t('communitiesNearPlace', { place }) : t('communitiesNear')}
          hint={place ? t('communitiesNearHint') : t('setLocationHint')}
          empty={t('nothingHere')}
          isEmpty={communities.length === 0}
        >
          <ul className="grid gap-3 sm:grid-cols-2">
            {communities.map((community) => (
              <Card as="li" key={community.id}>
                <Link href={`/communities/${community.slug}`} className="block">
                  <p className="font-medium text-text-strong">{community.name}</p>
                  {community.description ? (
                    <p className="mt-1 line-clamp-2 text-sm text-text-muted">
                      {community.description}
                    </p>
                  ) : null}
                  {community.city ? (
                    <Badge tone="neutral" className="mt-2">
                      {community.city}
                    </Badge>
                  ) : null}
                </Link>
              </Card>
            ))}
          </ul>
        </Section>

        <Section
          title={t('invisibleHeroes')}
          hint={t('invisibleHeroesHint')}
          empty={t('invisibleHeroesEmpty')}
          isEmpty={recognitions.length === 0}
        >
          <ul className="flex flex-col gap-4">
            {recognitions.map((item) => (
              <FeedItemCard key={item.eventId} item={item} />
            ))}
          </ul>
        </Section>

        {/* The route into it, for a reader who has just been shown what other
            people wrote about somebody. This is the mechanism that keeps the
            platform from rewarding only the people who write about themselves. */}
        <Card as="section" tone="accent">
          <h2 className="text-base font-semibold">{t('nominate.title')}</h2>
          <p className="mt-1 text-pretty text-sm text-text-muted">{t('nominate.body')}</p>
          <Link
            href="/heroes"
            className={buttonClassName({ variant: 'secondary', size: 'sm', className: 'mt-4' })}
          >
            {t('nominate.action')}
          </Link>
        </Card>
      </div>
    </>
  );
}

function Section({
  title,
  hint,
  empty,
  isEmpty,
  children,
}: {
  title: string;
  hint: string;
  empty: string;
  isEmpty: boolean;
  children: ReactNode;
}) {
  return (
    <section>
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="mb-4 mt-1 text-sm text-text-muted">{hint}</p>
      {isEmpty ? <p className="text-sm text-text-muted">{empty}</p> : children}
    </section>
  );
}

/**
 * `needs_near` returns raw view rows; the card wants the camelCase shape.
 *
 * `author_id` is already masked by `needs_public` for an anonymous request, so
 * this mapping cannot reintroduce an identity it never received.
 */
function toNeedSummary(row: Record<string, unknown>): NeedSummary {
  const record = row as Record<string, unknown>;
  return {
    id: record.id as string,
    authorId: (record.author_id as string | null) ?? null,
    authorName: null,
    authorAvatarPath: null,
    title: record.title as string,
    description: record.description as string,
    categorySlug: null,
    communityId: (record.community_id as string | null) ?? null,
    audience: record.audience as NeedSummary['audience'],
    urgency: record.urgency as NeedSummary['urgency'],
    isRemote: record.is_remote as boolean,
    city: (record.city as string | null) ?? null,
    region: (record.region as string | null) ?? null,
    countryCode: (record.country_code as string | null) ?? null,
    languageCodes: (record.language_codes as string[] | null) ?? [],
    visibility: record.visibility as NeedSummary['visibility'],
    isAnonymous: record.is_anonymous as boolean,
    status: record.status as NeedSummary['status'],
    resolvedImpactId: (record.resolved_impact_id as string | null) ?? null,
    createdAt: record.created_at as string,
  };
}
