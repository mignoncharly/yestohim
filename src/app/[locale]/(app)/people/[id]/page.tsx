import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { getSessionProfile } from '@/features/auth/session';
import { ProfileView } from '@/features/profiles/components/profile-view';
import { ProfileCommunities } from '@/features/profiles/components/profile-communities';
import { RippleView } from '@/features/ripple/components/ripple-view';
import { listMembershipsOf } from '@/features/communities/queries';
import { getProfileDetail } from '@/features/profiles/queries';
import { ImpactCard } from '@/features/impact/components/impact-card';
import { RecognitionList } from '@/features/impact/components/recognition-list';
import { listImpactsByAuthorPage, listRecognitionsFor } from '@/features/impact/queries';
import { Card } from '@/components/ui/card';
import { SafetyControls } from '@/features/safety/components/safety-controls';
import { ConnectionControl } from '@/features/connections/components/connection-control';
import { getConnectionStatus } from '@/features/connections/queries';
import { TrustSignals } from '@/features/safety/components/trust-signals';
import { hasMuted, listTrustSignals } from '@/features/safety/queries';
import { FootprintPanel } from '@/features/footprint/components/footprint-panel';
import { getFootprint, getPersonRipple } from '@/features/footprint/queries';
import { uuidSchema } from '@/lib/validation/common';
import { readCursorParam } from '@/lib/pagination';
import { ShowMore } from '@/components/ui/show-more';

interface PersonPageProps {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/**
 * Someone else's profile.
 *
 * Whether this page exists at all is decided by Row Level Security: the query
 * runs as the viewer, and a profile they may not see simply does not come
 * back. A hidden profile and a nonexistent one are therefore indistinguishable
 * from the outside, which is the point — "this account exists but you cannot
 * see it" is itself information about a person who chose not to be seen.
 */
export async function generateMetadata({ params }: PersonPageProps): Promise<Metadata> {
  const { locale, id } = await params;
  const parsed = uuidSchema.safeParse(id);
  if (!parsed.success) return {};

  const profile = await getProfileDetail(parsed.data);
  if (!profile) return {};

  const t = await getTranslations({ locale, namespace: 'profile' });

  return {
    title: profile.displayName ?? t('anonymousName'),
    description: profile.mission ?? undefined,
    // Public profiles are still people, not landing pages. Indexing them is a
    // Phase 8 decision made together with the rest of the public surface.
    robots: { index: false, follow: false },
  };
}

export default async function PersonPage({ params, searchParams }: PersonPageProps) {
  const { locale, id } = await params;
  setRequestLocale(locale);

  const cursor = readCursorParam(await searchParams);

  const parsed = uuidSchema.safeParse(id);
  if (!parsed.success) notFound();

  const [
    profile,
    viewer,
    stories,
    recognitions,
    signals,
    footprint,
    muted,
    connectionStatus,
    communities,
    personRipple,
    t,
    common,
  ] = await Promise.all([
    getProfileDetail(parsed.data),
    getSessionProfile(),
    listImpactsByAuthorPage(parsed.data, { limit: 10, cursor }),
    listRecognitionsFor(parsed.data),
    listTrustSignals(parsed.data),
    getFootprint(parsed.data),
    hasMuted(parsed.data),
    getConnectionStatus(parsed.data),
    listMembershipsOf(parsed.data),
    getPersonRipple(parsed.data),
    getTranslations({ locale, namespace: 'profile.sections' }),
    getTranslations({ locale, namespace: 'common' }),
  ]);

  if (!profile) notFound();

  // Reaching your own profile through /people/<your id> is not an error, but
  // the owner's view is the better one.
  const isOwner = viewer?.id === profile.id;

  return (
    <div className="flex flex-col gap-6">
      {/* Evidence-based labels, above the stories they were derived from. */}
      <TrustSignals signals={signals} />

      {/* Five dimensions, counted from what this reader may see — which is why
          two people can legitimately see different numbers here, and why the
          figures cannot be collected into a ranking. */}
      <FootprintPanel locale={locale} entries={footprint} />

    <ProfileView
      profile={profile}
      isOwner={isOwner}
      stories={
        stories.items.length === 0 ? undefined : (
          <Card as="section">
            <h2 className="mb-4 text-base font-semibold">{t('stories')}</h2>
            <ul className="flex flex-col gap-4">
              {stories.items.map((impact) => (
                <ImpactCard key={impact.id} impact={impact} />
              ))}
            </ul>

            <ShowMore
              href={
                stories.nextCursor
                  ? `/people/${profile.id}?cursor=${encodeURIComponent(stories.nextCursor)}`
                  : null
              }
              label={common('showMore')}
              startHref={cursor ? `/people/${profile.id}` : undefined}
              startLabel={common('backToStart')}
            />
          </Card>
        )
      }
      recognitions={
        recognitions.length === 0 ? undefined : <RecognitionList recognitions={recognitions} />
      }
      communities={<ProfileCommunities communities={communities} isOwner={isOwner} />}
      ripple={
        personRipple ? (
          <RippleView
            figures={{
              directPeople: personRipple.directPeople,
              inspiredPeople: personRipple.inspiredPeople,
              replicatedInitiatives: personRipple.replicatedInitiatives,
              indirectPeople: personRipple.indirectPeople,
              // Not part of a person's ripple: chain depth is a property of one
              // story's lineage, and the deepest chain somebody happens to sit
              // in is not a fact about them.
              chainDepth: 0,
            }}
            title={t('ripple')}
            intro={t('rippleHint')}
            nothingYet={t('rippleEmpty')}
          />
        ) : null
      }
    />

      {/* Above the safety controls and visually separate from them, because
          "we know each other" and "this person is a problem" are opposite
          statements and should not read as one row of options.

          It renders nothing at all unless the two have been through something
          together — there is no greyed-out version and nothing to request. */}
      {viewer && !isOwner ? (
        <div className="border-t border-border-subtle pt-6">
          <ConnectionControl
            locale={locale}
            profileId={profile.id}
            status={connectionStatus}
          />
        </div>
      ) : null}

      {/* Quiet, and at the bottom. A report or block control competing for
          attention with the profile teaches people to reach for it. */}
      {viewer && !isOwner ? (
        <div className="border-t border-border-subtle pt-6">
          <SafetyControls locale={locale} profileId={profile.id} isMuted={muted} />
        </div>
      ) : null}
    </div>
  );
}
