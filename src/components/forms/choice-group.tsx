'use client';

import { useId, useState } from 'react';
import { cn } from '@/lib/utils/cn';
import { CheckIcon } from '@/components/ui/icons';
import { FormError } from '@/components/ui/field';

export interface Choice {
  value: string;
  label: string;
}

/**
 * A bounded multi-select rendered as chips.
 *
 * Native checkboxes underneath, so the whole thing works without JavaScript,
 * submits as repeated form fields, and is keyboard- and screen-reader-complete
 * for free. The chip is the label; the input is visually hidden but never
 * removed from the accessibility tree.
 *
 * When the maximum is reached the remaining chips are disabled rather than
 * silently ignoring a click, and a live count says why — a limit someone
 * cannot see is just a control that stopped working.
 */
export function ChoiceGroup({
  name,
  legend,
  description,
  choices,
  defaultValue = [],
  max,
  maxReachedLabel,
  countLabel,
  error,
}: {
  name: string;
  legend: string;
  description?: string;
  choices: readonly Choice[];
  defaultValue?: readonly string[];
  max?: number;
  maxReachedLabel?: string;
  countLabel?: (selected: number) => string;
  error?: string | null;
}) {
  const id = useId();
  const [selected, setSelected] = useState<string[]>(() => [...defaultValue]);

  const atMax = max !== undefined && selected.length >= max;
  const describedBy = [description ? `${id}-description` : null, `${id}-count`]
    .filter(Boolean)
    .join(' ');

  function toggle(value: string, checked: boolean) {
    setSelected((current) =>
      checked ? [...current, value] : current.filter((item) => item !== value),
    );
  }

  return (
    <fieldset className="flex flex-col gap-3" aria-describedby={describedBy || undefined}>
      <legend className="text-sm font-medium text-text-strong">{legend}</legend>

      {description ? (
        <p id={`${id}-description`} className="text-sm text-text-muted">
          {description}
        </p>
      ) : null}

      <ul className="flex flex-wrap gap-2">
        {choices.map((choice) => {
          const isSelected = selected.includes(choice.value);
          const disabled = atMax && !isSelected;

          return (
            <li key={choice.value}>
              <label
                className={cn(
                  'flex cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-2',
                  'text-sm transition-colors duration-150 ease-gentle',
                  'has-[:focus-visible]:outline has-[:focus-visible]:outline-2',
                  'has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus-ring',
                  isSelected
                    ? 'border-accent bg-accent-subtle font-medium text-accent-text'
                    : 'border-border-strong text-text-default hover:border-text-muted',
                  disabled && 'cursor-not-allowed opacity-45',
                )}
              >
                <input
                  type="checkbox"
                  name={name}
                  value={choice.value}
                  defaultChecked={isSelected}
                  disabled={disabled}
                  onChange={(event) => toggle(choice.value, event.target.checked)}
                  className="sr-only"
                />
                <CheckIcon
                  className={cn('size-4 shrink-0', isSelected ? 'opacity-100' : 'opacity-0')}
                  aria-hidden
                />
                <span>{choice.label}</span>
              </label>
            </li>
          );
        })}
      </ul>

      {countLabel ? (
        <p id={`${id}-count`} aria-live="polite" className="text-xs text-text-muted">
          {countLabel(selected.length)}
          {atMax && maxReachedLabel ? ` · ${maxReachedLabel}` : ''}
        </p>
      ) : (
        <span id={`${id}-count`} className="sr-only" aria-live="polite">
          {atMax && maxReachedLabel ? maxReachedLabel : ''}
        </span>
      )}

      {error ? <FormError>{error}</FormError> : null}
    </fieldset>
  );
}
