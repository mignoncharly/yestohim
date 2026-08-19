'use client';

import { useTranslations } from 'next-intl';
import { HeartIcon, RepeatIcon, SeedlingIcon, HelpingHandIcon } from '@/components/ui/icons';
import { cn } from '@/lib/utils/cn';
import { REACTION_TYPES, type ReactionType } from '@/lib/validation/enums';
import { toggleReactionAction } from '../actions';
import type { ReactionSummary } from '../queries';

const ICONS: Record<ReactionType, (props: { className?: string }) => React.ReactNode> = {
  helped_someone: HeartIcon,
  inspired_me: SeedlingIcon,
  want_to_help: HelpingHandIcon,
  replicated: RepeatIcon,
};

/**
 * Reactions, without a Like.
 *
 * Four buttons that each say a different thing, and none of them is a score.
 * The counts sit next to their own label rather than being added together,
 * because "three people said this inspired them and one said they replicated
 * it" is information, while "4" is a leaderboard entry.
 *
 * A zero renders as nothing at all. Showing "0" invites the comparison the
 * whole design is trying not to make; the button simply reads as an invitation
 * until somebody has taken it.
 *
 * `want_to_help` is the one that matters most and the reason these are stored
 * separately: it is not applause, it is a person raising their hand.
 */
export function ReactionBar({
  locale,
  impactId,
  summary,
  mine,
  disabled = false,
}: {
  locale: string;
  impactId: string;
  summary: ReactionSummary;
  mine: readonly ReactionType[];
  /** True when nobody is signed in: the labels still explain what they mean. */
  disabled?: boolean;
}) {
  const t = useTranslations('taxonomy.reactionType');
  const labels = useTranslations('reactions');

  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label={labels('groupLabel')}>
      {REACTION_TYPES.map((reaction) => {
        const Icon = ICONS[reaction];
        const count = summary[reaction];
        const active = mine.includes(reaction);

        return (
          <form key={reaction} action={toggleReactionAction}>
            <input type="hidden" name="locale" value={locale} />
            <input type="hidden" name="impactId" value={impactId} />
            <input type="hidden" name="reaction" value={reaction} />
            <button
              type="submit"
              disabled={disabled}
              aria-pressed={active}
              title={disabled ? labels('signInToReact') : undefined}
              className={cn(
                'flex items-center gap-1.5 rounded-full border px-3 py-1.5',
                'text-sm transition-colors duration-150 ease-gentle',
                active
                  ? 'border-accent bg-accent-subtle font-medium text-accent-text'
                  : 'border-border-strong text-text-muted hover:border-text-muted hover:text-text-strong',
                disabled && 'cursor-not-allowed opacity-60',
              )}
            >
              <Icon className="size-4 shrink-0" />
              <span>{t(reaction)}</span>
              {/* A zero is not shown. There is nothing to compare yet. */}
              {count > 0 ? (
                <span className="tabular-nums text-xs text-text-muted">{count}</span>
              ) : null}
            </button>
          </form>
        );
      })}
    </div>
  );
}
