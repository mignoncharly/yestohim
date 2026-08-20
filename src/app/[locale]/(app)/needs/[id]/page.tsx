import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { buttonClassName } from '@/components/ui/button';
import { NeedStatusPill } from '@/components/ui/status-pill';
import { PrivacyIndicator } from '@/components/ui/privacy-indicator';
import { getSessionProfile } from '@/features/auth/session';
import { Conversation } from '@/features/needs/components/conversation';
import { OfferHelpForm, OfferRow } from '@/features/needs/components/offer-panel';
import { ResolutionPanel } from '@/features/needs/components/resolution-panel';
import {
  getNeedDetail,
  getOwnNeedForEditing,
  listConversation,
} from '@/features/needs/queries';
import { listImpactsByAuthor } from '@/features/impact/queries';
import { getPublicAvatarUrl } from '@/features/profiles/avatar';
import { ReportDialog } from '@/features/safety/components/report-dialog';
import { SafetyControls } from '@/features/safety/components/safety-controls';
import { hasMuted } from '@/features/safety/queries';
import { Link } from '@/lib/i18n/navigation';
import { uuidSchema } from '@/lib/validation/common';

interface NeedPageProps {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<{ from?: string }>;
}

/**
 * One Need, and the help around it.
 *
 * Three viewers see three different pages, and the difference is decided by
 * the database rather than here: the requester sees every offer because the
 * policy returns them; a helper sees only their own; a passer-by sees none.
 * The only thing this file decides is which controls to draw.
 */
export async function generateMetadata({ params }: NeedPageProps): Promise<Metadata> {
  const { locale, id } = await params;
  const parsed = uuidSchema.safeParse(id);
  if (!parsed.success) return {};

  const need = await getNeedDetail(parsed.data, null);
  if (!need) return {};

  const t = await getTranslations({ locale, namespace: 'need' });

  return {
    title: need.title,
    description: need.description.slice(0, 160),
    // A request for help is not a page to be found by a search engine while
    // the person is still in the middle of it. Public discovery of Needs is
    // Phase 5's decision, made deliberately.
    robots: { index: false, follow: false },
    openGraph: { title: need.title, description: t('shareDescription') },
  };
}

export default async function NeedPage({ params, searchParams }: NeedPageProps) {
  const { locale, id } = await params;
  const { from } = await searchParams;
  setRequestLocale(locale);

  const parsed = uuidSchema.safeParse(id);
  if (!parsed.success) notFound();

  const viewer = await getSessionProfile();
  const need = await getNeedDetail(parsed.data, viewer?.id ?? null);
  if (!need) notFound();

  const [t, format] = await Promise.all([
    getTranslations({ locale, namespace: 'need' }),
    getFormatter({ locale }),
  ]);

  // Ownership comes from the base table, not from comparing ids: the read
  // path masks `author_id` on an anonymous Need *including from its own
  // author*, so an id comparison would tell the requester their own request
  // belongs to somebody else.
  const isRequester = viewer
    ? Boolean(await getOwnNeedForEditing(parsed.data, viewer.id))
    : false;

  const location = need.isRemote
    ? t('remote')
    : [need.city, need.region, need.countryCode].filter(Boolean).join(' · ');

  const canOffer =
    Boolean(viewer) &&
    !isRequester &&
    !need.myOffer &&
    (need.status === 'open' || need.status === 'in_progress');

  const visibleOffers = isRequester ? need.offers : need.myOffer ? [need.myOffer] : [];

  // Fetched up front and in parallel rather than inside the JSX: rendering a
  // promise per list item would serialise the round trips behind each other.
  const conversations = new Map(
    await Promise.all(
      visibleOffers.map(
        async (offer) => [offer.id, await listConversation(offer.id)] as const,
      ),
    ),
  );

  const candidates = isRequester
    ? await resolutionCandidates(need.offers, viewer?.id ?? null)
    : [];

  // Which of these helpers the requester has already muted, in one pass rather
  // than one query per row.
  const mutedHelpers = new Set(
    (
      await Promise.all(
        visibleOffers.map(async (offer) =>
          isRequester && (await hasMuted(offer.helperId)) ? offer.helperId : null,
        ),
      )
    ).filter((id): id is string => id !== null),
  );

  return (
    <div className="flex flex-col gap-6">
      <article>
        <div className="flex flex-wrap items-center gap-2">
          <NeedStatusPill status={need.status} />
          <Badge tone={need.urgency === 'urgent' ? 'warning' : 'neutral'}>
            {t(`urgency.${need.urgency}`)}
          </Badge>
          {isRequester ? <PrivacyIndicator visibility={need.visibility} /> : null}
        </div>

        <h1 className="mt-3 text-2xl font-semibold sm:text-3xl">{need.title}</h1>

        <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-text-muted">
          {need.isAnonymous ? (
            <span>{t('askedAnonymously')}</span>
          ) : need.authorId ? (
            <Link
              href={`/people/${need.authorId}`}
              className="flex items-center gap-2 hover:text-text-strong"
            >
              <Avatar
                src={getPublicAvatarUrl(need.authorAvatarPath)}
                name={need.authorName}
                fallbackLabel={t('someone')}
                size="sm"
              />
              <span>{need.authorName ?? t('someone')}</span>
            </Link>
          ) : null}
          {location ? <span>{location}</span> : null}
          <span>{format.relativeTime(new Date(need.createdAt))}</span>
        </div>

        <p className="mt-5 whitespace-pre-line text-pretty text-base leading-relaxed text-text-default">
          {need.description}
        </p>

        {need.languageCodes.length > 0 ? (
          <ul className="mt-4 flex flex-wrap gap-2">
            {need.languageCodes.map((code) => (
              <li key={code}>
                <Badge tone="neutral">{code.toUpperCase()}</Badge>
              </li>
            ))}
          </ul>
        ) : null}
      </article>

      {canOffer ? (
        <OfferHelpForm locale={locale} needId={need.id} fromMatch={from === 'match'} />
      ) : null}

      {visibleOffers.length > 0 ? (
        <section>
          <h2 className="mb-3 text-base font-semibold">
            {isRequester ? t('offer.received') : t('offer.yours')}
          </h2>
          <ul className="flex flex-col gap-4">
            {visibleOffers.map((offer) => (
              <OfferRow
                key={offer.id}
                locale={locale}
                offer={offer}
                actor={isRequester ? 'requester' : 'helper'}
                /* Only the requester gets controls over the other party, and
                   that asymmetry is the anonymity working: on an anonymous
                   Need the helper has no id to act on, because there is none
                   in this data at all. Reporting the request itself is the
                   helper's route, at the bottom of the page. */
                safety={
                  isRequester ? (
                    <SafetyControls
                      locale={locale}
                      profileId={offer.helperId}
                      isMuted={mutedHelpers.has(offer.helperId)}
                      entityType="help_offer"
                      entityId={offer.id}
                    />
                  ) : null
                }
              >
                {/* The thread opens once there is something to coordinate. */}
                {offer.status !== 'declined' && offer.status !== 'withdrawn' ? (
                  <Conversation
                    locale={locale}
                    helpOfferId={offer.id}
                    needId={need.id}
                    messages={conversations.get(offer.id) ?? []}
                    viewerIsRequester={isRequester}
                  />
                ) : null}
              </OfferRow>
            ))}
          </ul>
        </section>
      ) : null}

      {isRequester && need.status !== 'withdrawn' && need.status !== 'closed' ? (
        <ResolutionPanel
          locale={locale}
          need={need}
          candidates={candidates}
        />
      ) : null}

      {isRequester ? (
        <div className="flex justify-center border-t border-border-subtle pt-6">
          <Link
            href={`/needs/${need.id}/edit`}
            className={buttonClassName({ variant: 'secondary' })}
          >
            {t('edit.title')}
          </Link>
        </div>
      ) : null}

      {/* A request for help is the surface a scam would use, and until Phase 16
          it was the surface with no way to say so. */}
      {viewer && !isRequester ? (
        <div className="flex justify-center border-t border-border-subtle pt-6">
          <ReportDialog locale={locale} entityType="need" entityId={need.id} />
        </div>
      ) : null}
    </div>
  );
}

/**
 * Stories that may be attached as the resolution.
 *
 * The requester's own, plus those of helpers whose offer got at least as far
 * as accepted. The database enforces the same rule; this is only about which
 * options to show.
 */
async function resolutionCandidates(
  offers: readonly { helperId: string; status: string }[],
  requesterId: string | null,
): Promise<{ id: string; title: string }[]> {
  if (!requesterId) return [];

  const participants = [
    requesterId,
    ...offers
      .filter((offer) => ['accepted', 'in_progress', 'completed'].includes(offer.status))
      .map((offer) => offer.helperId),
  ];

  const lists = await Promise.all(
    [...new Set(participants)].map((id) => listImpactsByAuthor(id, { limit: 10 })),
  );

  return lists
    .flat()
    .filter((impact) => impact.status === 'published')
    .map((impact) => ({ id: impact.id, title: impact.title }));
}
