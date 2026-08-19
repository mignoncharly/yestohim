import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { buttonClassName } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { getSessionProfile } from '@/features/auth/session';
import { ConfirmationPanel } from '@/features/impact/components/confirmation-panel';
import { ImpactView } from '@/features/impact/components/impact-view';
import { RecognitionList } from '@/features/impact/components/recognition-list';
import { getImpactDetail } from '@/features/impact/queries';
import { ReactionBar } from '@/features/feed/components/reaction-bar';
import { getMyReactions, getReactionSummary } from '@/features/feed/queries';
import { ChainView } from '@/features/ripple/components/chain-view';
import { ReplicatePanel } from '@/features/ripple/components/replicate-panel';
import { RippleView } from '@/features/ripple/components/ripple-view';
import {
  getAncestors,
  getDescendants,
  getMyReplication,
  getRipple,
} from '@/features/ripple/queries';
import { listImpactsByAuthor } from '@/features/impact/queries';
import { Link } from '@/lib/i18n/navigation';
import { uuidSchema } from '@/lib/validation/common';

interface ImpactPageProps {
  params: Promise<{ locale: string; id: string }>;
}

/**
 * One Impact Story.
 *
 * Whether this page exists at all is Row Level Security's answer, not this
 * file's: a story the viewer may not read simply does not come back, and a
 * hidden story and a nonexistent one produce the same 404. Distinguishing them
 * would confirm that a private story about a named person exists.
 */
export async function generateMetadata({ params }: ImpactPageProps): Promise<Metadata> {
  const { locale, id } = await params;
  const parsed = uuidSchema.safeParse(id);
  if (!parsed.success) return {};

  const impact = await getImpactDetail(parsed.data);
  if (!impact) return {};

  const t = await getTranslations({ locale, namespace: 'impact' });

  return {
    title: impact.title,
    description: impact.story.slice(0, 160),
    // Only a published, public story is even a candidate for indexing, and
    // even then the decision belongs to the public-surface work in Phase 8.
    robots:
      impact.visibility === 'public' && impact.status === 'published'
        ? undefined
        : { index: false, follow: false },
    openGraph: {
      title: impact.title,
      // Deliberately not the photographs: an OG image is fetched by every chat
      // app that sees the link, which would put a private bucket object behind
      // a cache nobody here controls.
      description: t('shareDescription'),
    },
  };
}

export default async function ImpactPage({ params }: ImpactPageProps) {
  const { locale, id } = await params;
  setRequestLocale(locale);

  const parsed = uuidSchema.safeParse(id);
  if (!parsed.success) notFound();

  const [impact, viewer] = await Promise.all([getImpactDetail(parsed.data), getSessionProfile()]);
  if (!impact) notFound();

  const isAuthor = viewer?.id === impact.authorId;
  const [t, reactions, myReactions, ripple, ancestors, descendants, myReplication] =
    await Promise.all([
      getTranslations({ locale, namespace: 'impact' }),
      getReactionSummary(impact.id),
      getMyReactions(impact.id, viewer?.id ?? null),
      getRipple(impact.id),
      getAncestors(impact.id),
      getDescendants(impact.id),
      getMyReplication(impact.id, viewer?.id ?? null),
    ]);

  // Only the viewer's own published stories can be pointed at as a replica,
  // and the database checks that again before it will draw the edge.
  const myStories =
    viewer && !isAuthor
      ? (await listImpactsByAuthor(viewer.id, { limit: 20 }))
          .filter((story) => story.status === 'published')
          .map((story) => ({ id: story.id, title: story.title }))
      : [];

  return (
    <div className="flex flex-col gap-6">
      <ImpactView impact={impact} isAuthor={isAuthor} />

      {/* Four separate statements about what this action did, never summed
          into a score. The author sees them too — they are feedback, not a
          verdict — but cannot react to their own story. */}
      <ReactionBar
        locale={locale}
        impactId={impact.id}
        summary={reactions}
        mine={myReactions}
        disabled={!viewer || isAuthor}
      />

      <ConfirmationPanel locale={locale} impact={impact} viewerId={viewer?.id ?? null} />

      {/* What came of this: the figures, then the lineage they are drawn
          from. Both show only what this reader is allowed to follow. */}
      <RippleView figures={ripple} />

      <ChainView
        ancestors={ancestors}
        descendants={descendants}
        currentTitle={impact.title}
      />

      {/* Replication is the form of impact this product most wants more of,
          so the invitation sits with the story rather than behind a menu. */}
      {viewer && !isAuthor ? (
        <ReplicatePanel
          locale={locale}
          impactId={impact.id}
          mine={myReplication}
          myStories={myStories}
        />
      ) : null}

      <RecognitionList recognitions={impact.recognitions} />

      {/* Anyone but the author can say what this meant to them. The author
          cannot, and the database refuses a self-recognition regardless. */}
      {viewer && !isAuthor ? (
        <Card as="section">
          <h2 className="text-base font-semibold">{t('recogniseCta.title')}</h2>
          <p className="mt-1 text-sm text-text-muted">{t('recogniseCta.description')}</p>
          <Link
            href={`/impact/${impact.id}/recognise`}
            className={buttonClassName({ variant: 'secondary', className: 'mt-4' })}
          >
            {t('recogniseCta.action')}
          </Link>
        </Card>
      ) : null}

      {isAuthor ? (
        <div className="flex justify-center border-t border-border-subtle pt-6">
          <Link
            href={`/impact/${impact.id}/edit`}
            className={buttonClassName({ variant: 'secondary' })}
          >
            {t('edit.title')}
          </Link>
        </div>
      ) : null}
    </div>
  );
}
