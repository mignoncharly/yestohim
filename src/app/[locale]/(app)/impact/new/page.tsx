import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { PageHeader } from '@/components/layout/page-header';
import { requireProfile } from '@/features/auth/session';
import { ImpactForm } from '@/features/impact/components/impact-form';
import { listImpactCategories } from '@/features/profiles/queries';
import type { LocaleRouteProps } from '@/lib/i18n/metadata';

export async function generateMetadata({ params }: LocaleRouteProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'impact.create' });
  return { title: t('title'), description: t('description'), robots: { index: false } };
}

export default async function NewImpactPage({ params }: LocaleRouteProps) {
  const { locale } = await params;
  setRequestLocale(locale);

  await requireProfile(locale, { next: '/impact/new' });

  const [categories, t] = await Promise.all([
    listImpactCategories(),
    getTranslations({ locale, namespace: 'impact.create' }),
  ]);

  return (
    <>
      <PageHeader title={t('title')} description={t('description')} />
      <ImpactForm locale={locale} categories={categories} />
    </>
  );
}
