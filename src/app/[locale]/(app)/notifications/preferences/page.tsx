import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { PageHeader } from '@/components/layout/page-header';
import { requireProfile } from '@/features/auth/session';
import { PreferencesForm } from '@/features/notifications/components/preferences-form';
import { getPreferences } from '@/features/notifications/queries';
import type { LocaleRouteProps } from '@/lib/i18n/metadata';

export async function generateMetadata({ params }: LocaleRouteProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'notifications.preferences' });
  return { title: t('title'), robots: { index: false } };
}

export default async function PreferencesPage({ params }: LocaleRouteProps) {
  const { locale } = await params;
  setRequestLocale(locale);

  const session = await requireProfile(locale, { next: '/notifications/preferences' });

  const [preferences, t] = await Promise.all([
    getPreferences(session.id),
    getTranslations({ locale, namespace: 'notifications.preferences' }),
  ]);

  return (
    <>
      <PageHeader title={t('title')} description={t('description')} />
      <PreferencesForm locale={locale} preferences={preferences} />
    </>
  );
}
