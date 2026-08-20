'use client';

import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { FormMessage } from '@/components/forms/form-message';
import { SubmitButton } from '@/components/forms/submit-button';
import { Card } from '@/components/ui/card';
import { IDLE_FORM_STATE } from '@/lib/forms/state';
import { setMatchingEnabledAction } from '../actions';

/**
 * Turning matching off.
 *
 * The copy is careful about what the switch does and does not do, because
 * people reasonably assume a privacy toggle hides them: it does not. Matching
 * only ever reorders requests they could already find, so turning it off costs
 * them suggestions and costs them nothing else. Saying that plainly is what
 * makes it a real choice rather than a reassuring one.
 */
export function MatchingPreference({
  locale,
  enabled,
}: {
  locale: string;
  enabled: boolean;
}) {
  const t = useTranslations('matching.settings');
  const tMatching = useTranslations('matching');
  const [state, action] = useActionState(setMatchingEnabledAction, IDLE_FORM_STATE);

  return (
    <Card as="section">
      <h2 className="text-base font-semibold">{t('title')}</h2>
      <p className="mt-1 text-pretty text-sm text-text-muted">{t('description')}</p>

      <form action={action} className="mt-4 flex flex-col gap-3">
        <input type="hidden" name="locale" value={locale} />
        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            name="enabled"
            defaultChecked={enabled}
            className="mt-0.5 size-4 shrink-0 rounded border-border-strong accent-[var(--accent)]"
          />
          <span>{t('enabled')}</span>
        </label>

        <p className="text-xs text-text-muted">{tMatching('privacy')}</p>

        <FormMessage state={state} />

        <div className="flex justify-end">
          <SubmitButton size="sm" pendingLabel={tMatching('working')}>
            {t('title')}
          </SubmitButton>
        </div>
      </form>
    </Card>
  );
}
