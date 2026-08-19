import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { PageHeader } from '@/components/layout/page-header';
import { requireProfile } from '@/features/auth/session';
import { NominateHeroForm } from '@/features/communities/components/nominate-form';
import type { LocaleRouteProps } from '@/lib/i18n/metadata';

export async function generateMetadata({ params }: LocaleRouteProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'community.nominate' });
  return { title: t('title'), description: t('description'), robots: { index: false } };
}

/**
 * "Someone deserves recognition."
 *
 * For a person who has done something worth writing down and is not here to
 * write it themselves. Nothing this page produces is visible to anybody until
 * that person arrives and agrees.
 */
export default async function HeroesPage({ params }: LocaleRouteProps) {
  const { locale } = await params;
  setRequestLocale(locale);

  await requireProfile(locale, { next: '/heroes' });
  const t = await getTranslations({ locale, namespace: 'community.nominate' });

  return (
    <>
      <PageHeader title={t('title')} description={t('description')} />
      <NominateHeroForm locale={locale} />
    </>
  );
}
