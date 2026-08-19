import type { ElementType, HTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/utils/cn';

/**
 * The card is the product's basic surface: gently rounded, generously spaced,
 * quiet border, no heavy chrome. Explicitly not a dashboard tile.
 */
export interface CardProps extends HTMLAttributes<HTMLElement> {
  /**
   * The element to render. Restricted on purpose: a card is a container, and
   * the surrounding markup decides which one is correct — `li` inside a list,
   * `article` for a self-contained story.
   */
  as?: 'div' | 'article' | 'section' | 'li';
  /** `flat` sits on the page, `raised` lifts for foreground content. */
  tone?: 'flat' | 'raised' | 'accent';
  padded?: boolean;
}

const TONE_CLASSES = {
  flat: 'bg-surface-raised border border-border-subtle',
  raised: 'bg-surface-raised border border-border-subtle shadow-card',
  accent: 'bg-surface-accent border border-transparent',
} as const;

export function Card({
  as = 'div',
  tone = 'flat',
  padded = true,
  className,
  children,
  ...props
}: CardProps) {
  // Widened for JSX: a union of intrinsic tags makes TypeScript intersect
  // their prop types, which no single element can satisfy. The `as` prop
  // itself stays narrow, so call sites are still checked.
  const Component = as as ElementType;

  return (
    <Component
      className={cn(
        'rounded-card',
        TONE_CLASSES[tone],
        padded && 'p-5 sm:p-6',
        className,
      )}
      {...props}
    >
      {children}
    </Component>
  );
}

export function CardHeader({
  title,
  description,
  action,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('mb-4 flex items-start justify-between gap-4', className)}>
      <div className="min-w-0">
        <h3 className="text-base font-semibold">{title}</h3>
        {description ? (
          <p className="mt-1 text-sm text-text-muted">{description}</p>
        ) : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}
