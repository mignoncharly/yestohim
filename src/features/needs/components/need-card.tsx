import { useFormatter, useTranslations } from 'next-intl';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { NeedStatusPill } from '@/components/ui/status-pill';
import { PrivacyIndicator } from '@/components/ui/privacy-indicator';
import { Link } from '@/lib/i18n/navigation';
import { getPublicAvatarUrl } from '@/features/profiles/avatar';
import type { NeedSummary } from '../queries';

const URGENCY_TONE = {
  flexible: 'neutral',
  soon: 'accent',
  urgent: 'warning',
} as const;

/**
 * A Need in a list.
 *
 * Deliberately the same weight of card as an Impact Story: same size, same
 * typography, same prominence. A request for help that looked like a smaller
 * object than an accomplishment would say something the product does not mean.
 *
 * When the Need is anonymous there is no author line at all — not a greyed-out
 * one, and not a placeholder avatar with a real name behind it.
 */
export function NeedCard({
  need,
  showStatus = false,
}: {
  need: NeedSummary;
  /** On the requester's own list, where closed and withdrawn are visible. */
  showStatus?: boolean;
}) {
  const t = useTranslations('need');
  const categoryLabels = useTranslations('taxonomy.impactCategory');
  const urgencyLabels = useTranslations('taxonomy.needUrgency');
  const format = useFormatter();

  const location = need.isRemote
    ? t('remote')
    : [need.city, need.region].filter(Boolean).join(' · ');

  const excerpt =
    need.description.length > 200
      ? `${need.description.slice(0, 200).trimEnd()}…`
      : need.description;

  return (
    <Card as="li" tone="flat" className="transition-colors hover:border-border-strong">
      <div className="flex flex-wrap items-center gap-2">
        <NeedStatusPill status={need.status} />
        <Badge tone={URGENCY_TONE[need.urgency]}>{urgencyLabels(need.urgency)}</Badge>
        {need.categorySlug ? (
          <Badge tone="accent">{categoryLabels(need.categorySlug)}</Badge>
        ) : null}
        {showStatus ? <PrivacyIndicator visibility={need.visibility} /> : null}
      </div>

      <h3 className="mt-3 text-lg font-semibold">
        <Link href={`/needs/${need.id}`} className="hover:underline">
          {need.title}
        </Link>
      </h3>

      <p className="mt-2 text-pretty text-sm text-text-muted">{excerpt}</p>

      <div className="mt-4 flex flex-wrap items-center gap-3 text-xs text-text-muted">
        {need.isAnonymous ? (
          <span>{t('askedAnonymously')}</span>
        ) : (
          <span className="flex items-center gap-2">
            <Avatar
              src={getPublicAvatarUrl(need.authorAvatarPath)}
              name={need.authorName}
              fallbackLabel={t('someone')}
              size="sm"
            />
            {need.authorName ?? t('someone')}
          </span>
        )}
        {location ? <span>{location}</span> : null}
        <span>{format.relativeTime(new Date(need.createdAt))}</span>
      </div>
    </Card>
  );
}
