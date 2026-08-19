import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { PageHeader } from '@/components/layout/page-header';
import { SubmitButton } from '@/components/forms/submit-button';
import { Card } from '@/components/ui/card';
import { requireProfile } from '@/features/auth/session';
import { ImpactForm } from '@/features/impact/components/impact-form';
import { MediaManager } from '@/features/impact/components/media-manager';
import { deleteImpactAction, setImpactStatusAction } from '@/features/impact/actions';
import { getImpactDetail } from '@/features/impact/queries';
import { listImpactCategories } from '@/features/profiles/queries';
import { uuidSchema } from '@/lib/validation/common';

interface EditPageProps {
  params: Promise<{ locale: string; id: string }>;
}

export async function generateMetadata({ params }: EditPageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'impact.edit' });
  return { title: t('title'), robots: { index: false } };
}

export default async function EditImpactPage({ params }: EditPageProps) {
  const { locale, id } = await params;
  setRequestLocale(locale);

  const parsed = uuidSchema.safeParse(id);
  if (!parsed.success) notFound();

  const session = await requireProfile(locale, { next: `/impact/${id}/edit` });

  const [impact, categories, t] = await Promise.all([
    getImpactDetail(parsed.data),
    listImpactCategories(),
    getTranslations({ locale, namespace: 'impact.edit' }),
  ]);

  // Editing is the author's alone. A reader who may see the story still gets a
  // 404 here rather than a permission message, which would confirm it exists.
  if (!impact || impact.authorId !== session.id) notFound();

  return (
    <>
      <PageHeader title={t('title')} description={t('description')} />

      <div className="flex flex-col gap-6">
        <PublishPanel locale={locale} impactId={impact.id} status={impact.status} />
        <ImpactForm locale={locale} categories={categories} impact={impact} />
        <MediaManager locale={locale} impactId={impact.id} media={impact.media} />
        <DangerZone locale={locale} impactId={impact.id} />
      </div>
    </>
  );
}

/**
 * Publishing is separate from saving.
 *
 * A story about another person should never go public on the same click that
 * wrote it, so the create action always produces a draft and this is the only
 * control that changes that.
 */
async function PublishPanel({
  locale,
  impactId,
  status,
}: {
  locale: string;
  impactId: string;
  status: string;
}) {
  const t = await getTranslations({ locale, namespace: 'impact.publish' });
  const published = status === 'published';

  return (
    <Card as="section" tone="accent">
      <h2 className="text-base font-semibold">{t(published ? 'publishedTitle' : 'draftTitle')}</h2>
      <p className="mt-1 text-sm text-text-muted">
        {t(published ? 'publishedBody' : 'draftBody')}
      </p>

      <form action={setImpactStatusAction} className="mt-4">
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="impactId" value={impactId} />
        <input type="hidden" name="status" value={published ? 'draft' : 'published'} />
        <SubmitButton
          variant={published ? 'secondary' : 'primary'}
          pendingLabel={t('pending')}
        >
          {t(published ? 'unpublish' : 'publish')}
        </SubmitButton>
      </form>
    </Card>
  );
}

async function DangerZone({ locale, impactId }: { locale: string; impactId: string }) {
  const t = await getTranslations({ locale, namespace: 'impact.delete' });

  return (
    <Card as="section">
      <h2 className="text-base font-semibold">{t('title')}</h2>
      <p className="mt-1 text-sm text-text-muted">{t('description')}</p>

      <form action={deleteImpactAction} className="mt-4">
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="impactId" value={impactId} />
        <SubmitButton variant="danger" pendingLabel={t('pending')}>
          {t('submit')}
        </SubmitButton>
      </form>
    </Card>
  );
}
