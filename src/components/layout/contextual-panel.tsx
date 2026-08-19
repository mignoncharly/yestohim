import { useTranslations } from 'next-intl';
import { Card } from '@/components/ui/card';
import {
  HeartIcon,
  HelpingHandIcon,
  CompassIcon,
  RepeatIcon,
  SeedlingIcon,
  SparkIcon,
} from '@/components/ui/icons';
import { cn } from '@/lib/utils/cn';

/**
 * The third desktop column.
 *
 * The roadmap reserves this space for community trends. There is no community
 * data yet, and inventing some would be exactly the vanity-metric habit this
 * product exists to avoid — so until Phase 8 fills it, the panel explains the
 * loop the whole platform is built around. That is real content: the six steps
 * below are the product, and a newcomer reading them on the home screen is
 * better served than by an empty "trends" box.
 */
const STEPS = [
  { key: 'need', Icon: HelpingHandIcon },
  { key: 'help', Icon: HeartIcon },
  { key: 'impact', Icon: SparkIcon },
  { key: 'recognition', Icon: SeedlingIcon },
  { key: 'discovery', Icon: CompassIcon },
  { key: 'replication', Icon: RepeatIcon },
] as const;

export function ContextualPanel({ className }: { className?: string }) {
  const t = useTranslations('loop');

  return (
    <aside
      aria-label={t('title')}
      className={cn(
        // Hidden below xl: a tablet has no room for a third column, and
        // squeezing one in is how a desktop layout becomes a stretched phone.
        'hidden xl:block xl:w-80 xl:shrink-0',
        'sticky top-14 h-[calc(100dvh-3.5rem)] overflow-y-auto px-6 py-8',
        className,
      )}
    >
      <Card tone="flat" padded={false} className="p-5">
        <h2 className="text-sm font-semibold text-text-strong">{t('title')}</h2>
        <p className="mt-1 text-sm text-text-muted">{t('intro')}</p>

        <ol className="mt-5 flex flex-col gap-4">
          {STEPS.map(({ key, Icon }, index) => (
            <li key={key} className="relative flex gap-3">
              {/* The thread between steps: the loop is continuous, not a list
                  of unrelated features. */}
              {index < STEPS.length - 1 ? (
                <span
                  aria-hidden
                  className="absolute left-[0.9375rem] top-8 h-[calc(100%-0.5rem)] w-px bg-border-subtle"
                />
              ) : null}

              <span className="relative flex size-8 shrink-0 items-center justify-center rounded-full bg-accent-subtle text-accent-text">
                <Icon className="size-4" />
              </span>

              <div className="min-w-0 pt-1">
                <p className="text-sm font-medium text-text-strong">
                  {t(`steps.${key}.title`)}
                </p>
                <p className="mt-0.5 text-sm text-text-muted">
                  {t(`steps.${key}.description`)}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </Card>
    </aside>
  );
}
