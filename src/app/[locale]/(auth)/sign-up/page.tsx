import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { useTranslations } from 'next-intl';
import { AuthCard } from '@/features/auth/components/auth-card';
import { GoogleButton } from '@/features/auth/components/google-button';
import { SignUpForm } from '@/features/auth/components/sign-up-form';
import { getSessionProfile } from '@/features/auth/session';
import { Link } from '@/lib/i18n/navigation';
import { redirectTo } from '@/lib/i18n/redirect';
import type { LocaleRouteProps } from '@/lib/i18n/metadata';

export async function generateMetadata({ params }: LocaleRouteProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'auth.signUp' });
  return { title: t('title'), description: t('description') };
}

export default async function SignUpPage({ params }: LocaleRouteProps) {
  const { locale } = await params;
  setRequestLocale(locale);

  const profile = await getSessionProfile();
  if (profile) {
    redirectTo(locale, '/');
  }

  return <SignUpScreen locale={locale} />;
}

function SignUpScreen({ locale }: { locale: string }) {
  const t = useTranslations('auth');

  return (
    <AuthCard
      title={t('signUp.title')}
      description={t('signUp.description')}
      footer={
        <>
          {t('signUp.haveAccount')}{' '}
          <Link
            href="/sign-in"
            className="font-medium text-accent-text underline underline-offset-2"
          >
            {t('signUp.signIn')}
          </Link>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <SignUpForm locale={locale} />

        <div className="flex items-center gap-3" aria-hidden>
          <span className="h-px flex-1 bg-border-subtle" />
          <span className="text-xs uppercase tracking-wide text-text-muted">{t('or')}</span>
          <span className="h-px flex-1 bg-border-subtle" />
        </div>

        <GoogleButton locale={locale} />
      </div>
    </AuthCard>
  );
}
