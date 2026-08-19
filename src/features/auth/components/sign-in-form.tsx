'use client';

import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { FormMessage, useFieldError } from '@/components/forms/form-message';
import { SubmitButton } from '@/components/forms/submit-button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Link } from '@/lib/i18n/navigation';
import { IDLE_FORM_STATE } from '@/lib/forms/state';
import { signInAction } from '../actions';

export function SignInForm({ locale, next }: { locale: string; next?: string }) {
  const t = useTranslations('auth');
  const [state, formAction] = useActionState(signInAction, IDLE_FORM_STATE);
  const fieldError = useFieldError(state);

  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="locale" value={locale} />
      {next ? <input type="hidden" name="next" value={next} /> : null}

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

      <Field label={t('fields.password')} error={fieldError('password')} required>
        {({ id, describedBy, invalid }) => (
          <Input
            id={id}
            name="password"
            type="password"
            autoComplete="current-password"
            required
            aria-describedby={describedBy}
            aria-invalid={invalid}
          />
        )}
      </Field>

      <div className="flex justify-end">
        <Link
          href="/forgot-password"
          className="text-sm font-medium text-accent-text underline underline-offset-2"
        >
          {t('signIn.forgot')}
        </Link>
      </div>

      <SubmitButton block pendingLabel={t('signIn.pending')}>
        {t('signIn.submit')}
      </SubmitButton>
    </form>
  );
}
