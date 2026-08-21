import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { useTranslations } from 'next-intl';
import { PageHeader } from '@/components/layout/page-header';
import { Card } from '@/components/ui/card';
import type { LocaleRouteProps } from '@/lib/i18n/metadata';

export async function generateMetadata({ params }: LocaleRouteProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'legal.privacy' });
  return { title: t('title'), description: t('description') };
}

/**
 * The document itself is drafted with counsel before launch (Phase 14). What
 * is published today is what is actually true today, because the sign-up form
 * links here and a consent checkbox pointing at a 404 is worse than no link.
 *
 * The retention point is not a summary. It names the actual windows that
 * `purge_expired_data()` enforces, in days, and there is a nightly job that
 * enforces them — which is the difference between a retention policy and a
 * retention claim. If those windows change in the migration they change here,
 * and `docs/background-work.md` says so at both ends.
 */
export default async function PrivacyPage({ params }: LocaleRouteProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <PrivacyScreen />;
}

function PrivacyScreen() {
  const t = useTranslations('legal.privacy');
  const common = useTranslations('legal');

  return (
    <>
      <PageHeader title={t('title')} description={t('description')} />

      <Card tone="raised" as="section">
        <p className="text-sm font-medium text-text-strong">{common('draftNotice')}</p>
        <p className="mt-2 text-sm text-text-muted">{common('draftBody')}</p>

        <h2 className="mt-6 text-base font-semibold">{t('todayTitle')}</h2>
        <ul className="mt-3 flex flex-col gap-2 text-sm text-text-muted">
          {POINTS.map((point) => (
            <li key={point} className="flex gap-2">
              <span aria-hidden className="text-accent">
                &bull;
              </span>
              <span>{t(`points.${point}`)}</span>
            </li>
          ))}
        </ul>

        <p className="mt-6 text-sm text-text-muted">{common('contact')}</p>
      </Card>
    </>
  );
}

const POINTS = ['collected', 'location', 'visibility', 'retention', 'rights'] as const;
