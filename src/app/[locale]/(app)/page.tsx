import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { PageHeader } from '@/components/layout/page-header';
import { buttonClassName } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { SparkIcon } from '@/components/ui/icons';
import { ShowMore } from '@/components/ui/show-more';
import { FeedItemCard } from '@/features/feed/components/feed-item-card';
import { getFeedPage } from '@/features/feed/queries';
import { Link } from '@/lib/i18n/navigation';
import { pageMetadata, type LocaleRouteProps } from '@/lib/i18n/metadata';
import { readCursorParam } from '@/lib/pagination';

interface HomePageProps extends LocaleRouteProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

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
 *
 * The feed ended at thirty items with nothing after them until Phase 18. It is
 * now keyset-paginated, which for a ranking this one matters: an offset would
 * shift under the reader every time anything was written.
 */
export default async function HomePage({ params, searchParams }: HomePageProps) {
  const { locale } = await params;
  setRequestLocale(locale);

  const cursor = readCursorParam(await searchParams);

  const [page, t] = await Promise.all([
    getFeedPage({ limit: 20, cursor }),
    getTranslations({ locale, namespace: 'pages.home' }),
  ]);

  const common = await getTranslations({ locale, namespace: 'common' });

  return (
    <>
      <PageHeader title={t('title')} description={t('description')} />

      {page.items.length === 0 ? (
        <EmptyState
          layout="page"
          icon={<SparkIcon />}
          title={cursor ? common('noMore.title') : t('empty.title')}
          description={cursor ? common('noMore.description') : t('empty.description')}
          action={
            cursor ? (
              <Link href="/" className={buttonClassName({ variant: 'secondary' })}>
                {common('backToStart')}
              </Link>
            ) : (
              <div className="flex flex-wrap justify-center gap-2">
                <Link href="/impact/new" className={buttonClassName({ variant: 'primary' })}>
                  {t('empty.action')}
                </Link>
                <Link href="/needs/new" className={buttonClassName({ variant: 'secondary' })}>
                  {t('empty.ask')}
                </Link>
              </div>
            )
          }
        />
      ) : (
        <div className="flex flex-col gap-4">
          <ul className="flex flex-col gap-4">
            {page.items.map((item) => (
              <FeedItemCard key={item.eventId} item={item} />
            ))}
          </ul>

          <ShowMore
            href={page.nextCursor ? `/?cursor=${encodeURIComponent(page.nextCursor)}` : null}
            label={common('showMore')}
            startHref={cursor ? '/' : undefined}
            startLabel={common('backToStart')}
          />
        </div>
      )}
    </>
  );
}
