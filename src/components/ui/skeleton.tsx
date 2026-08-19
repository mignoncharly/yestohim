import { cn } from '@/lib/utils/cn';

/**
 * Loading placeholder.
 *
 * Marked `aria-hidden` and paired with a live-region status by the caller:
 * a screen reader should hear "loading", not a description of grey rectangles.
 */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn('shimmer rounded-control', className)} />;
}

export function SkeletonText({ lines = 3, className }: { lines?: number; className?: string }) {
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      {Array.from({ length: lines }, (_, index) => (
        <Skeleton
          key={index}
          className={cn('h-3.5', index === lines - 1 ? 'w-2/3' : 'w-full')}
        />
      ))}
    </div>
  );
}
