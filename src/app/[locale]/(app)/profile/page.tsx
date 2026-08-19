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
import { getProfileDetail } from '@/features/profiles/queries';
import { ConsentQueue } from '@/features/impact/components/consent-queue';
import { ImpactCard } from '@/features/impact/components/impact-card';
import { RecognitionList } from '@/features/impact/components/recognition-list';
import {
  listImpactsByAuthor,
  listPendingBeneficiaryConsents,
  listPendingRecognitions,
  listRecognitionsFor,
} from '@/features/impact/queries';
import { Card } from '@/components/ui/card';
import { SubmitButton } from '@/components/forms/submit-button';
import { claimNominationsAction } from '@/features/communities/actions';
import { countPendingNominations } from '@/features/communities/queries';
import { Link } from '@/lib/i18n/navigation';
import { redirectTo } from '@/lib/i18n/redirect';
import type { LocaleRouteProps } from '@/lib/i18n/metadata';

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
export default async function ProfilePage({ params }: LocaleRouteProps) {
  const { locale } = await params;
  setRequestLocale(locale);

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

  const [profile, stories, recognitions, pendingRecognitions, pendingConsents, nominations, t, hero] =
    await Promise.all([
      getProfileDetail(session.id),
      listImpactsByAuthor(session.id),
      listRecognitionsFor(session.id),
      listPendingRecognitions(session.id),
      listPendingBeneficiaryConsents(session.id),
      countPendingNominations(),
      getTranslations({ locale, namespace: 'profile.sections' }),
      getTranslations({ locale, namespace: 'community.claim' }),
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

      <ProfileView
        profile={profile}
        isOwner
        stories={
          <Card as="section">
            <h2 className="mb-4 text-base font-semibold">{t('stories')}</h2>
            {stories.length === 0 ? (
              <p className="text-sm text-text-muted">{t('storiesEmptyOwn')}</p>
            ) : (
              <ul className="flex flex-col gap-4">
                {stories.map((impact) => (
                  <ImpactCard key={impact.id} impact={impact} showStatus />
                ))}
              </ul>
            )}
          </Card>
        }
        recognitions={
          <RecognitionList recognitions={recognitions} emptyHint={t('recognitionsEmptyOwn')} />
        }
      />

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
