import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { PageHeader } from '@/components/layout/page-header';
import { requireProfile } from '@/features/auth/session';
import { CommunityForm } from '@/features/communities/components/community-form';
import type { LocaleRouteProps } from '@/lib/i18n/metadata';

export async function generateMetadata({ params }: LocaleRouteProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'community.create' });
  return { title: t('title'), description: t('description'), robots: { index: false } };
}

export default async function NewCommunityPage({ params }: LocaleRouteProps) {
  const { locale } = await params;
  setRequestLocale(locale);

  await requireProfile(locale, { next: '/communities/new' });
  const t = await getTranslations({ locale, namespace: 'community.create' });

  return (
    <>
      <PageHeader title={t('title')} description={t('description')} />
      <CommunityForm locale={locale} />
    </>
  );
}
