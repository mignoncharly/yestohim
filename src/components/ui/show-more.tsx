import { buttonClassName } from './button';
import { Link } from '@/lib/i18n/navigation';

/**
 * Continuing a list.
 *
 * The product's stance on attention decides the shape of this control. A list
 * that replenishes itself as you approach the bottom is designed so that
 * stopping requires a decision; here, continuing is the thing that takes one.
 * So: a link, clicked deliberately, never a scroll listener.
 *
 * It navigates rather than appending, and that is a deliberate second choice.
 * Appending would need a client component holding a growing array, and the
 * page would stop being addressable — two people could not compare what they
 * were looking at, and a reader who followed a link out and came back would
 * land at the top again. A cursor in the URL is a position somebody can share
 * and return to.
 *
 * `startHref` appears only once the reader has moved: a "back to the start"
 * link on the first page is a control that does nothing.
 */
export function ShowMore({
  href,
  label,
  startHref,
  startLabel,
}: {
  /** Null when there is nothing after this page. */
  href: string | null;
  label: string;
  startHref?: string;
  startLabel?: string;
}) {
  if (!href && !startHref) return null;

  return (
    <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
      {startHref && startLabel ? (
        <Link href={startHref} className={buttonClassName({ variant: 'quiet', size: 'sm' })}>
          {startLabel}
        </Link>
      ) : null}

      {href ? (
        <Link href={href} className={buttonClassName({ variant: 'secondary', size: 'sm' })}>
          {label}
        </Link>
      ) : null}
    </div>
  );
}
