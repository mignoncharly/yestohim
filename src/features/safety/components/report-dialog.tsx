'use client';

import { useActionState, useState } from 'react';
import { useTranslations } from 'next-intl';
import { FormMessage, useFieldError } from '@/components/forms/form-message';
import { SubmitButton } from '@/components/forms/submit-button';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Select, Textarea } from '@/components/ui/input';
import { IDLE_FORM_STATE } from '@/lib/forms/state';
import { REPORT_REASONS, type REPORTABLE_ENTITY_TYPES } from '@/lib/validation/enums';
import { reportAction } from '../actions';

/**
 * Reporting something.
 *
 * A quiet control rather than a prominent one. A report button competing for
 * attention with the story it sits under teaches people to reach for it, and
 * a queue full of reflex reports is a queue that buries the real ones.
 *
 * Nothing here promises removal. It says a person will look, because that is
 * what actually happens — every serious decision in this product needs a
 * human, and telling somebody their report will "take it down" would be a
 * promise the system does not make.
 */
export function ReportDialog({
  locale,
  entityType,
  entityId,
}: {
  locale: string;
  entityType: (typeof REPORTABLE_ENTITY_TYPES)[number];
  entityId: string;
}) {
  const t = useTranslations('safety.report');
  const reasons = useTranslations('taxonomy.reportReason');
  const [open, setOpen] = useState(false);
  const [state, formAction] = useActionState(reportAction, IDLE_FORM_STATE);
  const fieldError = useFieldError(state);

  return (
    <>
      <Button variant="quiet" size="sm" onClick={() => setOpen(true)}>
        {t('trigger')}
      </Button>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={t('title')}
        description={t('description')}
        closeLabel={t('close')}
      >
        {state.status === 'success' ? (
          <FormMessage state={state} />
        ) : (
          <form action={formAction} className="flex flex-col gap-4">
            <input type="hidden" name="locale" value={locale} />
            <input type="hidden" name="entityType" value={entityType} />
            <input type="hidden" name="entityId" value={entityId} />

            <FormMessage state={state} />

            <Field label={t('reason')} error={fieldError('reason')}>
              {({ id }) => (
                <Select id={id} name="reason" defaultValue="other" required>
                  {REPORT_REASONS.map((reason) => (
                    <option key={reason} value={reason}>
                      {reasons(reason)}
                    </option>
                  ))}
                </Select>
              )}
            </Field>

            <Field
              label={t('details')}
              description={t('detailsHint')}
              optionalLabel={t('optional')}
              error={fieldError('details')}
            >
              {({ id }) => <Textarea id={id} name="details" rows={3} maxLength={2000} />}
            </Field>

            <p className="text-xs text-text-muted">{t('humanNote')}</p>

            <div className="flex justify-end">
              <SubmitButton pendingLabel={t('pending')}>{t('submit')}</SubmitButton>
            </div>
          </form>
        )}
      </Dialog>
    </>
  );
}
