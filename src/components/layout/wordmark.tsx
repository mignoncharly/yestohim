import { useTranslations } from 'next-intl';
import { Link } from '@/lib/i18n/navigation';
import { cn } from '@/lib/utils/cn';

/**
 * The mark: one action at the centre, spreading outwards.
 *
 * It is the whole product in a glyph — a single thing someone did, and the
 * rings it makes in other people's lives — which is why it is drawn here
 * rather than pulled from an icon set.
 *
 * `labelClassName` exists because the two places the wordmark appears disagree
 * about the name: the sidebar hides it while it is a narrow icon rail, the
 * mobile header always shows it.
 */
export function Wordmark({ labelClassName }: { labelClassName?: string }) {
  const t = useTranslations('app');

  return (
    <Link
      href="/"
      className="flex items-center gap-2 font-semibold text-text-strong"
    >
      <span
        aria-hidden
        className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-on-accent"
      >
        <svg
          viewBox="0 0 24 24"
          className="size-5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
        >
          <circle cx="12" cy="12" r="2.2" />
          <circle cx="12" cy="12" r="6" opacity="0.6" />
          <circle cx="12" cy="12" r="9.5" opacity="0.3" />
        </svg>
      </span>
      <span className={cn('truncate', labelClassName)}>{t('name')}</span>
    </Link>
  );
}
