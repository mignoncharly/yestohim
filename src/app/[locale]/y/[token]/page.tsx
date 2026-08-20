import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { buttonClassName } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { getSharedYear } from '@/features/footprint/queries';
import { Link } from '@/lib/i18n/navigation';

interface SharedYearProps {
  params: Promise<{ locale: string; token: string }>;
}

export async function generateMetadata({ params }: SharedYearProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'shared' });
  return {
    title: t('title'),
    description: t('description'),
    // Not indexed. A shared link is for the people it was sent to; putting it
    // in a search index turns "I showed my colleagues" into "it is on the
    // internet under my name", which is not what anybody agreed to.
    robots: { index: false, follow: false },
  };
}

/**
 * Somebody's shared year, opened by a stranger.
 *
 * This route lives outside the `(app)` group on purpose: it is reachable
 * signed out and must not sit behind the closed-beta gate, because the whole
 * point of a share link is that people who are not members can open it.
 *
 * What it can show is bounded by the database, not by this file.
 * `shared_year()` returns figures and nothing else — no title, no story, no
 * id, no name — and counts only public published stories. So there is nothing
 * here to remember to hide, which is the only way this page could be safe.
 *
 * There is deliberately no name on it. The card is about what happened, not
 * about who to admire for it.
 */
export default async function SharedYearPage({ params }: SharedYearProps) {
  const { locale, token } = await params;
  setRequestLocale(locale);

  const [metrics, t] = await Promise.all([
    getSharedYear(token),
    getTranslations({ locale, namespace: 'shared' }),
  ]);
  const tYear = await getTranslations({ locale, namespace: 'year' });

  // A revoked or unknown token returns nothing, and the page says so plainly
  // rather than pretending the year was empty.
  if (metrics.length === 0) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center gap-4 p-6">
        <Card>
          <h1 className="text-lg font-semibold text-text-strong">{t('gone.title')}</h1>
          <p className="mt-2 text-sm text-text-muted">{t('gone.description')}</p>
          <Link href="/" className={`${buttonClassName({ variant: 'secondary', size: 'sm' })} mt-4`}>
            {t('cta')}
          </Link>
        </Card>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center gap-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold text-text-strong">{t('title')}</h1>
        <p className="mt-1 text-sm text-text-muted">{t('description')}</p>
      </div>

      <Card>
        <dl className="grid gap-5 sm:grid-cols-2">
          {metrics.map((metric) => (
            <div key={metric.metric} className="flex flex-col gap-0.5">
              <dd className="text-3xl font-semibold text-text-strong">{metric.value}</dd>
              <dt className="text-sm text-text">{tYear(`metrics.${metric.metric}`)}</dt>
            </div>
          ))}
        </dl>
      </Card>

      <Link href="/" className={buttonClassName({ variant: 'secondary' })}>
        {t('cta')}
      </Link>
    </main>
  );
}
