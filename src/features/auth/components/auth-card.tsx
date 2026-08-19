import type { ReactNode } from 'react';
import { Card } from '@/components/ui/card';

/**
 * The frame every authentication screen shares: a title, a sentence of
 * context, the form, and one line pointing at the other door.
 *
 * The `footer` is always a way out — sign-in offers sign-up, sign-up offers
 * sign-in, a reset offers going back. Nobody should reach a dead end while
 * trying to get into the product.
 */
export function AuthCard({
  title,
  description,
  children,
  footer,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-semibold">{title}</h1>
        {description ? (
          <p className="mt-2 text-pretty text-sm text-text-muted">{description}</p>
        ) : null}
      </div>

      <Card tone="raised">{children}</Card>

      {footer ? <p className="text-center text-sm text-text-muted">{footer}</p> : null}
    </div>
  );
}
