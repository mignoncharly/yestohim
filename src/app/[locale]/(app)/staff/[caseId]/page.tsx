import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { PageHeader } from '@/components/layout/page-header';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { requireProfile } from '@/features/auth/session';
import { DecisionForm } from '@/features/staff/components/decision-form';
import { getCase, getCaseSubject } from '@/features/staff/queries';
import { isStaff } from '@/lib/access';
import { redirectTo } from '@/lib/i18n/redirect';
import type { LocaleRouteProps } from '@/lib/i18n/metadata';

interface CaseRouteProps extends LocaleRouteProps {
  params: Promise<{ locale: string; caseId: string }>;
}

export async function generateMetadata({ params }: CaseRouteProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'staff' });
  return { title: t('caseTitle'), robots: { index: false, follow: false } };
}

/**
 * Reviewing one case.
 *
 * Opening this page is the moment a moderator reads something they otherwise
 * could not, so it is also the moment the database writes down that they did.
 * The page says so, in the second line, to the person doing it — a log nobody
 * knows about disciplines nobody.
 *
 * What it deliberately does not show: who reported it. Knowing that a
 * particular neighbour reported a particular story changes how a case gets
 * decided, and the reason lives in the case anyway.
 */
export default async function StaffCasePage({ params }: CaseRouteProps) {
  const { locale, caseId } = await params;
  setRequestLocale(locale);

  await requireProfile(locale, { next: `/staff/${caseId}` });
  if (!(await isStaff('moderator'))) redirectTo(locale, '/');

  const item = await getCase(caseId);
  if (!item) notFound();

  const [subject, t, tReason, format] = await Promise.all([
    getCaseSubject(caseId),
    getTranslations({ locale, namespace: 'staff' }),
    getTranslations({ locale, namespace: 'taxonomy.reportReason' }),
    getFormatter({ locale }),
  ]);

  return (
    <>
      <PageHeader title={t('caseTitle')} description={t('caseNote')} />

      <div className="flex flex-col gap-6">
        <Card className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="accent">{tReason(item.reason)}</Badge>
            <Badge tone="neutral">{t(`status.${item.status}`)}</Badge>
          </div>
          <p className="text-xs text-text-muted">
            {t(`source.${item.source}`)} · {t('openedAt')}{' '}
            {format.relativeTime(new Date(item.createdAt))}
          </p>
          {item.flaggedCategories.length > 0 ? (
            <p className="text-xs text-text-muted">{item.flaggedCategories.join(', ')}</p>
          ) : null}
        </Card>

        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-medium text-text-strong">{t('subject')}</h2>
          {subject ? (
            <Card className="flex flex-col gap-2">
              {subject.title ? (
                <p className="font-medium text-text-strong">{subject.title}</p>
              ) : null}
              {subject.body ? (
                <p className="whitespace-pre-wrap text-sm text-text">{subject.body}</p>
              ) : null}
              <p className="text-xs text-text-muted">
                {subject.author_id ? (
                  <>
                    {t('author')} {subject.author_id}
                  </>
                ) : (
                  t('anonymous')
                )}
              </p>
            </Card>
          ) : (
            <Card>
              <p className="text-sm text-text-muted">{t('missing')}</p>
            </Card>
          )}
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-medium text-text-strong">{t('decision')}</h2>
          <DecisionForm caseId={item.id} locale={locale} />
        </section>
      </div>
    </>
  );
}
