'use client';

import { useTranslations } from 'next-intl';
import { AlertIcon, CheckIcon } from '@/components/ui/icons';
import { Link } from '@/lib/i18n/navigation';
import { cn } from '@/lib/utils/cn';
import type { FormState } from '@/lib/forms/state';

/**
 * Renders a server action's form-level result.
 *
 * The state carries a translation key, not a sentence — see
 * `src/lib/forms/state.ts` — so this is where it finally becomes language.
 * `useTranslations()` with no namespace resolves the fully-qualified key the
 * action returned (`auth.errors.invalidCredentials`).
 *
 * Errors are `role="alert"` so a screen reader hears a failed submission
 * without having to go looking for it; successes are polite, because nothing
 * was lost and interrupting would be rude.
 */
export function FormMessage({ state }: { state: FormState }) {
  const t = useTranslations();

  if (state.status === 'idle' || !state.message) return null;

  const isError = state.status === 'error';

  return (
    <p
      role={isError ? 'alert' : 'status'}
      aria-live={isError ? 'assertive' : 'polite'}
      className={cn(
        'flex items-start gap-2 rounded-control border p-3 text-sm',
        isError
          ? 'border-danger bg-danger-subtle text-danger-text'
          : 'border-growth bg-growth-subtle text-growth-text',
      )}
    >
      <span className="mt-0.5 shrink-0 [&>svg]:size-4">
        {isError ? <AlertIcon /> : <CheckIcon />}
      </span>
      <span className="min-w-0">
        {t(state.message)}
        {/* Some refusals are not "try again". When the action knows where the
            fix lives, the message carries the way there rather than leaving
            somebody to find it. */}
        {state.action ? (
          <>
            {' '}
            <Link
              href={state.action.href}
              className="font-medium underline underline-offset-2"
            >
              {t(state.action.label)}
            </Link>
          </>
        ) : null}
      </span>
    </p>
  );
}

/**
 * Resolves a per-field error key, or `undefined` when the field is fine.
 * Kept next to `FormMessage` so both sides of a form use the same convention.
 */
export function useFieldError(state: FormState) {
  const t = useTranslations();
  return (field: string): string | undefined => {
    const key = state.fieldErrors?.[field];
    return key ? t(key) : undefined;
  };
}
