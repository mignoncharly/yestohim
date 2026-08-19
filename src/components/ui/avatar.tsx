import Image from 'next/image';
import { cn } from '@/lib/utils/cn';

const SIZE_CLASSES = {
  sm: 'size-8 text-xs',
  md: 'size-10 text-sm',
  lg: 'size-14 text-base',
  xl: 'size-20 text-xl',
} as const;

const SIZE_PIXELS = { sm: 32, md: 40, lg: 56, xl: 80 } as const;

export interface AvatarProps {
  /** Public URL of the avatar, or null when the person has not set one. */
  src?: string | null;
  /** The person's display name; also the source of the initials fallback. */
  name?: string | null;
  /** Shown when no name is known yet (a profile before onboarding). */
  fallbackLabel: string;
  size?: keyof typeof SIZE_CLASSES;
  className?: string;
}

/**
 * Derives at most two initials.
 *
 * Uses `Intl.Segmenter` so that scripts where a "letter" is more than one code
 * unit are not sliced in half — a name is the first thing this product shows
 * about a person, and mangling it is not acceptable.
 */
export function initialsFrom(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean).slice(0, 2);
  return words
    .map((word) => {
      const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
      const [first] = segmenter.segment(word);
      return first?.segment.toLocaleUpperCase() ?? '';
    })
    .join('');
}

export function Avatar({ src, name, fallbackLabel, size = 'md', className }: AvatarProps) {
  const label = name?.trim() || fallbackLabel;
  const initials = name?.trim() ? initialsFrom(name) : '';

  return (
    <span
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full',
        'bg-accent-subtle font-semibold text-accent-text select-none',
        SIZE_CLASSES[size],
        className,
      )}
    >
      {src ? (
        <Image
          src={src}
          alt={label}
          width={SIZE_PIXELS[size]}
          height={SIZE_PIXELS[size]}
          className="size-full object-cover"
        />
      ) : (
        <span aria-hidden>{initials}</span>
      )}
      {src ? null : <span className="sr-only">{label}</span>}
    </span>
  );
}
