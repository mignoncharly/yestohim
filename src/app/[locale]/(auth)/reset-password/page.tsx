import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { useTranslations } from 'next-intl';
import { AuthCard } from '@/features/auth/components/auth-card';
import { ResetPasswordForm } from '@/features/auth/components/password-forms';
import { Link } from '@/lib/i18n/navigation';
import type { LocaleRouteProps } from '@/lib/i18n/metadata';

export async function generateMetadata({ params }: LocaleRouteProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'auth.resetPassword' });
  return { title: t('title'), description: t('description') };
}

/**
 * Reached from a recovery link, which the callback route has already exchanged
 * for a session. The session is what authorises the change — there is no token
 * in this page's URL to leak through a referrer or a shoulder.
 */
export default async function ResetPasswordPage({ params }: LocaleRouteProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <ResetPasswordScreen locale={locale} />;
}

function ResetPasswordScreen({ locale }: { locale: string }) {
  const t = useTranslations('auth');

  return (
    <AuthCard
      title={t('resetPassword.title')}
      description={t('resetPassword.description')}
      footer={
        <Link href="/sign-in" className="font-medium text-accent-text underline underline-offset-2">
          {t('resetPassword.back')}
        </Link>
      }
    >
      <ResetPasswordForm locale={locale} />
    </AuthCard>
  );
}
