import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/utils/cn';

export type BadgeTone = 'neutral' | 'accent' | 'growth' | 'warning' | 'danger';

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: 'bg-surface-sunken text-text-muted border-border-subtle',
  accent: 'bg-accent-subtle text-accent-text border-transparent',
  growth: 'bg-growth-subtle text-growth-text border-transparent',
  warning: 'bg-warning-subtle text-warning-text border-transparent',
  danger: 'bg-danger-subtle text-danger-text border-transparent',
};

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
  icon?: ReactNode;
}

/**
 * A tag: an impact area, a trust state, a community type.
 *
 * Badges describe *what something is about*. They are never awards, never
 * counts of admiration, and never granted for activity volume.
 */
export function Badge({ tone = 'neutral', icon, className, children, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1',
        'text-xs font-medium whitespace-nowrap',
        TONE_CLASSES[tone],
        className,
      )}
      {...props}
    >
      {icon ? <span className="[&>svg]:size-3.5">{icon}</span> : null}
      {children}
    </span>
  );
}
