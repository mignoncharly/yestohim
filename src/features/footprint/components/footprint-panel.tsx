import { getTranslations } from 'next-intl/server';
import { Card } from '@/components/ui/card';
import type { FootprintEntry } from '../dimensions';

/**
 * The Impact Footprint.
 *
 * The roadmap's instruction is to avoid `Impact Score: 8,473` and prefer
 * something multidimensional. The layout is where that instruction is most
 * easily undone, so three things about it are deliberate:
 *
 *   * **No dimension is bigger than the others.** Equal cards, equal type. The
 *     moment one is a hero number the other four become its supporting detail,
 *     and the hero number is a score.
 *   * **Every figure carries its unit.** "12 people" and "4 months" next to
 *     each other read as different quantities. "12" and "4" read as a
 *     scoreboard.
 *   * **Nothing is compared.** No "up from last year", no percentile, no bar
 *     whose length implies a maximum. A bar chart of five dimensions is a
 *     score in five parts.
 *
 * Zeroes are shown rather than hidden. Somebody who has documented one thing
 * should see four honest zeroes, not a page implying they have done more than
 * they have.
 */
export async function FootprintPanel({
  locale,
  entries,
  showReaderNote = true,
}: {
  locale: string;
  entries: FootprintEntry[];
  /**
   * Off on your own profile, where "counted from what you can see" is a
   * confusing thing to tell somebody about their own work.
   */
  showReaderNote?: boolean;
}) {
  const t = await getTranslations({ locale, namespace: 'footprint' });

  if (entries.length === 0) return null;

  const everythingZero = entries.every((entry) => entry.value === 0);

  return (
    <Card as="section">
      <h2 className="text-base font-semibold text-text-strong">{t('title')}</h2>
      <p className="mt-1 text-pretty text-sm text-text-muted">{t('description')}</p>

      {everythingZero ? (
        <p className="mt-4 text-sm text-text-muted">{t('empty')}</p>
      ) : (
        <dl className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {entries.map((entry) => (
            <div key={entry.dimension} className="flex flex-col gap-0.5">
              <dd className="flex items-baseline gap-1.5">
                <span className="text-2xl font-semibold text-text-strong">{entry.value}</span>
                <span className="text-sm text-text-muted">{t(`units.${entry.unit}`)}</span>
              </dd>
              <dt className="text-sm text-text">{t(`dimensions.${entry.dimension}`)}</dt>
              {entry.dimension === 'consistency' ? (
                <p className="mt-0.5 text-xs text-text-muted">{t('hints.consistency')}</p>
              ) : null}
            </div>
          ))}
        </dl>
      )}

      {showReaderNote ? (
        <p className="mt-4 border-t border-border-subtle pt-3 text-xs text-text-muted">
          {t('readerNote')}
        </p>
      ) : null}
    </Card>
  );
}
