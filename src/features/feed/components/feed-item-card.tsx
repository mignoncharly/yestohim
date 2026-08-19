import { useFormatter, useTranslations } from 'next-intl';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { NeedStatusPill, TrustStatePill } from '@/components/ui/status-pill';
import { CheckIcon, HeartIcon, RepeatIcon, SparkIcon, HelpingHandIcon } from '@/components/ui/icons';
import { Link } from '@/lib/i18n/navigation';
import { getPublicAvatarUrl } from '@/features/profiles/avatar';
import type { FeedItem } from '../queries';

const EVENT_ICON: Record<string, (props: { className?: string }) => React.ReactNode> = {
  'impact.created': SparkIcon,
  'need.created': HelpingHandIcon,
  'need.resolved': CheckIcon,
  'recognition.created': HeartIcon,
  'impact.replicated': RepeatIcon,
};

/**
 * One item in the feed.
 *
 * The event type is stated in words at the top — "asked for help", "documented
 * an impact", "a request was answered" — because a feed of mixed content types
 * that all look alike makes a request for help read like an announcement, and
 * those are not the same thing.
 *
 * There is no reaction count, no comment count and no relevance score on this
 * card. The ranking is not something the reader should be invited to game, and
 * a visible score would make it one.
 */
export function FeedItemCard({ item }: { item: FeedItem }) {
  const t = useTranslations('feed');
  const categoryLabels = useTranslations('taxonomy.impactCategory');
  const format = useFormatter();

  const Icon = EVENT_ICON[item.eventType] ?? SparkIcon;
  const href =
    item.entityType === 'need'
      ? `/needs/${item.entityId}`
      : item.entityType === 'impact'
        ? `/impact/${item.entityId}`
        : null;

  const location = [item.city, item.region].filter(Boolean).join(' · ');
  const body = item.body && item.body.length > 200
    ? `${item.body.slice(0, 200).trimEnd()}…`
    : item.body;

  return (
    <Card as="li" tone="flat" className="transition-colors hover:border-border-strong">
      <div className="flex items-center gap-2 text-xs font-medium text-text-muted">
        <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-accent-subtle text-accent-text">
          <Icon className="size-3.5" />
        </span>
        <span>{t(`events.${item.eventType.replace('.', '_')}`)}</span>
        <span aria-hidden>·</span>
        <span>{format.relativeTime(new Date(item.occurredAt))}</span>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {item.impactTrustState ? <TrustStatePill state={item.impactTrustState} /> : null}
        {item.needStatus ? <NeedStatusPill status={item.needStatus} /> : null}
        {item.needUrgency === 'urgent' ? (
          <Badge tone="warning">{t('urgent')}</Badge>
        ) : null}
        {item.categorySlug ? (
          <Badge tone="accent">{categoryLabels(item.categorySlug)}</Badge>
        ) : null}
      </div>

      {item.title ? (
        <h3 className="mt-3 text-lg font-semibold">
          {href ? (
            <Link href={href} className="hover:underline">
              {item.title}
            </Link>
          ) : (
            item.title
          )}
        </h3>
      ) : null}

      {body ? <p className="mt-2 text-pretty text-sm text-text-muted">{body}</p> : null}

      <div className="mt-4 flex flex-wrap items-center gap-3 text-xs text-text-muted">
        {/* No actor line at all when the id is masked. An anonymous request
            shows nothing rather than a greyed-out placeholder. */}
        {item.actorId ? (
          <Link
            href={`/people/${item.actorId}`}
            className="flex items-center gap-2 hover:text-text-strong"
          >
            <Avatar
              src={getPublicAvatarUrl(item.actorAvatarPath)}
              name={item.actorName}
              fallbackLabel={t('someone')}
              size="sm"
            />
            {item.actorName ?? t('someone')}
          </Link>
        ) : item.entityType === 'need' ? (
          <span>{t('askedAnonymously')}</span>
        ) : null}
        {location ? <span>{location}</span> : null}
      </div>
    </Card>
  );
}
