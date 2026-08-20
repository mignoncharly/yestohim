import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { PageHeader } from '@/components/layout/page-header';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { SparkIcon } from '@/components/ui/icons';
import { requireProfile } from '@/features/auth/session';
import { YearShare } from '@/features/footprint/components/year-share';
import {
  getMeaningfulStories,
  getYearOfImpact,
  getYearShare,
} from '@/features/footprint/queries';
import { Link } from '@/lib/i18n/navigation';
import type { LocaleRouteProps } from '@/lib/i18n/metadata';

interface YearPageProps extends LocaleRouteProps {
  searchParams: Promise<{ year?: string }>;
}

export async function generateMetadata({ params }: LocaleRouteProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'year' });
  return {
    title: t('title', { year: new Date().getFullYear() }),
    // Your own year is not a page for a search engine.
    robots: { index: false, follow: false },
  };
}

/**
 * Your Year of Impact.
 *
 * Deliberately about you and nobody else — `year_of_impact()` takes no profile
 * id, so there is no version of this page pointed at somebody else. An annual
 * summary generated about another person is surveillance with a friendly name,
 * and the way that arrives is as a `/year/[id]` route somebody added because
 * it seemed symmetrical.
 *
 * "Most meaningful" means another person did something that took effort:
 * confirmed it, recognised it, or copied it. Not most-reacted — a reaction is
 * one tap.
 */
export default async function YearPage({ params, searchParams }: YearPageProps) {
  const { locale } = await params;
  setRequestLocale(locale);

  await requireProfile(locale, { next: '/year' });

  const { year: requested } = await searchParams;
  const now = new Date().getFullYear();
  const parsed = Number(requested);
  const year =
    Number.isInteger(parsed) && parsed >= 2020 && parsed <= now ? parsed : now;

  const [metrics, stories, share, t] = await Promise.all([
    getYearOfImpact(year),
    getMeaningfulStories(year, 3),
    getYearShare(year),
    getTranslations({ locale, namespace: 'year' }),
  ]);

  const documented = metrics.find((m) => m.metric === 'stories_documented')?.value ?? 0;
  const excluded = stories.filter((story) => !story.isShareable).length;
  const years = Array.from({ length: 4 }, (_, index) => now - index).filter(
    (candidate) => candidate >= 2020,
  );

  return (
    <>
      <PageHeader title={t('title', { year })} description={t('description')} />

      <div className="flex flex-col gap-6">
        <nav className="flex flex-wrap gap-2" aria-label={t('pick')}>
          {years.map((candidate) => (
            <Link
              key={candidate}
              href={`/year?year=${candidate}`}
              className={
                candidate === year
                  ? 'rounded-control bg-surface-sunken px-3 py-1.5 text-sm font-medium text-text-strong'
                  : 'rounded-control px-3 py-1.5 text-sm text-text-muted hover:bg-surface-sunken'
              }
            >
              {candidate}
            </Link>
          ))}
        </nav>

        {documented === 0 ? (
          <EmptyState
            layout="page"
            icon={<SparkIcon />}
            title={t('empty.title')}
            description={t('empty.description')}
          />
        ) : (
          <>
            {/* Every figure the same size, for the same reason the footprint
                dimensions are: one big number among five small ones is a
                score with decoration. */}
            <Card as="section">
              <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {metrics.map((metric) => (
                  <div key={metric.metric} className="flex flex-col gap-0.5">
                    <dd className="text-2xl font-semibold text-text-strong">
                      {metric.value}
                    </dd>
                    <dt className="text-sm text-text">{t(`metrics.${metric.metric}`)}</dt>
                  </div>
                ))}
              </dl>
            </Card>

            <section className="flex flex-col gap-3">
              <div>
                <h2 className="text-base font-semibold text-text-strong">
                  {t('stories.title')}
                </h2>
                <p className="mt-1 text-pretty text-sm text-text-muted">
                  {t('stories.description')}
                </p>
              </div>

              {stories.length === 0 ? (
                <Card>
                  <p className="text-sm text-text-muted">{t('stories.empty')}</p>
                </Card>
              ) : (
                <ul className="flex flex-col gap-3">
                  {stories.map((story) => (
                    <Card as="li" key={story.impactId} className="flex flex-col gap-2">
                      <Link
                        href={`/impact/${story.impactId}`}
                        className="font-medium text-text-strong hover:underline"
                      >
                        {story.title}
                      </Link>
                      <div className="flex flex-wrap items-center gap-2">
                        {story.confirmed ? (
                          <Badge tone="growth">{t('stories.confirmed')}</Badge>
                        ) : null}
                        {story.recognitions > 0 ? (
                          <Badge tone="neutral">
                            {t('stories.recognized', { count: story.recognitions })}
                          </Badge>
                        ) : null}
                        {story.replications > 0 ? (
                          <Badge tone="accent">
                            {t('stories.replicated', { count: story.replications })}
                          </Badge>
                        ) : null}
                        {!story.isShareable ? (
                          <Badge tone="neutral">{t('stories.notShareable')}</Badge>
                        ) : null}
                      </div>
                    </Card>
                  ))}
                </ul>
              )}
            </section>

            <YearShare
              locale={locale}
              year={year}
              token={share?.token ?? null}
              revoked={Boolean(share?.revokedAt)}
              excludedCount={excluded}
            />
          </>
        )}
      </div>
    </>
  );
}
