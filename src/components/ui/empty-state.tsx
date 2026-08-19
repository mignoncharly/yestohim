import type { ReactNode } from 'react';
import { cn } from '@/lib/utils/cn';

/**
 * Empty states carry a lot of weight in this product: for a long time, most
 * screens will be empty, and an empty screen is the first chance to explain
 * what the platform is actually for. They are written as invitations, never as
 * "no data".
 */
export interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
  /** `page` centres in the viewport; `inline` sits inside a card or column. */
  layout?: 'page' | 'inline';
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
  layout = 'inline',
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center rounded-card border border-dashed border-border-strong',
        'bg-surface-raised/60 px-6 text-center',
        layout === 'page' ? 'py-16 sm:py-24' : 'py-10',
        className,
      )}
    >
      {icon ? (
        <span className="mb-4 flex size-12 items-center justify-center rounded-full bg-accent-subtle text-accent-text [&>svg]:size-6">
          {icon}
        </span>
      ) : null}
      <h3 className="text-balance text-lg font-semibold">{title}</h3>
      {description ? (
        <p className="mt-2 max-w-prose text-pretty text-sm text-text-muted">{description}</p>
      ) : null}
      {action ? <div className="mt-6">{action}</div> : null}
    </div>
  );
}
