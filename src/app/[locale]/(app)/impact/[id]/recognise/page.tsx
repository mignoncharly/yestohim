import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { PageHeader } from '@/components/layout/page-header';
import { requireProfile } from '@/features/auth/session';
import { RecognitionForm } from '@/features/impact/components/recognition-form';
import { getImpactDetail } from '@/features/impact/queries';
import { redirectTo } from '@/lib/i18n/redirect';
import { uuidSchema } from '@/lib/validation/common';

interface RecognisePageProps {
  params: Promise<{ locale: string; id: string }>;
}

export async function generateMetadata({ params }: RecognisePageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'recognition' });
  return { title: t('pageTitle'), robots: { index: false } };
}

/**
 * Writing a recognition about the author of a story.
 *
 * Reaching this page requires being able to read the story in the first place,
 * which Row Level Security decides. The author is bounced: the database also
 * refuses a self-recognition, but sending someone to a form they cannot submit
 * is its own small unkindness.
 */
export default async function RecognisePage({ params }: RecognisePageProps) {
  const { locale, id } = await params;
  setRequestLocale(locale);

  const parsed = uuidSchema.safeParse(id);
  if (!parsed.success) notFound();

  const session = await requireProfile(locale, { next: `/impact/${id}/recognise` });
  const impact = await getImpactDetail(parsed.data);

  if (!impact) notFound();
  if (impact.authorId === session.id) redirectTo(locale, `/impact/${impact.id}`);

  const t = await getTranslations({ locale, namespace: 'recognition' });

  return (
    <>
      <PageHeader title={t('pageTitle')} description={t('pageDescription')} />
      <RecognitionForm
        locale={locale}
        recipientProfileId={impact.authorId}
        recipientName={impact.authorName}
        impactId={impact.id}
      />
    </>
  );
}
