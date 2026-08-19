import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { useTranslations } from 'next-intl';
import { AuthCard } from '@/features/auth/components/auth-card';
import { SignOutButton } from '@/features/auth/components/sign-out-button';
import { getSessionProfile } from '@/features/auth/session';
import { redirectTo } from '@/lib/i18n/redirect';
import type { LocaleRouteProps } from '@/lib/i18n/metadata';

export async function generateMetadata({ params }: LocaleRouteProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'auth.deactivated' });
  return { title: t('title'), description: t('description'), robots: { index: false } };
}

/**
 * The account-deactivated state.
 *
 * A suspended or deactivated account is signed in and has no business being
 * anywhere else in the product, so this page is where every guard sends them.
 * It says what is true, offers the two things they can still do — sign out, or
 * write to a human — and does not pretend the decision can be undone from
 * here.
 */
export default async function AccountDeactivatedPage({ params }: LocaleRouteProps) {
  const { locale } = await params;
  setRequestLocale(locale);

  const profile = await getSessionProfile();

  // Nothing to explain to someone who is signed out, or whose account is fine.
  if (!profile) redirectTo(locale, '/sign-in');
  if (profile.status === 'active') redirectTo(locale, '/');

  return <DeactivatedScreen locale={locale} status={profile.status} />;
}

function DeactivatedScreen({ locale, status }: { locale: string; status: string }) {
  const t = useTranslations('auth.deactivated');

  return (
    <AuthCard
      title={t('title')}
      description={status === 'suspended' ? t('suspendedBody') : t('deactivatedBody')}
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm text-text-muted">{t('contact')}</p>
        <SignOutButton locale={locale} block />
      </div>
    </AuthCard>
  );
}
