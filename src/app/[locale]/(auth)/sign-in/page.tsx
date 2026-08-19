import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { useTranslations } from 'next-intl';
import { AuthCard } from '@/features/auth/components/auth-card';
import { GoogleButton } from '@/features/auth/components/google-button';
import { SignInForm } from '@/features/auth/components/sign-in-form';
import { getSessionProfile } from '@/features/auth/session';
import { Link } from '@/lib/i18n/navigation';
import { redirectTo } from '@/lib/i18n/redirect';
import type { LocaleRouteProps } from '@/lib/i18n/metadata';
import { safeRedirectPath } from '@/lib/validation/auth';
import { FormMessage } from '@/components/forms/form-message';

interface SignInPageProps extends LocaleRouteProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: LocaleRouteProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'auth.signIn' });
  return { title: t('title'), description: t('description') };
}

export default async function SignInPage({ params, searchParams }: SignInPageProps) {
  const { locale } = await params;
  setRequestLocale(locale);

  const query = await searchParams;
  const next = safeRedirectPath(query.next, '');

  // Already signed in: sending someone to a login form they do not need is a
  // small thing that makes a product feel broken.
  const profile = await getSessionProfile();
  if (profile) {
    redirectTo(locale, next || '/');
  }

  return <SignInScreen locale={locale} next={next || undefined} failed={Boolean(query.error)} />;
}

function SignInScreen({
  locale,
  next,
  failed,
}: {
  locale: string;
  next?: string;
  failed: boolean;
}) {
  const t = useTranslations('auth');

  return (
    <AuthCard
      title={t('signIn.title')}
      description={t('signIn.description')}
      footer={
        <>
          {t('signIn.noAccount')}{' '}
          <Link
            href="/sign-up"
            className="font-medium text-accent-text underline underline-offset-2"
          >
            {t('signIn.createAccount')}
          </Link>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {/* Set when the OAuth or email-link round trip failed on the way back. */}
        {failed ? (
          <FormMessage state={{ status: 'error', message: 'auth.errors.callbackFailed' }} />
        ) : null}

        <SignInForm locale={locale} next={next} />

        <div className="flex items-center gap-3" aria-hidden>
          <span className="h-px flex-1 bg-border-subtle" />
          <span className="text-xs uppercase tracking-wide text-text-muted">{t('or')}</span>
          <span className="h-px flex-1 bg-border-subtle" />
        </div>

        <GoogleButton locale={locale} next={next} />
      </div>
    </AuthCard>
  );
}
