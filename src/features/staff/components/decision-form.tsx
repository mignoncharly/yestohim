'use client';

import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { FormMessage, useFieldError } from '@/components/forms/form-message';
import { SubmitButton } from '@/components/forms/submit-button';
import { Field, Textarea } from '@/components/ui';
import { decideCaseAction } from '@/features/staff/actions';
import { IDLE_FORM_STATE } from '@/lib/forms/state';

/**
 * The decision.
 *
 * Both buttons submit the same form, so the reason is written before either
 * choice is made rather than being an optional afterthought on the destructive
 * one. Removal is `formAction`-less and named, so nothing here can be
 * triggered by pressing Enter in the textarea: the default submit is the
 * harmless one.
 */
export function DecisionForm({ caseId, locale }: { caseId: string; locale: string }) {
  const t = useTranslations('staff');
  const [state, action] = useActionState(decideCaseAction, IDLE_FORM_STATE);
  const errorFor = useFieldError(state);

  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="caseId" value={caseId} />

      <Field
        label={t('resolution')}
        description={t('resolutionHint')}
        error={errorFor('resolution')}
        required
      >
        {({ id, describedBy, invalid }) => (
          <Textarea
            id={id}
            name="resolution"
            rows={3}
            required
            maxLength={2000}
            aria-describedby={describedBy}
            aria-invalid={invalid}
          />
        )}
      </Field>

      <FormMessage state={state} />

      <div className="flex flex-wrap gap-3">
        <SubmitButton
          name="action"
          value="none"
          variant="secondary"
          pendingLabel={t('working')}
        >
          {t('actions.dismiss')}
        </SubmitButton>
        <SubmitButton
          name="action"
          value="remove_content"
          variant="danger"
          pendingLabel={t('working')}
        >
          {t('actions.remove')}
        </SubmitButton>
      </div>

      <p className="text-xs text-text-muted">{t('actions.dismissHint')}</p>
      <p className="text-xs text-text-muted">{t('actions.removeHint')}</p>
    </form>
  );
}
