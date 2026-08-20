'use client';

import { useActionState, useState } from 'react';
import { useTranslations } from 'next-intl';
import { FormMessage } from '@/components/forms/form-message';
import { SubmitButton } from '@/components/forms/submit-button';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { IDLE_FORM_STATE } from '@/lib/forms/state';
import { revokeYearAction, shareYearAction } from '../actions';

/**
 * Turning a year into a link, and taking it back.
 *
 * The description says exactly what the link contains, because the whole
 * premise of the artifact is that it carries figures and nothing else — no
 * titles, no names, no stories — and somebody deciding whether to post it on
 * LinkedIn deserves to know that before they do rather than after.
 *
 * When private stories were excluded from the count, it says so and says how
 * many. A number that quietly omits things is a number that will later be
 * described as wrong.
 */
export function YearShare({
  locale,
  year,
  token,
  revoked,
  excludedCount,
}: {
  locale: string;
  year: number;
  token: string | null;
  revoked: boolean;
  /** Private or unshareable stories left out of the shared figures. */
  excludedCount: number;
}) {
  const t = useTranslations('year.share');
  const [shareState, share] = useActionState(shareYearAction, IDLE_FORM_STATE);
  const [revokeState, revoke] = useActionState(revokeYearAction, IDLE_FORM_STATE);
  const [copied, setCopied] = useState(false);

  const live = Boolean(token) && !revoked;
  const url = token ? `${origin()}/${locale}/y/${token}` : null;

  return (
    <Card as="section">
      <h2 className="text-base font-semibold text-text-strong">{t('title')}</h2>
      <p className="mt-1 text-pretty text-sm text-text-muted">{t('description')}</p>

      {excludedCount > 0 ? (
        <p className="mt-2 text-xs text-text-muted">
          {t('excluded', { count: excludedCount })}
        </p>
      ) : null}

      <FormMessage state={shareState.status !== 'idle' ? shareState : revokeState} />

      {live && url ? (
        <div className="mt-4 flex flex-col gap-3">
          <code className="overflow-x-auto rounded-control bg-surface-sunken p-3 text-xs">
            {url}
          </code>
          <div className="flex flex-wrap gap-3">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={async () => {
                await navigator.clipboard.writeText(url);
                setCopied(true);
              }}
            >
              {copied ? t('copied') : t('copy')}
            </Button>

            <form action={revoke}>
              <input type="hidden" name="locale" value={locale} />
              <input type="hidden" name="year" value={year} />
              <SubmitButton variant="quiet" size="sm" pendingLabel={t('working')}>
                {t('revoke')}
              </SubmitButton>
            </form>
          </div>
        </div>
      ) : (
        <form action={share} className="mt-4">
          <input type="hidden" name="locale" value={locale} />
          <input type="hidden" name="year" value={year} />
          <SubmitButton size="sm" pendingLabel={t('working')}>
            {t('create')}
          </SubmitButton>
        </form>
      )}
    </Card>
  );
}

function origin(): string {
  return typeof window === 'undefined' ? '' : window.location.origin;
}
