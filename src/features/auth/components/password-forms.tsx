'use client';

import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { FormMessage, useFieldError } from '@/components/forms/form-message';
import { SubmitButton } from '@/components/forms/submit-button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { IDLE_FORM_STATE } from '@/lib/forms/state';
import { MIN_PASSWORD_LENGTH } from '@/lib/validation/auth';
import { forgotPasswordAction, resetPasswordAction } from '../actions';

export function ForgotPasswordForm({ locale }: { locale: string }) {
  const t = useTranslations('auth');
  const [state, formAction] = useActionState(forgotPasswordAction, IDLE_FORM_STATE);
  const fieldError = useFieldError(state);

  // The success message is intentionally the same whether or not an account
  // exists, so there is nothing left to do here either way.
  if (state.status === 'success') {
    return <FormMessage state={state} />;
  }

  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="locale" value={locale} />

      <FormMessage state={state} />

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

      <SubmitButton block pendingLabel={t('forgotPassword.pending')}>
        {t('forgotPassword.submit')}
      </SubmitButton>
    </form>
  );
}

export function ResetPasswordForm({ locale }: { locale: string }) {
  const t = useTranslations('auth');
  const [state, formAction] = useActionState(resetPasswordAction, IDLE_FORM_STATE);
  const fieldError = useFieldError(state);

  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="locale" value={locale} />

      <FormMessage state={state} />

      <Field
        label={t('fields.newPassword')}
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

      <Field
        label={t('fields.confirmPassword')}
        error={fieldError('confirmPassword')}
        required
      >
        {({ id, describedBy, invalid }) => (
          <Input
            id={id}
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            required
            aria-describedby={describedBy}
            aria-invalid={invalid}
          />
        )}
      </Field>

      <SubmitButton block pendingLabel={t('resetPassword.pending')}>
        {t('resetPassword.submit')}
      </SubmitButton>
    </form>
  );
}
