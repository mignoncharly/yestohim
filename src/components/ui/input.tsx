import type { InputHTMLAttributes, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';
import { cn } from '@/lib/utils/cn';

/**
 * Shared control surface. 16px minimum font size on mobile so iOS does not zoom
 * the viewport when a field receives focus.
 */
const CONTROL_CLASSES =
  'w-full rounded-control border border-border-strong bg-surface-raised px-3 py-2.5 ' +
  'text-base sm:text-sm text-text-strong placeholder:text-text-muted ' +
  'transition-colors duration-150 ease-gentle ' +
  'hover:border-text-muted ' +
  'disabled:cursor-not-allowed disabled:bg-surface-sunken disabled:opacity-70 ' +
  'aria-[invalid=true]:border-danger';

export type InputProps = InputHTMLAttributes<HTMLInputElement>;

export function Input({ className, ...props }: InputProps) {
  return <input className={cn(CONTROL_CLASSES, 'min-h-11', className)} {...props} />;
}

export type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement>;

export function Textarea({ className, rows = 5, ...props }: TextareaProps) {
  return (
    <textarea rows={rows} className={cn(CONTROL_CLASSES, 'resize-y', className)} {...props} />
  );
}

export type SelectProps = SelectHTMLAttributes<HTMLSelectElement>;

/**
 * A native select on purpose: it is accessible, keyboard-complete and uses the
 * platform picker on mobile, which no custom listbox matches.
 */
export function Select({ className, children, ...props }: SelectProps) {
  return (
    <select className={cn(CONTROL_CLASSES, 'min-h-11 appearance-none pr-9', className)} {...props}>
      {children}
    </select>
  );
}
