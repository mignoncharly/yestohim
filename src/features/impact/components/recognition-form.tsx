'use client';

import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { ChoiceGroup } from '@/components/forms/choice-group';
import { FormMessage, useFieldError } from '@/components/forms/form-message';
import { SubmitButton } from '@/components/forms/submit-button';
import { Card } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Select, Textarea } from '@/components/ui/input';
import { IDLE_FORM_STATE } from '@/lib/forms/state';
import { RECOGNITION_QUALITIES, VISIBILITY_LEVELS } from '@/lib/validation/enums';
import { MAX_QUALITIES, MAX_RECOGNITION_LENGTH } from '@/lib/validation/impact';
import { createRecognitionAction } from '../actions';

/**
 * "Someone helped me."
 *
 * There is no rating control in this form and there is no numeric field behind
 * it. The qualities are a small closed set someone can point at, and the
 * substance is the sentence they write — reputation here is a human statement,
 * and the moment it becomes 4.8 out of 5 it stops being one.
 *
 * Nothing written here is visible to anyone else until the person it names
 * agrees, which is stated on the form rather than buried in a policy.
 */
export function RecognitionForm({
  locale,
  recipientProfileId,
  recipientName,
  impactId,
}: {
  locale: string;
  recipientProfileId: string;
  recipientName: string | null;
  impactId?: string;
}) {
  const t = useTranslations('recognition');
  const qualityLabels = useTranslations('taxonomy.recognitionQuality');
  const visibilityLabels = useTranslations('taxonomy.visibility');
  const onboarding = useTranslations('onboarding');

  const [state, formAction] = useActionState(createRecognitionAction, IDLE_FORM_STATE);
  const fieldError = useFieldError(state);

  if (state.status === 'success') {
    return (
      <Card as="section">
        <FormMessage state={state} />
      </Card>
    );
  }

  return (
    <Card as="section">
      <h2 className="mb-1 text-base font-semibold">
        {t('title', { name: recipientName ?? t('thisPerson') })}
      </h2>
      <p className="mb-4 text-sm text-text-muted">{t('consentNote')}</p>

      <form action={formAction} className="flex flex-col gap-5">
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="recipientProfileId" value={recipientProfileId} />
        {impactId ? <input type="hidden" name="impactId" value={impactId} /> : null}

        <FormMessage state={state} />

        <Field
          label={t('fields.message')}
          description={t('fields.messageHint')}
          error={fieldError('message')}
          required
        >
          {({ id, describedBy, invalid }) => (
            <Textarea
              id={id}
              name="message"
              rows={5}
              maxLength={MAX_RECOGNITION_LENGTH}
              required
              placeholder={t('fields.messagePlaceholder')}
              aria-describedby={describedBy}
              aria-invalid={invalid}
            />
          )}
        </Field>

        <ChoiceGroup
          name="qualities"
          legend={t('fields.qualities')}
          description={t('fields.qualitiesHint')}
          choices={RECOGNITION_QUALITIES.map((quality) => ({
            value: quality,
            label: qualityLabels(quality),
          }))}
          max={MAX_QUALITIES}
          error={fieldError('qualities')}
          countLabel={(selected) =>
            onboarding('selectedCount', { selected, max: MAX_QUALITIES })
          }
          maxReachedLabel={onboarding('maxReached', { max: MAX_QUALITIES })}
        />

        <Field label={t('fields.visibility')} error={fieldError('visibility')}>
          {({ id }) => (
            <Select id={id} name="visibility" defaultValue="public">
              {VISIBILITY_LEVELS.map((value) => (
                <option key={value} value={value}>
                  {visibilityLabels(value)}
                </option>
              ))}
            </Select>
          )}
        </Field>

        <div className="flex justify-end">
          <SubmitButton pendingLabel={t('pending')}>{t('submit')}</SubmitButton>
        </div>
      </form>
    </Card>
  );
}
