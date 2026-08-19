import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { PageHeader } from '@/components/layout/page-header';
import { buttonClassName } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { SparkIcon } from '@/components/ui/icons';
import { FeedItemCard } from '@/features/feed/components/feed-item-card';
import { getFeed } from '@/features/feed/queries';
import { Link } from '@/lib/i18n/navigation';
import { pageMetadata, type LocaleRouteProps } from '@/lib/i18n/metadata';

export async function generateMetadata({ params }: LocaleRouteProps): Promise<Metadata> {
  const { locale } = await params;
  return pageMetadata(locale, 'home', { ownTitle: false });
}

/**
 * Home.
 *
 * Built entirely from domain activity: the query reads `activity_feed`, a view
 * that joins each event back to its source under the reader's own policies.
 * Nothing on this page re-implements a feature's visibility rules, and nothing
 * it shows was copied into a feed table where those rules would not apply.
 *
 * Ordering is relevance then recency — where relevance means "near you, in
 * something you care about, or from a community you are part of". It does not
 * mean popular; the ranking expression cannot see reactions at all.
 */
export default async function HomePage({ params }: LocaleRouteProps) {
  const { locale } = await params;
  setRequestLocale(locale);

  const [items, t] = await Promise.all([
    getFeed({ limit: 30 }),
    getTranslations({ locale, namespace: 'pages.home' }),
  ]);

  return (
    <>
      <PageHeader title={t('title')} description={t('description')} />

      {items.length === 0 ? (
        <EmptyState
          layout="page"
          icon={<SparkIcon />}
          title={t('empty.title')}
          description={t('empty.description')}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Link href="/impact/new" className={buttonClassName({ variant: 'primary' })}>
                {t('empty.action')}
              </Link>
              <Link href="/needs/new" className={buttonClassName({ variant: 'secondary' })}>
                {t('empty.ask')}
              </Link>
            </div>
          }
        />
      ) : (
        <ul className="flex flex-col gap-4">
          {items.map((item) => (
            <FeedItemCard key={item.eventId} item={item} />
          ))}
        </ul>
      )}
    </>
  );
}
