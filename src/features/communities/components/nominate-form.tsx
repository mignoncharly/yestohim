'use client';

import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { ChoiceGroup } from '@/components/forms/choice-group';
import { FormMessage, useFieldError } from '@/components/forms/form-message';
import { SubmitButton } from '@/components/forms/submit-button';
import { Card } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Input, Textarea } from '@/components/ui/input';
import { IDLE_FORM_STATE } from '@/lib/forms/state';
import { RECOGNITION_QUALITIES } from '@/lib/validation/enums';
import { MAX_QUALITIES, MAX_RECOGNITION_LENGTH } from '@/lib/validation/impact';
import { nominateHeroAction } from '../actions';

/**
 * "Someone deserves recognition."
 *
 * The form is short because everything it asks for is about a person who has
 * not agreed to be here: a name, an address to write to, and what they did.
 * Nothing else. No photo, no phone number, no "how do you know them".
 *
 * The consent notice is not fine print at the bottom. It is the first thing
 * under the heading, because the single most important fact about this form is
 * that nothing it produces is visible to anyone — not to the community, not to
 * other members, not on any page — until the person named arrives and says
 * yes. Somebody writing this should know that before they start typing.
 */
export function NominateHeroForm({ locale }: { locale: string }) {
  const t = useTranslations('community.nominate');
  const qualityLabels = useTranslations('taxonomy.recognitionQuality');
  const onboarding = useTranslations('onboarding');

  const [state, formAction] = useActionState(nominateHeroAction, IDLE_FORM_STATE);
  const fieldError = useFieldError(state);

  if (state.status === 'success') {
    return (
      <Card as="section">
        <FormMessage state={state} />
        <p className="mt-3 text-sm text-text-muted">{t('afterSending')}</p>
      </Card>
    );
  }

  return (
    <Card as="section">
      <h2 className="text-base font-semibold">{t('formTitle')}</h2>

      <p className="mt-2 rounded-control bg-surface-sunken p-3 text-sm text-text-default">
        {t('consentNotice')}
      </p>

      <form action={formAction} className="mt-4 flex flex-col gap-5">
        <input type="hidden" name="locale" value={locale} />

        <FormMessage state={state} />

        <Field
          label={t('fields.name')}
          description={t('fields.nameHint')}
          error={fieldError('nomineeName')}
          required
        >
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              name="nomineeName"
              required
              aria-describedby={describedBy}
              aria-invalid={invalid}
            />
          )}
        </Field>

        <Field
          label={t('fields.email')}
          description={t('fields.emailHint')}
          error={fieldError('nomineeEmail')}
          required
        >
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              name="nomineeEmail"
              type="email"
              required
              aria-describedby={describedBy}
              aria-invalid={invalid}
            />
          )}
        </Field>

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

        <div className="flex justify-end">
          <SubmitButton pendingLabel={t('pending')}>{t('submit')}</SubmitButton>
        </div>
      </form>
    </Card>
  );
}
