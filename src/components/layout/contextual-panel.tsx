import { Suspense } from 'react';
import { getTranslations } from 'next-intl/server';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import {
  HeartIcon,
  HelpingHandIcon,
  CompassIcon,
  RepeatIcon,
  SeedlingIcon,
  SparkIcon,
} from '@/components/ui/icons';
import { getSessionProfile } from '@/features/auth/session';
import { listMembershipsOf } from '@/features/communities/queries';
import { getNeedsNear } from '@/features/feed/queries';
import { getProfileDetail } from '@/features/profiles/queries';
import { Link } from '@/lib/i18n/navigation';
import { cn } from '@/lib/utils/cn';

/**
 * The third desktop column.
 *
 * The roadmap reserves this space for community activity and local trends. For
 * six phases it held a static explainer of the product loop with a comment
 * saying "until Phase 8 fills it" — and Phase 8 shipped without touching it.
 * Phase 18's job was to decide rather than to defer again.
 *
 * The decision: **it depends on who is reading.**
 *
 * For somebody signed in, the panel is what the roadmap asked for — the groups
 * they belong to and the requests near them. Both are things they can act on
 * from wherever they happen to be, which is the only justification a
 * persistent column has.
 *
 * For somebody signed out, it stays the loop explainer, because that is
 * genuinely the best thing to show a person who has just arrived and does not
 * yet know what this is. That is not a placeholder; it is the right content
 * for that reader, and it stops citing a phase that has passed.
 *
 * What it is deliberately not: "trending", "most active communities", "top
 * contributors near you". Every one of those is a ranking, and a ranking in
 * the corner of every screen is how a product's values quietly change.
 */
export async function ContextualPanel({ locale }: { locale: string }) {
  const t = await getTranslations({ locale, namespace: 'loop' });

  return (
    <aside
      aria-label={t('title')}
      /*
       * Focusable because it scrolls. A scrollable region whose content has no
       * focusable child cannot be scrolled from the keyboard at all in Safari,
       * which for this column means its whole content is unreachable — and the
       * signed-out version is six paragraphs with no links in it. axe calls
       * this `scrollable-region-focusable` and it was the one finding of the
       * Phase 20 pass, on every page, because this panel is on every page.
       */
      tabIndex={0}
      className={cn(
        // Hidden below xl: a tablet has no room for a third column, and
        // squeezing one in is how a desktop layout becomes a stretched phone.
        'hidden xl:block xl:w-80 xl:shrink-0',
        'sticky top-14 h-[calc(100dvh-3.5rem)] overflow-y-auto px-6 py-8',
        'focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2',
        'focus-visible:outline-focus-ring',
      )}
    >
      {/* Suspended so the panel's two queries never delay the page beside it.
          A column of context is worth waiting a moment for; the thing somebody
          actually navigated to is not. */}
      <Suspense fallback={<PanelSkeleton />}>
        <PanelContent locale={locale} />
      </Suspense>
    </aside>
  );
}

async function PanelContent({ locale }: { locale: string }) {
  const session = await getSessionProfile();
  if (!session) return <LoopExplainer locale={locale} />;

  const profile = await getProfileDetail(session.id);
  const [communities, nearby, t] = await Promise.all([
    listMembershipsOf(session.id, { limit: 6 }),
    getNeedsNear(profile?.city ?? null, profile?.region ?? null, { limit: 4 }),
    getTranslations({ locale, namespace: 'panel' }),
  ]);

  const place = profile?.city ?? profile?.region ?? null;

  // Nothing to be contextual about yet. A new account with no place and no
  // groups is exactly the reader the loop explainer was written for.
  if (communities.length === 0 && nearby.length === 0) {
    return <LoopExplainer locale={locale} />;
  }

  return (
    <div className="flex flex-col gap-4">
      {communities.length > 0 ? (
        <Card tone="flat" padded={false} className="p-5">
          <h2 className="text-sm font-semibold text-text-strong">{t('communities.title')}</h2>
          <ul className="mt-3 flex flex-wrap gap-2">
            {communities.map((community) => (
              <li key={community.id}>
                <Link href={`/communities/${community.slug}`}>
                  <Badge tone="accent">{community.name}</Badge>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {nearby.length > 0 ? (
        <Card tone="flat" padded={false} className="p-5">
          <h2 className="text-sm font-semibold text-text-strong">
            {place ? t('nearby.titleWithPlace', { place }) : t('nearby.title')}
          </h2>
          <p className="mt-1 text-xs text-text-muted">{t('nearby.hint')}</p>

          <ul className="mt-3 flex flex-col gap-3">
            {nearby.map((need) => {
              const row = need as unknown as { id: string; title: string; city: string | null };
              return (
                <li key={row.id}>
                  <Link
                    href={`/needs/${row.id}`}
                    className="block text-sm text-text-default hover:text-text-strong"
                  >
                    <span className="line-clamp-2">{row.title}</span>
                    {row.city ? (
                      <span className="mt-0.5 block text-xs text-text-muted">{row.city}</span>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>

          <Link
            href="/needs"
            className="mt-4 inline-block text-sm font-medium text-accent-text underline underline-offset-2"
          >
            {t('nearby.all')}
          </Link>
        </Card>
      ) : null}
    </div>
  );
}

/** The six steps of the loop. Real content, and the right content for a stranger. */
const STEPS = [
  { key: 'need', Icon: HelpingHandIcon },
  { key: 'help', Icon: HeartIcon },
  { key: 'impact', Icon: SparkIcon },
  { key: 'recognition', Icon: SeedlingIcon },
  { key: 'discovery', Icon: CompassIcon },
  { key: 'replication', Icon: RepeatIcon },
] as const;

async function LoopExplainer({ locale }: { locale: string }) {
  const t = await getTranslations({ locale, namespace: 'loop' });

  return (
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
              <p className="text-sm font-medium text-text-strong">{t(`steps.${key}.title`)}</p>
              <p className="mt-0.5 text-sm text-text-muted">{t(`steps.${key}.description`)}</p>
            </div>
          </li>
        ))}
      </ol>
    </Card>
  );
}

function PanelSkeleton() {
  return (
    <Card tone="flat" padded={false} className="p-5">
      <Skeleton className="h-4 w-32" />
      <div className="mt-4 flex flex-col gap-3">
        <Skeleton className="h-3 w-full" />
        <Skeleton className="h-3 w-4/5" />
        <Skeleton className="h-3 w-2/3" />
      </div>
    </Card>
  );
}
