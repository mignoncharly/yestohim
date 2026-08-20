import { getTranslations } from 'next-intl/server';
import { Badge } from '@/components/ui/badge';
import { buttonClassName } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { SubmitButton } from '@/components/forms/submit-button';
import { Link } from '@/lib/i18n/navigation';
import { dismissMatchAction } from '../actions';
import type { NeedMatch } from '../queries';

/**
 * "You may be able to help."
 *
 * Every card says why it is there, and every reason is a fact about the person
 * reading it: you speak this language, you said you help with this, you are in
 * this city. Nothing about the requester appears in the explanation — the
 * roadmap's "do not expose all private internal signals" read the only way it
 * can be read on a platform where half the requests are anonymous.
 *
 * The dismiss control is next to the link and the same size as it, because a
 * recommendation somebody cannot easily refuse is not a recommendation.
 */
export async function MatchList({
  locale,
  matches,
}: {
  locale: string;
  matches: NeedMatch[];
}) {
  const t = await getTranslations({ locale, namespace: 'matching' });

  if (matches.length === 0) return null;

  return (
    <section className="flex flex-col gap-3">
      <div>
        <h2 className="text-base font-semibold text-text-strong">{t('title')}</h2>
        <p className="mt-1 text-sm text-text-muted">{t('description')}</p>
      </div>

      <ul className="flex flex-col gap-3">
        {matches.map((match) => (
          <Card as="li" key={match.needId} className="flex flex-col gap-3">
            <div>
              <Link
                href={`/needs/${match.needId}?from=match`}
                className="font-medium text-text-strong hover:underline"
              >
                {match.title}
              </Link>
              <p className="mt-1 line-clamp-2 text-sm text-text-muted">{match.description}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-text-muted">{t('why')}:</span>
              {match.reasons.map((reason) => (
                <Badge key={reason} tone="neutral">
                  {t(`reasons.${reason}`)}
                </Badge>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Link
                href={`/needs/${match.needId}?from=match`}
                className={buttonClassName({ variant: 'secondary', size: 'sm' })}
              >
                {t('view')}
              </Link>

              <form action={dismissMatchAction}>
                <input type="hidden" name="locale" value={locale} />
                <input type="hidden" name="needId" value={match.needId} />
                <SubmitButton variant="quiet" size="sm" pendingLabel={t('working')}>
                  {t('dismiss')}
                </SubmitButton>
              </form>
            </div>
          </Card>
        ))}
      </ul>

      <p className="text-xs text-text-muted">{t('privacy')}</p>
    </section>
  );
}
