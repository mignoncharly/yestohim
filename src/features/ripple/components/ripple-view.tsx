import { useTranslations } from 'next-intl';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils/cn';
import type { RippleFigures } from '../queries';

/**
 * The Ripple.
 *
 *     1 original action
 *       ↓ 7 people reached
 *       ↓ 3 people inspired
 *       ↓ 4 replicated initiatives
 *       ↓ 31 additional people reached
 *
 * Drawn as concentric rings rather than a network graph, for three reasons:
 * it reads the same on a phone as on a desktop, it needs no layout engine and
 * no graph database, and it says the right thing — the shape of spreading
 * outwards from one action, rather than a diagram of who is connected to whom.
 * A network graph would invite the reading "look how central this person is",
 * which is the reading this product least wants.
 *
 * The four figures stay apart. Adding them into one "total reach" would turn
 * four different facts — helped, moved, copied, reached — into a score, and a
 * score is the thing every principle in `prompt.md` is written against.
 *
 * The rings are sized by step, never by magnitude: a story that reached four
 * hundred people does not get a bigger circle than one that reached four.
 */
export function RippleView({
  figures,
  className,
  title,
  intro,
  nothingYet,
}: {
  figures: RippleFigures;
  className?: string;
  /**
   * Overrides for the profile, where the same four figures are about a person
   * rather than about one action. The shape of the claim is identical — four
   * separate facts, no total — so the component is shared rather than copied;
   * only the sentence around it changes.
   */
  title?: string;
  intro?: string;
  nothingYet?: string;
}) {
  const t = useTranslations('ripple');

  const steps = [
    { key: 'direct', value: figures.directPeople },
    { key: 'inspired', value: figures.inspiredPeople },
    { key: 'replicated', value: figures.replicatedInitiatives },
    { key: 'indirect', value: figures.indirectPeople },
  ] as const;

  const spread = steps.some((step) => step.value > 0);

  return (
    <Card as="section" tone="accent" className={className}>
      <h2 className="text-base font-semibold">{title ?? t('title')}</h2>

      {!spread ? (
        <p className="mt-1 text-sm text-text-muted">{nothingYet ?? t('nothingYet')}</p>
      ) : (
        <>
          <p className="mt-1 text-sm text-text-muted">{intro ?? t('intro')}</p>

          <div className="mt-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-6">
            <Rings />

            <ol className="flex min-w-0 flex-1 flex-col gap-3">
              <li className="flex items-baseline gap-3">
                <span className="w-14 shrink-0 text-right text-lg font-semibold tabular-nums text-text-strong">
                  1
                </span>
                <span className="text-sm text-text-default">{t('origin')}</span>
              </li>

              {steps.map((step) => (
                <li key={step.key} className="flex items-baseline gap-3">
                  <span
                    className={cn(
                      'w-14 shrink-0 text-right text-lg font-semibold tabular-nums',
                      step.value > 0 ? 'text-accent-text' : 'text-text-muted',
                    )}
                  >
                    {step.value}
                  </span>
                  <span className="min-w-0 text-sm text-text-default">
                    {t(`steps.${step.key}`, { count: step.value })}
                  </span>
                </li>
              ))}
            </ol>
          </div>

          <p className="mt-5 text-xs text-text-muted">{t('visibilityNote')}</p>
        </>
      )}
    </Card>
  );
}

/**
 * One action, spreading outwards. The same mark as the product's own logo,
 * which is not a coincidence — this is what the whole thing is about.
 */
function Rings() {
  return (
    <svg
      viewBox="0 0 120 120"
      className="mx-auto size-28 shrink-0 sm:mx-0"
      aria-hidden
      focusable="false"
    >
      <circle cx="60" cy="60" r="56" className="fill-none stroke-accent" strokeWidth="1.5" opacity="0.18" />
      <circle cx="60" cy="60" r="40" className="fill-none stroke-accent" strokeWidth="1.5" opacity="0.35" />
      <circle cx="60" cy="60" r="24" className="fill-none stroke-accent" strokeWidth="1.5" opacity="0.6" />
      <circle cx="60" cy="60" r="8" className="fill-accent" />
    </svg>
  );
}
