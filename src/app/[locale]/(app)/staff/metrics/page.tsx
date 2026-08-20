import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { PageHeader } from '@/components/layout/page-header';
import { Card } from '@/components/ui/card';
import { requireProfile } from '@/features/auth/session';
import {
  BETA_METRICS,
  NORTH_STAR_METRICS,
  findMetric,
  rate,
  readLoopHealth,
  readProductMetrics,
} from '@/lib/analytics';
import { ANALYTICS_EVENTS } from '@/lib/analytics/events';
import { isStaff } from '@/lib/access';
import { redirectTo } from '@/lib/i18n/redirect';
import { createClient } from '@/lib/supabase/server';
import type { LocaleRouteProps } from '@/lib/i18n/metadata';

export async function generateMetadata({ params }: LocaleRouteProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'metrics' });
  return { title: t('title'), robots: { index: false, follow: false } };
}

/**
 * The numbers, for the people running the beta.
 *
 * Everything here is counted at the moment the page is rendered, from rows the
 * product already holds. There is no analytics store behind it, which is why
 * this page can exist at all without contradicting the promise that people are
 * not the raw material.
 *
 * The loop section shows denominators and refuses to print a percentage below
 * ten. That is the guard against the exit trap the roadmap names — reading
 * product-market fit into four requests because three of them went well.
 */
export default async function StaffMetricsPage({ params }: LocaleRouteProps) {
  const { locale } = await params;
  setRequestLocale(locale);

  await requireProfile(locale, { next: '/staff/metrics' });
  if (!(await isStaff('admin'))) redirectTo(locale, '/');

  const supabase = await createClient();
  const [metrics, loop, t] = await Promise.all([
    readProductMetrics(supabase),
    readLoopHealth(supabase),
    getTranslations({ locale, namespace: 'metrics' }),
  ]);

  const percent = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 });

  return (
    <>
      <PageHeader title={t('title')} description={t('description')} />

      <div className="flex flex-col gap-8">
        <section className="flex flex-col gap-3">
          <h2 className="text-sm font-medium text-text-strong">
            {t('northStar')} · {t('window')}
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {NORTH_STAR_METRICS.map((metric) => (
              <Card key={metric} className="flex flex-col gap-1">
                <p className="text-3xl font-semibold text-text-strong">
                  {findMetric(metrics, metric)}
                </p>
                <p className="text-sm font-medium text-text-strong">{t(metric)}</p>
                <p className="text-xs text-text-muted">{t(`${metric}Hint`)}</p>
              </Card>
            ))}
          </div>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-sm font-medium text-text-strong">{t('loop')}</h2>
          <p className="text-xs text-text-muted">{t('loopHint')}</p>
          <ul className="flex flex-col gap-2">
            {loop.map((stage) => {
              const ratio = rate(stage);
              return (
                <Card as="li" key={stage.stage} className="flex flex-wrap items-baseline gap-3">
                  <span className="min-w-0 flex-1 text-sm text-text">
                    {t(`stages.${stage.stage}`)}
                  </span>
                  <span className="text-sm text-text-muted">
                    {stage.numerator} {t('of')} {stage.denominator}
                  </span>
                  <span className="text-sm font-medium text-text-strong">
                    {ratio === null ? t('tooFew') : percent.format(ratio)}
                  </span>
                </Card>
              );
            })}
          </ul>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-sm font-medium text-text-strong">{t('events')}</h2>
          <Card>
            <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
              {(Object.keys(ANALYTICS_EVENTS) as (keyof typeof ANALYTICS_EVENTS)[]).map(
                (event) => (
                  <div key={event} className="flex items-baseline justify-between gap-3">
                    <dt className="text-sm text-text-muted">{event}</dt>
                    <dd className="text-sm font-medium text-text-strong">
                      {findMetric(metrics, event)}
                    </dd>
                  </div>
                ),
              )}
            </dl>
          </Card>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-sm font-medium text-text-strong">{t('beta')}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {BETA_METRICS.map((metric) => (
              <Card key={metric} className="flex flex-col gap-1">
                <p className="text-2xl font-semibold text-text-strong">
                  {findMetric(metrics, metric)}
                </p>
                <p className="text-sm text-text-muted">{t(metric)}</p>
              </Card>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}
