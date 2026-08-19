import { useFormatter, useTranslations } from 'next-intl';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { TrustStatePill } from '@/components/ui/status-pill';
import { PrivacyIndicator } from '@/components/ui/privacy-indicator';
import { Link } from '@/lib/i18n/navigation';
import { getPublicAvatarUrl } from '@/features/profiles/avatar';
import type { ImpactSummary } from '../queries';

/**
 * A story in a list.
 *
 * Carries what the action was, who did it and how well it is attested — and
 * nothing about how popular it is. There is no reaction count and no comment
 * count on this card, because a list that shows those becomes a ranking the
 * moment someone reads two of them side by side.
 */
export function ImpactCard({
  impact,
  showStatus = false,
}: {
  impact: ImpactSummary;
  /** Only on the author's own list, where drafts are visible. */
  showStatus?: boolean;
}) {
  const t = useTranslations('impact');
  const categoryLabels = useTranslations('taxonomy.impactCategory');
  const format = useFormatter();

  const location = [impact.city, impact.region].filter(Boolean).join(' · ');
  const excerpt = impact.story.length > 220 ? `${impact.story.slice(0, 220).trimEnd()}…` : impact.story;

  return (
    <Card as="li" tone="flat" className="transition-colors hover:border-border-strong">
      <div className="flex flex-wrap items-center gap-2">
        <TrustStatePill state={impact.trustState} />
        {impact.categorySlug ? (
          <Badge tone="accent">{categoryLabels(impact.categorySlug)}</Badge>
        ) : null}
        {showStatus ? (
          <>
            <PrivacyIndicator visibility={impact.visibility} />
            {impact.status !== 'published' ? (
              <Badge tone="warning">{t(`status.${impact.status}`)}</Badge>
            ) : null}
          </>
        ) : null}
      </div>

      <h3 className="mt-3 text-lg font-semibold">
        <Link href={`/impact/${impact.id}`} className="hover:underline">
          {impact.title}
        </Link>
      </h3>

      <p className="mt-2 text-pretty text-sm text-text-muted">{excerpt}</p>

      <div className="mt-4 flex flex-wrap items-center gap-3 text-xs text-text-muted">
        <span className="flex items-center gap-2">
          <Avatar
            src={getPublicAvatarUrl(impact.authorAvatarPath)}
            name={impact.authorName}
            fallbackLabel={t('unknownAuthor')}
            size="sm"
          />
          {impact.authorName ?? t('unknownAuthor')}
        </span>
        {impact.happenedOn ? (
          <span>{format.dateTime(new Date(impact.happenedOn), { dateStyle: 'medium' })}</span>
        ) : null}
        {location ? <span>{location}</span> : null}
      </div>
    </Card>
  );
}
