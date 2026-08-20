import type { z } from 'zod';

/**
 * The single shape every server action returns to a form.
 *
 * Messages are translation keys, never sentences. The server does not know
 * which language the person reads — the client does, and it renders the key.
 * This is the mechanism that keeps the "no hardcoded copy" rule true across
 * the network boundary and not just inside components.
 */
export interface FormState {
  status: 'idle' | 'error' | 'success';
  /** Key for a message about the submission as a whole. */
  message?: string;
  /** Keys per field name, for inline errors. */
  fieldErrors?: Record<string, string>;
  /**
   * A way out of the error, when there is one.
   *
   * Some refusals are not "try again" but "go and do this other thing first" —
   * the age attestation is the clearest case. Telling somebody what is wrong
   * without telling them where to fix it is how a correct error message
   * becomes a dead end. `label` is a translation key like `message`; `href` is
   * an in-app path that the locale-aware `Link` resolves.
   */
  action?: { href: string; label: string };
}

export const IDLE_FORM_STATE: FormState = { status: 'idle' };

export function formError(message: string, fieldErrors?: Record<string, string>): FormState {
  return { status: 'error', message, fieldErrors };
}

/** An error the person can act on, with the one place that acts on it. */
export function formErrorWithAction(
  message: string,
  action: { href: string; label: string },
): FormState {
  return { status: 'error', message, action };
}

export function formSuccess(message?: string): FormState {
  return { status: 'success', message };
}

/**
 * Turns a Zod failure into per-field translation keys.
 *
 * Only the first error per field is kept: showing someone three complaints
 * about one input at once is noise, and they can only fix one thing first
 * anyway. Errors with no path (a cross-field `refine`) become the form-level
 * message.
 */
export function fromZodError(error: z.ZodError, fallbackMessage: string): FormState {
  const fieldErrors: Record<string, string> = {};
  let formMessage: string | undefined;

  for (const issue of error.issues) {
    const field = issue.path[0];
    if (typeof field === 'string') {
      fieldErrors[field] ??= issue.message;
    } else {
      formMessage ??= issue.message;
    }
  }

  return {
    status: 'error',
    message: formMessage ?? fallbackMessage,
    fieldErrors: Object.keys(fieldErrors).length > 0 ? fieldErrors : undefined,
  };
}
