import type { Metadata } from 'next';
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { PageHeader } from '@/components/layout/page-header';
import { Badge } from '@/components/ui/badge';
import { buttonClassName } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { InfoIcon } from '@/components/ui/icons';
import { requireProfile } from '@/features/auth/session';
import { listOpenCases } from '@/features/staff/queries';
import { isStaff } from '@/lib/access';
import { Link } from '@/lib/i18n/navigation';
import { redirectTo } from '@/lib/i18n/redirect';
import type { LocaleRouteProps } from '@/lib/i18n/metadata';

export async function generateMetadata({ params }: LocaleRouteProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'staff' });
  return { title: t('title'), robots: { index: false, follow: false } };
}

/**
 * The moderation queue.
 *
 * Phase 9 could open a case and had nowhere to close one, which meant the copy
 * on the report dialog — "a person will look at this" — was a promise the
 * software could not keep. This page is what makes it true.
 *
 * The listing shows why a case exists and nothing of what it is about. Reading
 * the content is a separate, logged act on the next page, so that opening the
 * queue is not itself a hundred looks at a hundred people's writing.
 */
export default async function StaffQueuePage({ params }: LocaleRouteProps) {
  const { locale } = await params;
  setRequestLocale(locale);

  await requireProfile(locale, { next: '/staff' });
  if (!(await isStaff('moderator'))) redirectTo(locale, '/');

  const [cases, t, tReason, format] = await Promise.all([
    listOpenCases(),
    getTranslations({ locale, namespace: 'staff' }),
    getTranslations({ locale, namespace: 'taxonomy.reportReason' }),
    getFormatter({ locale }),
  ]);

  return (
    <>
      <PageHeader title={t('title')} description={t('description')} />

      {cases.length === 0 ? (
        <EmptyState
          layout="page"
          icon={<InfoIcon />}
          title={t('empty.title')}
          description={t('empty.description')}
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {cases.map((item) => (
            <Card as="li" key={item.id} className="flex flex-wrap items-start gap-3">
              <div className="min-w-0 flex-1">
                <p className="font-medium text-text-strong">{tReason(item.reason)}</p>
                <p className="mt-1 text-xs text-text-muted">
                  {t(`source.${item.source}`)} · {t('openedAt')}{' '}
                  {format.relativeTime(new Date(item.createdAt))}
                </p>
                {item.flaggedCategories.length > 0 ? (
                  <p className="mt-1 text-xs text-text-muted">
                    {item.flaggedCategories.join(', ')}
                  </p>
                ) : null}
              </div>

              <Badge tone={item.status === 'open' ? 'accent' : 'neutral'}>
                {t(`status.${item.status}`)}
              </Badge>

              <Link
                href={`/staff/${item.id}`}
                className={buttonClassName({ variant: 'secondary', size: 'sm' })}
              >
                {t('review')}
              </Link>
            </Card>
          ))}
        </ul>
      )}
    </>
  );
}
