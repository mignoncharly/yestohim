import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { useTranslations } from 'next-intl';
import { AuthCard } from '@/features/auth/components/auth-card';
import { SignOutButton } from '@/features/auth/components/sign-out-button';
import { getSessionProfile } from '@/features/auth/session';
import { hasBetaAccess } from '@/lib/access';
import { redirectTo } from '@/lib/i18n/redirect';
import type { LocaleRouteProps } from '@/lib/i18n/metadata';

export async function generateMetadata({ params }: LocaleRouteProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'beta' });
  return { title: t('title'), description: t('description'), robots: { index: false } };
}

/**
 * Where an uninvited account lands during the closed beta.
 *
 * The alternative — refusing the sign-up itself — was rejected because it
 * turns a decision we made into an error message that looks like a bug. This
 * page says what is true: there is a list, you are not on it yet, the account
 * you just made will still be here. It also says *why* the beta is small,
 * because "we are being careful with a product about people's need for help"
 * is a better reason than most and there is no reason to hide it.
 */
export default async function WaitingListPage({ params }: LocaleRouteProps) {
  const { locale } = await params;
  setRequestLocale(locale);

  const profile = await getSessionProfile();
  if (!profile) redirectTo(locale, '/sign-in');

  // Somebody who has since been invited should not be reading an apology.
  if (await hasBetaAccess()) redirectTo(locale, '/');

  return <WaitingListScreen locale={locale} />;
}

function WaitingListScreen({ locale }: { locale: string }) {
  const t = useTranslations('beta');

  return (
    <AuthCard title={t('title')} description={t('description')}>
      <div className="flex flex-col gap-5">
        <section>
          <h2 className="text-sm font-medium text-text-strong">{t('why')}</h2>
          <p className="mt-1 text-sm text-text-muted">{t('whyBody')}</p>
        </section>

        <p className="text-sm text-text-muted">{t('account')}</p>
        <p className="text-sm text-text-muted">{t('invited')}</p>

        <SignOutButton locale={locale} block />
      </div>
    </AuthCard>
  );
}
