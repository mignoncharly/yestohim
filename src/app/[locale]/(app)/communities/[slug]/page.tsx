import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { PageHeader } from '@/components/layout/page-header';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { SubmitButton } from '@/components/forms/submit-button';
import { PrivacyIndicator } from '@/components/ui/privacy-indicator';
import { TrustStatePill } from '@/components/ui/status-pill';
import { getSessionProfile } from '@/features/auth/session';
import { CommunityImpactPanel } from '@/features/communities/components/community-impact';
import {
  joinCommunityAction,
  leaveCommunityAction,
  moderateMembershipAction,
} from '@/features/communities/actions';
import {
  getCommunityBySlug,
  getCommunityContent,
  getCommunityImpact,
  getMyMembership,
  listCommunityMembers,
} from '@/features/communities/queries';
import { getPublicAvatarUrl } from '@/features/profiles/avatar';
import { ReportDialog } from '@/features/safety/components/report-dialog';
import { absoluteUrl } from '@/lib/env';
import { routing } from '@/lib/i18n/routing';
import { Link } from '@/lib/i18n/navigation';

interface CommunityPageProps {
  params: Promise<{ locale: string; slug: string }>;
}

export async function generateMetadata({ params }: CommunityPageProps): Promise<Metadata> {
  const { locale, slug } = await params;
  const community = await getCommunityBySlug(slug);
  if (!community) return {};

  const t = await getTranslations({ locale, namespace: 'community' });

  const isPublic = community.visibility === 'public';

  return {
    title: community.name,
    description: community.description ?? t('shareDescription'),
    /*
     * Indexing, decided rather than deferred.
     *
     * `sitemap.ts` has been submitting every public, active community to
     * crawlers with three language alternates while this returned `noindex`
     * unconditionally — a contradiction that told search engines to fetch a
     * page and then throw it away. Phase 16 resolves it in favour of indexing,
     * because a public community is a public thing: it is how a newcomer to a
     * city finds the people already there, which is the discovery path the
     * product is for.
     *
     * A non-public community is a different matter entirely, and the policies
     * already return nothing for one — so this is belt and braces on a page a
     * crawler cannot read anyway. Member lists are invisible from outside
     * regardless of this header.
     */
    robots: isPublic ? undefined : { index: false, follow: false },
    alternates: isPublic
      ? {
          canonical: absoluteUrl(`/${locale}/communities/${slug}`),
          languages: Object.fromEntries(
            routing.locales.map((code) => [
              code,
              absoluteUrl(`/${code}/communities/${slug}`),
            ]),
          ),
        }
      : undefined,
  };
}

/**
 * One community.
 *
 * The roadmap's seven sections: About, Members, Needs, Impact Stories,
 * Initiatives, Upcoming activities, Impact. The last two belong to phases that
 * do not exist yet and say so rather than showing an empty box.
 *
 * What a visitor sees is decided by the policies, not here: a private community
 * returns nothing at all, its member list is invisible from outside, and the
 * impact figures count only what this reader is allowed to see.
 */
export default async function CommunityPage({ params }: CommunityPageProps) {
  const { locale, slug } = await params;
  setRequestLocale(locale);

  const community = await getCommunityBySlug(slug);
  if (!community) notFound();

  const viewer = await getSessionProfile();

  const [membership, impact, members, content, t, typeLabels] = await Promise.all([
    getMyMembership(community.id, viewer?.id ?? null),
    getCommunityImpact(community.id),
    listCommunityMembers(community.id),
    getCommunityContent(community.id),
    getTranslations({ locale, namespace: 'community' }),
    getTranslations({ locale, namespace: 'taxonomy.communityType' }),
  ]);

  const isMember = membership?.state === 'active';
  const isModerator = isMember && (membership.role === 'moderator' || membership.role === 'admin');
  const pending = isModerator
    ? await listCommunityMembers(community.id, { states: ['pending'] })
    : [];

  const location = [community.city, community.region, community.countryCode]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="flex flex-col gap-6">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="accent">{typeLabels(community.communityType)}</Badge>
          {location ? <Badge tone="neutral">{location}</Badge> : null}
          {community.visibility !== 'public' ? (
            <PrivacyIndicator visibility={community.visibility} />
          ) : null}
        </div>

        <PageHeader
          className="mt-3"
          title={community.name}
          description={community.description ?? undefined}
          action={
            viewer ? (
              <MembershipControl
                locale={locale}
                communityId={community.id}
                slug={community.slug}
                joinPolicy={community.joinPolicy}
                state={membership?.state ?? null}
                labels={{
                  join: t('join'),
                  requestToJoin: t('requestToJoin'),
                  leave: t('leave'),
                  pending: t('pendingApproval'),
                  inviteOnly: t('inviteOnly'),
                  working: t('working'),
                }}
              />
            ) : undefined
          }
        />
      </div>

      {/* Impact — the figures, with a route back to the people behind them. */}
      <CommunityImpactPanel impact={impact} />

      {/* Needs — first, because an open request is the most time-sensitive
          thing a community can show. */}
      <Card as="section">
        <h2 className="mb-3 text-base font-semibold">{t('sections.needs')}</h2>
        {content.needs.length === 0 ? (
          <p className="text-sm text-text-muted">{t('sections.needsEmpty')}</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {content.needs.map((need) => (
              <li key={need.id}>
                <Link
                  href={`/needs/${need.id}`}
                  className="font-medium text-accent-text hover:underline"
                >
                  {need.title}
                </Link>
                <p className="mt-1 line-clamp-2 text-sm text-text-muted">{need.description}</p>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* Impact Stories — the human stories the figures above are about. */}
      <Card as="section">
        <h2 className="mb-3 text-base font-semibold">{t('sections.stories')}</h2>
        {content.impacts.length === 0 ? (
          <p className="text-sm text-text-muted">{t('sections.storiesEmpty')}</p>
        ) : (
          <ul className="flex flex-col gap-4">
            {content.impacts.map((story) => (
              <li key={story.id}>
                <TrustStatePill state={story.trust_state} />
                <Link
                  href={`/impact/${story.id}`}
                  className="mt-2 block font-medium text-accent-text hover:underline"
                >
                  {story.title}
                </Link>
                <p className="mt-1 line-clamp-2 text-sm text-text-muted">{story.story}</p>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* Members — visible to members only, which the policy already enforces. */}
      <Card as="section">
        <h2 className="mb-3 text-base font-semibold">{t('sections.members')}</h2>
        {members.length === 0 ? (
          <p className="text-sm text-text-muted">{t('sections.membersHidden')}</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {members.map((member) => (
              <li key={member.profileId} className="flex items-center gap-3">
                <Avatar
                  src={getPublicAvatarUrl(member.avatarPath)}
                  name={member.displayName}
                  fallbackLabel={t('someone')}
                  size="sm"
                />
                <div className="min-w-0">
                  <Link
                    href={`/people/${member.profileId}`}
                    className="block truncate text-sm font-medium hover:underline"
                  >
                    {member.displayName ?? t('someone')}
                  </Link>
                  {member.role !== 'member' ? (
                    <Badge tone="neutral">{t(`roles.${member.role}`)}</Badge>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {isModerator && pending.length > 0 ? (
        <Card as="section" tone="accent">
          <h2 className="mb-3 text-base font-semibold">{t('sections.requests')}</h2>
          <ul className="flex flex-col gap-3">
            {pending.map((person) => (
              <li key={person.profileId} className="flex flex-wrap items-center gap-3">
                <Avatar
                  src={getPublicAvatarUrl(person.avatarPath)}
                  name={person.displayName}
                  fallbackLabel={t('someone')}
                  size="sm"
                />
                <span className="min-w-0 flex-1 truncate text-sm">
                  {person.displayName ?? t('someone')}
                </span>
                <ModerationButton
                  locale={locale}
                  communityId={community.id}
                  slug={community.slug}
                  profileId={person.profileId}
                  action="approve"
                  label={t('approve')}
                  pendingLabel={t('working')}
                  variant="growth"
                />
                <ModerationButton
                  locale={locale}
                  communityId={community.id}
                  slug={community.slug}
                  profileId={person.profileId}
                  action="remove"
                  label={t('decline')}
                  pendingLabel={t('working')}
                  variant="secondary"
                />
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {/* The two sections whose features belong to later phases. */}
      <Card as="section">
        <h2 className="text-base font-semibold">{t('sections.initiatives')}</h2>
        <p className="mt-1 text-sm text-text-muted">{t('sections.initiativesPending')}</p>
      </Card>
      <Card as="section">
        <h2 className="text-base font-semibold">{t('sections.activities')}</h2>
        <p className="mt-1 text-sm text-text-muted">{t('sections.activitiesPending')}</p>
      </Card>

      {/* A community name and description are public free text written by one
          person about a group of people. Somewhere to say so. */}
      {viewer ? (
        <div className="flex justify-center border-t border-border-subtle pt-6">
          <ReportDialog locale={locale} entityType="community" entityId={community.id} />
        </div>
      ) : null}
    </div>
  );
}

function MembershipControl({
  locale,
  communityId,
  slug,
  joinPolicy,
  state,
  labels,
}: {
  locale: string;
  communityId: string;
  slug: string;
  joinPolicy: string;
  state: string | null;
  labels: Record<string, string>;
}) {
  if (state === 'active') {
    return (
      <form action={leaveCommunityAction}>
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="communityId" value={communityId} />
        <input type="hidden" name="slug" value={slug} />
        <SubmitButton variant="secondary" size="sm" pendingLabel={labels.working!}>
          {labels.leave!}
        </SubmitButton>
      </form>
    );
  }

  if (state === 'pending') {
    return <Badge tone="warning">{labels.pending!}</Badge>;
  }

  if (joinPolicy === 'invite') {
    return <Badge tone="neutral">{labels.inviteOnly!}</Badge>;
  }

  return (
    <form action={joinCommunityAction}>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="communityId" value={communityId} />
      <input type="hidden" name="slug" value={slug} />
      <SubmitButton size="sm" pendingLabel={labels.working!}>
        {joinPolicy === 'open' ? labels.join! : labels.requestToJoin!}
      </SubmitButton>
    </form>
  );
}

function ModerationButton({
  locale,
  communityId,
  slug,
  profileId,
  action,
  label,
  pendingLabel,
  variant,
}: {
  locale: string;
  communityId: string;
  slug: string;
  profileId: string;
  action: string;
  label: string;
  pendingLabel: string;
  variant: 'growth' | 'secondary';
}) {
  return (
    <form action={moderateMembershipAction}>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="communityId" value={communityId} />
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="profileId" value={profileId} />
      <input type="hidden" name="action" value={action} />
      <SubmitButton variant={variant} size="sm" pendingLabel={pendingLabel}>
        {label}
      </SubmitButton>
    </form>
  );
}
