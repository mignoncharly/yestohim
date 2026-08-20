import { Card } from '@/components/ui/card';
import { Skeleton, SkeletonText } from '@/components/ui/skeleton';

/**
 * What a list looks like while it is being fetched.
 *
 * The `Skeleton` primitive was built in Phase 1 and had zero importers for
 * seventeen phases. There was no `loading.tsx` in any route segment and no
 * `<Suspense>` anywhere, which meant the story page awaited seven queries
 * before a single byte reached the browser — a blank tab, then everything.
 *
 * The shapes are approximate on purpose. A skeleton that matches the final
 * layout exactly costs a second implementation of every screen and goes stale
 * the first time somebody moves a card; what it has to convey is "this is a
 * page of cards and it is nearly here", which two rectangles do.
 *
 * `aria-hidden` on every shape, with one live region carrying the word
 * "loading". A screen reader should hear that, not a description of grey
 * rectangles — and it hears it once rather than eight times.
 */
export function ListSkeleton({ rows = 4, label }: { rows?: number; label: string }) {
  return (
    <div className="flex flex-col gap-4">
      <span role="status" aria-live="polite" className="sr-only">
        {label}
      </span>

      <div aria-hidden className="flex flex-col gap-2">
        <Skeleton className="h-7 w-48" />
        <Skeleton className="h-4 w-72 max-w-full" />
      </div>

      <ul aria-hidden className="flex flex-col gap-4">
        {Array.from({ length: rows }, (_, index) => (
          <Card as="li" key={index}>
            <div className="flex items-center gap-3">
              <Skeleton className="size-10 rounded-full" />
              <Skeleton className="h-4 w-32" />
            </div>
            <Skeleton className="mt-4 h-5 w-3/4" />
            <SkeletonText lines={2} className="mt-3" />
          </Card>
        ))}
      </ul>
    </div>
  );
}

/** The same idea for a page built from a few panels rather than a list. */
export function PanelSkeleton({ panels = 3, label }: { panels?: number; label: string }) {
  return (
    <div className="flex flex-col gap-6">
      <span role="status" aria-live="polite" className="sr-only">
        {label}
      </span>

      <div aria-hidden className="flex flex-col gap-2">
        <Skeleton className="h-7 w-56" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>

      {Array.from({ length: panels }, (_, index) => (
        <Card key={index} aria-hidden>
          <Skeleton className="h-5 w-40" />
          <SkeletonText lines={3} className="mt-4" />
        </Card>
      ))}
    </div>
  );
}
