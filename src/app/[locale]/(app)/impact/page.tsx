import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { PageHeader } from '@/components/layout/page-header';
import { buttonClassName } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { SparkIcon } from '@/components/ui/icons';
import { getSessionProfile } from '@/features/auth/session';
import { ImpactCard } from '@/features/impact/components/impact-card';
import { listImpactsByAuthorPage } from '@/features/impact/queries';
import { Link } from '@/lib/i18n/navigation';
import { readCursorParam } from '@/lib/pagination';
import { ShowMore } from '@/components/ui/show-more';
import type { LocaleRouteProps } from '@/lib/i18n/metadata';

export async function generateMetadata({ params }: LocaleRouteProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'impact.mine' });
  return { title: t('title'), description: t('description'), robots: { index: false } };
}

/**
 * The author's own stories, drafts included.
 *
 * Drafts are listed here and nowhere else: a story about someone else should
 * be easy to leave unfinished, and hard to publish by accident.
 */
interface ImpactPageProps extends LocaleRouteProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function ImpactPage({ params, searchParams }: ImpactPageProps) {
  const { locale } = await params;
  setRequestLocale(locale);

  const t = await getTranslations({ locale, namespace: 'impact.mine' });
  const session = await getSessionProfile();

  if (!session) {
    return (
      <>
        <PageHeader title={t('title')} description={t('description')} />
        <EmptyState
          layout="page"
          icon={<SparkIcon />}
          title={t('signedOut.title')}
          description={t('signedOut.description')}
          action={
            <Link href="/sign-in" className={buttonClassName({ variant: 'primary' })}>
              {t('signedOut.action')}
            </Link>
          }
        />
      </>
    );
  }

  const cursor = readCursorParam(await searchParams);
  const [page, common] = await Promise.all([
    listImpactsByAuthorPage(session.id, { limit: 15, cursor }),
    getTranslations({ locale, namespace: 'common' }),
  ]);
  const impacts = page.items;

  return (
    <>
      <PageHeader
        title={t('title')}
        description={t('description')}
        action={
          <Link href="/impact/new" className={buttonClassName({ variant: 'primary' })}>
            {t('write')}
          </Link>
        }
      />

      {impacts.length === 0 ? (
        <EmptyState
          layout="page"
          icon={<SparkIcon />}
          title={t('empty.title')}
          description={t('empty.description')}
          action={
            <Link href="/impact/new" className={buttonClassName({ variant: 'primary' })}>
              {t('write')}
            </Link>
          }
        />
      ) : (
        <div className="flex flex-col gap-4">
          <ul className="flex flex-col gap-4">
            {impacts.map((impact) => (
              <ImpactCard key={impact.id} impact={impact} showStatus />
            ))}
          </ul>

          <ShowMore
            href={page.nextCursor ? `/impact?cursor=${encodeURIComponent(page.nextCursor)}` : null}
            label={common('showMore')}
            startHref={cursor ? '/impact' : undefined}
            startLabel={common('backToStart')}
          />
        </div>
      )}
    </>
  );
}
