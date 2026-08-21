import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { useTranslations } from 'next-intl';
import { buttonClassName } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { UserIcon } from '@/components/ui/icons';
import { PageHeader } from '@/components/layout/page-header';
import { SignOutButton } from '@/features/auth/components/sign-out-button';
import { getSessionProfile } from '@/features/auth/session';
import { ProfileView } from '@/features/profiles/components/profile-view';
import { ProfileCommunities } from '@/features/profiles/components/profile-communities';
import { ConnectionsSection } from '@/features/connections/components/connections-section';
import {
  listMyConnections,
  listPendingAcknowledgements,
} from '@/features/connections/queries';
import { RippleView } from '@/features/ripple/components/ripple-view';
import { getProfileDetail } from '@/features/profiles/queries';
import { ConsentQueue } from '@/features/impact/components/consent-queue';
import { ImpactCard } from '@/features/impact/components/impact-card';
import { RecognitionList } from '@/features/impact/components/recognition-list';
import {
  listImpactsByAuthorPage,
  listPendingBeneficiaryConsents,
  listPendingRecognitions,
  listRecognitionsFor,
} from '@/features/impact/queries';
import { Card } from '@/components/ui/card';
import { SubmitButton } from '@/components/forms/submit-button';
import { claimNominationsAction } from '@/features/communities/actions';
import { countPendingNominations, listMembershipsOf } from '@/features/communities/queries';
import { FootprintPanel } from '@/features/footprint/components/footprint-panel';
import { getFootprint, getPersonRipple } from '@/features/footprint/queries';
import { isStaff } from '@/lib/access';
import { Link } from '@/lib/i18n/navigation';
import { redirectTo } from '@/lib/i18n/redirect';
import type { LocaleRouteProps } from '@/lib/i18n/metadata';
import { readCursorParam } from '@/lib/pagination';
import { ShowMore } from '@/components/ui/show-more';

export async function generateMetadata({ params }: LocaleRouteProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'pages.profile' });
  return { title: t('title'), description: t('description'), robots: { index: false } };
}

/**
 * Your own profile.
 *
 * Reachable while signed out, because the shell is: someone who lands here
 * without an account is shown the door rather than redirected away from a page
 * they explicitly asked for.
 */
interface ProfilePageProps extends LocaleRouteProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function ProfilePage({ params, searchParams }: ProfilePageProps) {
  const { locale } = await params;
  setRequestLocale(locale);

  const cursor = readCursorParam(await searchParams);

  const session = await getSessionProfile();

  if (!session) {
    return <SignedOutProfile />;
  }

  if (session.status !== 'active') {
    redirectTo(locale, '/account-deactivated');
  }

  if (!session.onboardingCompletedAt) {
    redirectTo(locale, '/onboarding');
  }

  const [
    profile,
    stories,
    recognitions,
    pendingRecognitions,
    pendingConsents,
    nominations,
    t,
    hero,
    footprint,
    tYear,
    staff,
    admin,
    tStaff,
    tMetrics,
    tSettings,
    communities,
    personRipple,
    common,
    connections,
    pendingAcknowledgements,
  ] = await Promise.all([
    getProfileDetail(session.id),
    listImpactsByAuthorPage(session.id, { limit: 10, cursor }),
    listRecognitionsFor(session.id),
    listPendingRecognitions(session.id),
    listPendingBeneficiaryConsents(session.id),
    countPendingNominations(),
    getTranslations({ locale, namespace: 'profile.sections' }),
    getTranslations({ locale, namespace: 'community.claim' }),
    getFootprint(session.id),
    getTranslations({ locale, namespace: 'year' }),
    isStaff('moderator'),
    isStaff('admin'),
    getTranslations({ locale, namespace: 'staff' }),
    getTranslations({ locale, namespace: 'metrics' }),
    getTranslations({ locale, namespace: 'profile.settings' }),
    listMembershipsOf(session.id),
    getPersonRipple(session.id),
    getTranslations({ locale, namespace: 'common' }),
    listMyConnections(),
    listPendingAcknowledgements(),
  ]);

  if (!profile) {
    return <SignedOutProfile />;
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Somebody wrote something about you before you had an account. The
          claim only links it to you — it lands in the consent queue below,
          still invisible to everyone, and is yours to refuse. */}
      {nominations > 0 ? (
        <Card as="section" tone="accent">
          <h2 className="text-base font-semibold">{hero('title')}</h2>
          <p className="mt-1 text-sm text-text-muted">{hero('body')}</p>
          <form action={claimNominationsAction} className="mt-4">
            <input type="hidden" name="locale" value={locale} />
            <SubmitButton pendingLabel={hero('pending')}>{hero('action')}</SubmitButton>
          </form>
        </Card>
      ) : null}

      {/* Above the profile: things other people wrote that name you and are
          waiting on your answer. Nothing here is visible to anyone else yet. */}
      <ConsentQueue
        locale={locale}
        recognitions={pendingRecognitions}
        beneficiaryConsents={pendingConsents}
      />

      {/* Your own footprint, without the "counted from what you can see"
          note — telling somebody that about their own work is confusing, and
          on their own profile the reader and the subject are the same. */}
      <FootprintPanel locale={locale} entries={footprint} showReaderNote={false} />

      <ProfileView
        profile={profile}
        isOwner
        stories={
          <Card as="section">
            <h2 className="mb-4 text-base font-semibold">{t('stories')}</h2>
            {stories.items.length === 0 ? (
              <p className="text-sm text-text-muted">{t('storiesEmptyOwn')}</p>
            ) : (
              <div className="flex flex-col gap-4">
                <ul className="flex flex-col gap-4">
                  {stories.items.map((impact) => (
                    <ImpactCard key={impact.id} impact={impact} showStatus />
                  ))}
                </ul>

                <ShowMore
                  href={
                    stories.nextCursor
                      ? `/profile?cursor=${encodeURIComponent(stories.nextCursor)}`
                      : null
                  }
                  label={common('showMore')}
                  startHref={cursor ? '/profile' : undefined}
                  startLabel={common('backToStart')}
                />
              </div>
            )}
          </Card>
        }
        recognitions={
          <RecognitionList recognitions={recognitions} emptyHint={t('recognitionsEmptyOwn')} />
        }
        communities={<ProfileCommunities communities={communities} isOwner={true} />}
        connections={
          <ConnectionsSection
            locale={locale}
            connections={connections}
            pending={pendingAcknowledgements}
          />
        }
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

      {/* Your Year of Impact. Reachable from your own profile and nowhere
          else, because there is no version of it about somebody else. */}
      <div className="flex justify-center border-t border-border-subtle pt-6">
        <Link href="/year" className={buttonClassName({ variant: 'secondary', size: 'sm' })}>
          {tYear('title', { year: new Date().getFullYear() })}
        </Link>
      </div>

      {/* The way into the moderation queue, for the handful of people who have
          one. Deliberately here and not in the navigation: moderating is
          something a person does occasionally, not a place they live. */}
      {staff ? (
        <div className="flex flex-wrap justify-center gap-3 border-t border-border-subtle pt-6">
          <Link href="/staff" className={buttonClassName({ variant: 'secondary', size: 'sm' })}>
            {tStaff('title')}
          </Link>
          {admin ? (
            <Link
              href="/staff/metrics"
              className={buttonClassName({ variant: 'quiet', size: 'sm' })}
            >
              {tMetrics('title')}
            </Link>
          ) : null}
        </div>
      ) : null}

      {/* Settings. Three destinations that had no way in at all before Phase
          16 — including the one that holds the age attestation, without which
          nothing an account writes can be published publicly. A setting nobody
          can navigate to is a setting that does not exist. */}
      <nav
        aria-label={tSettings('title')}
        className="flex flex-wrap justify-center gap-3 border-t border-border-subtle pt-6"
      >
        <Link
          href="/settings/privacy"
          className={buttonClassName({ variant: 'quiet', size: 'sm' })}
        >
          {tSettings('privacy')}
        </Link>
        <Link
          href="/settings/safety"
          className={buttonClassName({ variant: 'quiet', size: 'sm' })}
        >
          {tSettings('safety')}
        </Link>
        <Link
          href="/notifications/preferences"
          className={buttonClassName({ variant: 'quiet', size: 'sm' })}
        >
          {tSettings('notifications')}
        </Link>
      </nav>

      <div className="flex justify-center border-t border-border-subtle pt-6">
        <SignOutButton locale={locale} variant="quiet" />
      </div>
    </div>
  );
}

function SignedOutProfile() {
  const t = useTranslations('pages.profile');
  const auth = useTranslations('auth');

  return (
    <>
      <PageHeader title={t('title')} description={t('description')} />
      <EmptyState
        layout="page"
        icon={<UserIcon />}
        title={t('signedOut.title')}
        description={t('signedOut.description')}
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Link href="/sign-in" className={buttonClassName({ variant: 'primary' })}>
              {auth('signIn.submit')}
            </Link>
            <Link href="/sign-up" className={buttonClassName({ variant: 'secondary' })}>
              {auth('signUp.submit')}
            </Link>
          </div>
        }
      />
    </>
  );
}
