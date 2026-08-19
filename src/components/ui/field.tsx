'use client';

import { useId, type ReactNode } from 'react';
import { cn } from '@/lib/utils/cn';
import { AlertIcon } from './icons';

/**
 * Field wires a label, a description and an error message to a control and
 * returns the ids the control needs. Doing this in one place is what keeps
 * `aria-describedby` and `aria-invalid` from being forgotten per-form.
 */
export interface FieldRenderProps {
  id: string;
  describedBy: string | undefined;
  invalid: boolean;
}

export interface FieldProps {
  label: string;
  description?: string;
  /** Translated message. Presence marks the control invalid. */
  error?: string | null;
  /** Rendered instead of the "optional" hint when a field is required. */
  required?: boolean;
  optionalLabel?: string;
  className?: string;
  children: (props: FieldRenderProps) => ReactNode;
}

export function Field({
  label,
  description,
  error,
  required = false,
  optionalLabel,
  className,
  children,
}: FieldProps) {
  const id = useId();
  const descriptionId = description ? `${id}-description` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [descriptionId, errorId].filter(Boolean).join(' ') || undefined;

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className="flex items-baseline justify-between gap-3 text-sm font-medium text-text-strong">
        <span>{label}</span>
        {!required && optionalLabel ? (
          <span className="text-xs font-normal text-text-muted">{optionalLabel}</span>
        ) : null}
      </label>

      {description ? (
        <p id={descriptionId} className="text-xs text-text-muted">
          {description}
        </p>
      ) : null}

      {children({ id, describedBy, invalid: Boolean(error) })}

      {error ? <FormError id={errorId}>{error}</FormError> : null}
    </div>
  );
}

export function FormError({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <p
      id={id}
      role="alert"
      className="flex items-start gap-1.5 text-xs font-medium text-danger-text"
    >
      <AlertIcon className="mt-px size-3.5 shrink-0" />
      <span>{children}</span>
    </p>
  );
}
