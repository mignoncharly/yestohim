'use client';

import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { FormMessage, useFieldError } from '@/components/forms/form-message';
import { SubmitButton } from '@/components/forms/submit-button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Link } from '@/lib/i18n/navigation';
import { IDLE_FORM_STATE } from '@/lib/forms/state';
import { MIN_PASSWORD_LENGTH } from '@/lib/validation/auth';
import { signUpAction } from '../actions';

export function SignUpForm({ locale }: { locale: string }) {
  const t = useTranslations('auth');
  const [state, formAction] = useActionState(signUpAction, IDLE_FORM_STATE);
  const fieldError = useFieldError(state);

  // On success the form is replaced by the "check your inbox" message: there
  // is nothing useful left to do on this screen, and leaving the fields there
  // invites a second submission.
  if (state.status === 'success') {
    return <FormMessage state={state} />;
  }

  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="locale" value={locale} />

      <FormMessage state={state} />

      <Field
        label={t('fields.displayName')}
        description={t('fields.displayNameHint')}
        error={fieldError('displayName')}
        required
      >
        {({ id, describedBy, invalid }) => (
          <Input
            id={id}
            name="displayName"
            type="text"
            autoComplete="name"
            required
            aria-describedby={describedBy}
            aria-invalid={invalid}
          />
        )}
      </Field>

      <Field label={t('fields.email')} error={fieldError('email')} required>
        {({ id, describedBy, invalid }) => (
          <Input
            id={id}
            name="email"
            type="email"
            autoComplete="email"
            required
            aria-describedby={describedBy}
            aria-invalid={invalid}
          />
        )}
      </Field>

      <Field
        label={t('fields.password')}
        description={t('fields.passwordHint', { min: MIN_PASSWORD_LENGTH })}
        error={fieldError('password')}
        required
      >
        {({ id, describedBy, invalid }) => (
          <Input
            id={id}
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={MIN_PASSWORD_LENGTH}
            required
            aria-describedby={describedBy}
            aria-invalid={invalid}
          />
        )}
      </Field>

      {/* Unticked by default. A pre-ticked consent box is not consent. */}
      <label className="flex items-start gap-3 text-sm text-text-default">
        <input
          type="checkbox"
          name="acceptedTerms"
          required
          className="mt-0.5 size-4 shrink-0 rounded border-border-strong accent-[var(--accent)]"
          aria-describedby={state.fieldErrors?.acceptedTerms ? 'terms-error' : undefined}
        />
        <span>
          {t.rich('signUp.terms', {
            terms: (chunks) => (
              <Link href="/terms" className="font-medium text-accent-text underline underline-offset-2">
                {chunks}
              </Link>
            ),
            privacy: (chunks) => (
              <Link href="/privacy" className="font-medium text-accent-text underline underline-offset-2">
                {chunks}
              </Link>
            ),
          })}
        </span>
      </label>
      {fieldError('acceptedTerms') ? (
        <p id="terms-error" role="alert" className="text-xs font-medium text-danger-text">
          {fieldError('acceptedTerms')}
        </p>
      ) : null}

      <SubmitButton block pendingLabel={t('signUp.pending')}>
        {t('signUp.submit')}
      </SubmitButton>
    </form>
  );
}
