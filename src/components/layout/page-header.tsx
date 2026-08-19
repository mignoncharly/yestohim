import type { ReactNode } from 'react';
import { cn } from '@/lib/utils/cn';

/**
 * The single `h1` of a screen.
 *
 * Every page renders exactly one of these, so the heading level is decided in
 * one place and a screen-reader user always lands on a real page title after
 * following the skip link.
 */
export function PageHeader({
  title,
  description,
  action,
  className,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('mb-6 flex items-start justify-between gap-4 sm:mb-8', className)}>
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold sm:text-3xl">{title}</h1>
        {description ? (
          <p className="mt-2 max-w-prose text-pretty text-sm text-text-muted sm:text-base">
            {description}
          </p>
        ) : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}
