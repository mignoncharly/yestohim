import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { PageHeader } from '@/components/layout/page-header';
import { requireProfile } from '@/features/auth/session';
import { AvatarForm } from '@/features/profiles/components/avatar-form';
import { ProfileEditForm } from '@/features/profiles/components/profile-edit-form';
import { getProfileDetail, listImpactCategories } from '@/features/profiles/queries';
import { getPublicAvatarUrl } from '@/features/profiles/avatar';
import { notFound } from 'next/navigation';
import type { LocaleRouteProps } from '@/lib/i18n/metadata';

export async function generateMetadata({ params }: LocaleRouteProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'profile.edit' });
  return { title: t('title'), description: t('description'), robots: { index: false } };
}

export default async function ProfileEditPage({ params }: LocaleRouteProps) {
  const { locale } = await params;
  setRequestLocale(locale);

  // Unlike the profile page, editing genuinely requires an account: there is
  // nothing sensible to render for a visitor, so they are sent to sign in and
  // brought back here afterwards.
  const session = await requireProfile(locale, { next: '/profile/edit' });

  const [profile, categories] = await Promise.all([
    getProfileDetail(session.id),
    listImpactCategories(),
  ]);

  if (!profile) notFound();

  const t = await getTranslations({ locale, namespace: 'profile.edit' });

  return (
    <>
      <PageHeader title={t('title')} description={t('description')} />

      <div className="flex flex-col gap-6">
        <AvatarForm
          locale={locale}
          avatarUrl={getPublicAvatarUrl(profile.avatarPath)}
          displayName={profile.displayName}
        />
        <ProfileEditForm locale={locale} profile={profile} categories={categories} />
      </div>
    </>
  );
}
