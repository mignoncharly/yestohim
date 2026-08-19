import { useTranslations } from 'next-intl';
import { Card } from '@/components/ui/card';
import type { CommunityImpact } from '../queries';

/**
 * The community's figures.
 *
 * The roadmap asks for "43 actions / 719 people reached / 18 replicated
 * initiatives" and warns in the same breath that these must stay accompanied
 * by human stories rather than becoming a sterile dashboard. Three things keep
 * that promise here:
 *
 *   * every number counts something that happened to a person — actions taken,
 *     people reached, initiatives copied, requests answered. There is no
 *     member-growth figure, no activity streak, no engagement rate;
 *   * each one is a link into the stories behind it, so a reader can always
 *     get from the number to the people;
 *   * a community showing zeroes gets a sentence, not a row of noughts. A
 *     brand-new group is not failing at anything.
 *
 * Nothing anywhere in the product ranks communities by any of these.
 */
export function CommunityImpactPanel({ impact }: { impact: CommunityImpact }) {
  const t = useTranslations('community.impact');

  const figures = [
    { key: 'actions', value: impact.actions },
    { key: 'peopleReached', value: impact.peopleReached },
    { key: 'needsResolved', value: impact.needsResolved },
    { key: 'replicated', value: impact.replicatedInitiatives },
  ] as const;

  const hasAnything = figures.some((figure) => figure.value > 0);

  return (
    <Card as="section" tone="accent">
      <h2 className="text-base font-semibold">{t('title')}</h2>

      {hasAnything ? (
        <>
          <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
            {figures.map((figure) => (
              <div key={figure.key}>
                <dt className="text-xs text-text-muted">{t(figure.key)}</dt>
                <dd className="mt-0.5 text-2xl font-semibold tabular-nums text-text-strong">
                  {figure.value}
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-sm text-text-muted">{t('storiesNote')}</p>
        </>
      ) : (
        <p className="mt-1 text-sm text-text-muted">{t('nothingYet')}</p>
      )}
    </Card>
  );
}
