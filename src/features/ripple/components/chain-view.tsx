import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Link } from '@/lib/i18n/navigation';
import { cn } from '@/lib/utils/cn';
import type { ChainNode } from '../queries';

/**
 * The lineage: where this came from, and what came of it.
 *
 * Karl → Hamburg → Berlin → Munich, drawn as a single indented column. Depth
 * is shown by indentation and a connecting line rather than by a tree layout,
 * because indentation degrades gracefully to a narrow screen and a tree does
 * not.
 *
 * Each entry names the person and the place, because "a homework table in
 * Hamburg" is the interesting part. What it deliberately does not show is how
 * many descendants each branch has: a count beside each node turns a lineage
 * into a competition between branches.
 */
export function ChainView({
  ancestors,
  descendants,
  currentTitle,
}: {
  ancestors: readonly ChainNode[];
  descendants: readonly ChainNode[];
  currentTitle: string;
}) {
  const t = useTranslations('ripple.chain');

  if (ancestors.length === 0 && descendants.length === 0) return null;

  return (
    <Card as="section">
      <h2 className="text-base font-semibold">{t('title')}</h2>
      <p className="mt-1 text-sm text-text-muted">{t('intro')}</p>

      <ol className="mt-4 flex flex-col gap-1">
        {ancestors.map((node) => (
          <ChainRow key={node.impactId} node={node} indent={0} tone="ancestor" />
        ))}

        <li className="flex items-center gap-2 rounded-control bg-surface-sunken px-3 py-2">
          <span className="size-2 shrink-0 rounded-full bg-accent" aria-hidden />
          <span className="min-w-0 truncate text-sm font-semibold text-text-strong">
            {currentTitle}
          </span>
          <Badge tone="accent">{t('thisOne')}</Badge>
        </li>

        {descendants.map((node) => (
          <ChainRow key={node.impactId} node={node} indent={node.depth} tone="descendant" />
        ))}
      </ol>
    </Card>
  );
}

function ChainRow({
  node,
  indent,
  tone,
}: {
  node: ChainNode;
  indent: number;
  tone: 'ancestor' | 'descendant';
}) {
  const t = useTranslations('ripple.chain');

  return (
    <li
      className="flex items-center gap-2 px-3 py-2"
      // Capped so a deep chain cannot indent itself off a phone screen.
      style={{ paddingLeft: `${0.75 + Math.min(indent, 4) * 1.1}rem` }}
    >
      <span
        aria-hidden
        className={cn(
          'size-2 shrink-0 rounded-full',
          tone === 'ancestor' ? 'bg-border-strong' : 'bg-growth',
        )}
      />
      <div className="min-w-0 flex-1">
        <Link
          href={`/impact/${node.impactId}`}
          className="block truncate text-sm font-medium hover:underline"
        >
          {node.title}
        </Link>
        <p className="truncate text-xs text-text-muted">
          {[node.authorName ?? t('someone'), node.city].filter(Boolean).join(' · ')}
        </p>
      </div>
    </li>
  );
}
