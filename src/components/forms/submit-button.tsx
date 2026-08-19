'use client';

import { useFormStatus } from 'react-dom';
import { Button, type ButtonProps } from '@/components/ui/button';

/**
 * A submit button that knows whether its own form is in flight.
 *
 * `useFormStatus` reads the status of the nearest enclosing form, so this works
 * without every form threading a `pending` flag down to it. Disabling during
 * submission is not cosmetic — a double-submitted sign-up creates a second
 * account attempt and a double-submitted profile save races itself.
 */
export function SubmitButton({
  children,
  pendingLabel,
  ...props
}: ButtonProps & { pendingLabel: string }) {
  const { pending } = useFormStatus();

  return (
    <Button type="submit" variant="primary" disabled={pending} aria-busy={pending} {...props}>
      {pending ? pendingLabel : children}
    </Button>
  );
}
