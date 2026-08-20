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
import { ReportDialog } from '@/features/safety/components/report-dialog';
import { ShareCard } from '@/features/sharing/components/share-card';
import { isShareable } from '@/features/sharing/shareable';
import { absoluteUrl } from '@/lib/env';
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
    // One predicate decides indexing, Open Graph and the share buttons alike.
    // Writing the condition three times would mean three chances to write it
    // slightly differently, and the different one would be the leak.
    robots: isShareable(impact) ? undefined : { index: false, follow: false },
    alternates: isShareable(impact)
      ? { canonical: `/${locale}/impact/${impact.id}` }
      : undefined,
    openGraph: isShareable(impact)
      ? {
          type: 'article',
          title: impact.title,
          // Deliberately not the photographs: they live in a private bucket
          // behind signed URLs, and an OG image is cached by every service
          // that touches the link. `opengraph-image.tsx` draws a card from
          // the action instead.
          description: t('shareDescription'),
          url: absoluteUrl(`/${locale}/impact/${impact.id}`),
          publishedTime: impact.publishedAt ?? undefined,
          // Referenced explicitly, and only here. Next's `opengraph-image`
          // file convention would attach this tag to every story under the
          // route, including ones that may not be shared.
          images: [
            {
              url: absoluteUrl(`/${locale}/impact/${impact.id}/share-image`),
              width: 1200,
              height: 630,
              alt: impact.title,
            },
          ],
        }
      : undefined,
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

  const shareable = isShareable(impact);
  const peopleReached = impact.beneficiaries.reduce(
    (total, beneficiary) => total + (beneficiary.peopleCount ?? 0),
    0,
  );

  return (
    <div className="flex flex-col gap-6">
      {/*
        Structured data only for a story that is genuinely public. Schema.org
        is a machine-readable copy of the page, so it must never describe
        something the page would not show a stranger.
      */}
      {shareable ? (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              '@context': 'https://schema.org',
              '@type': 'Article',
              headline: impact.title,
              datePublished: impact.publishedAt ?? undefined,
              author: impact.authorName
                ? { '@type': 'Person', name: impact.authorName }
                : undefined,
              url: absoluteUrl(`/${locale}/impact/${impact.id}`),
            }),
          }}
        />
      ) : null}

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

      {/* Offered only when the story may actually leave this product. */}
      {shareable ? (
        <ShareCard
          url={absoluteUrl(`/${locale}/impact/${impact.id}`)}
          headline={
            peopleReached > 0
              ? t('sharing.reached', { count: peopleReached })
              : impact.title
          }
          attribution={
            impact.authorName
              ? t('sharing.initiatedBy', { name: impact.authorName })
              : t('sharing.initiatedBySomeone')
          }
        />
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

      {/* A fabricated Impact Story is one of the eight things `file_report`
          accepts and, until Phase 16, one of the seven with nowhere to say so.
          Quiet and last, like every other report control. */}
      {viewer && !isAuthor ? (
        <div className="flex justify-center border-t border-border-subtle pt-6">
          <ReportDialog locale={locale} entityType="impact" entityId={impact.id} />
        </div>
      ) : null}
    </div>
  );
}
