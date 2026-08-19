'use client';

import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { FormMessage, useFieldError } from '@/components/forms/form-message';
import { SubmitButton } from '@/components/forms/submit-button';
import { Card } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Select } from '@/components/ui/input';
import { Link } from '@/lib/i18n/navigation';
import { buttonClassName } from '@/components/ui/button';
import { IDLE_FORM_STATE } from '@/lib/forms/state';
import { resolveNeedAction, transitionNeedAction } from '../actions';
import type { NeedDetail } from '../queries';

/**
 * Closing the loop.
 *
 * Resolving a Need requires naming the Impact Story it produced — the database
 * refuses it otherwise, and refuses a story from anyone who did not take part.
 * That requirement is the join between the two pillars: without it a Need
 * quietly becomes "done" and the evidence the platform exists to collect never
 * gets written.
 *
 * The candidates offered here are exactly the stories the requester or one of
 * their accepted helpers wrote, so the common case is one click.
 */
export function ResolutionPanel({
  locale,
  need,
  candidates,
}: {
  locale: string;
  need: NeedDetail;
  candidates: readonly { id: string; title: string }[];
}) {
  const t = useTranslations('need.resolve');
  const [state, formAction] = useActionState(resolveNeedAction, IDLE_FORM_STATE);
  const fieldError = useFieldError(state);

  if (need.status === 'resolved') {
    return (
      <Card as="section" tone="accent">
        <h2 className="text-base font-semibold">{t('resolvedTitle')}</h2>
        <p className="mt-1 text-sm text-text-muted">{t('resolvedBody')}</p>
        {need.resolvedImpactId ? (
          <Link
            href={`/impact/${need.resolvedImpactId}`}
            className={buttonClassName({ variant: 'secondary', size: 'sm', className: 'mt-4' })}
          >
            {t('readStory')}
          </Link>
        ) : null}
      </Card>
    );
  }

  return (
    <Card as="section" tone="accent">
      <h2 className="text-base font-semibold">{t('title')}</h2>
      <p className="mt-1 text-sm text-text-muted">{t('description')}</p>

      {candidates.length === 0 ? (
        <>
          <p className="mt-4 text-sm text-text-muted">{t('noStoryYet')}</p>
          <Link
            href="/impact/new"
            className={buttonClassName({ variant: 'primary', size: 'sm', className: 'mt-3' })}
          >
            {t('writeStory')}
          </Link>
        </>
      ) : (
        <form action={formAction} className="mt-4 flex flex-col gap-4">
          <input type="hidden" name="locale" value={locale} />
          <input type="hidden" name="needId" value={need.id} />

          <FormMessage state={state} />

          <Field label={t('chooseStory')} error={fieldError('impactId')}>
            {({ id }) => (
              <Select id={id} name="impactId" required>
                {candidates.map((candidate) => (
                  <option key={candidate.id} value={candidate.id}>
                    {candidate.title}
                  </option>
                ))}
              </Select>
            )}
          </Field>

          <div className="flex justify-end">
            <SubmitButton variant="growth" pendingLabel={t('pending')}>
              {t('submit')}
            </SubmitButton>
          </div>
        </form>
      )}

      {/* Not every request ends in a documented impact, and pretending
          otherwise would push people to invent one. Closing is a first-class
          ending, not a failure state. */}
      <form action={transitionNeedAction} className="mt-4 border-t border-border-subtle pt-4">
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="needId" value={need.id} />
        <input type="hidden" name="status" value="closed" />
        <SubmitButton variant="quiet" size="sm" pendingLabel={t('pending')}>
          {t('closeWithout')}
        </SubmitButton>
      </form>
    </Card>
  );
}
