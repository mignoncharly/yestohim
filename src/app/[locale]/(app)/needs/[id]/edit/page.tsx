import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { PageHeader } from '@/components/layout/page-header';
import { requireProfile } from '@/features/auth/session';
import { NeedForm } from '@/features/needs/components/need-form';
import { getOwnNeedForEditing } from '@/features/needs/queries';
import { listImpactCategories } from '@/features/profiles/queries';
import { uuidSchema } from '@/lib/validation/common';

interface EditNeedProps {
  params: Promise<{ locale: string; id: string }>;
}

export async function generateMetadata({ params }: EditNeedProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'need.edit' });
  return { title: t('title'), robots: { index: false } };
}

export default async function EditNeedPage({ params }: EditNeedProps) {
  const { locale, id } = await params;
  setRequestLocale(locale);

  const parsed = uuidSchema.safeParse(id);
  if (!parsed.success) notFound();

  const session = await requireProfile(locale, { next: `/needs/${id}/edit` });

  const [need, categories, t] = await Promise.all([
    getOwnNeedForEditing(parsed.data, session.id),
    listImpactCategories(),
    getTranslations({ locale, namespace: 'need.edit' }),
  ]);

  if (!need) notFound();

  return (
    <>
      <PageHeader title={t('title')} description={t('description')} />
      <NeedForm locale={locale} categories={categories} need={need} />
    </>
  );
}
