import Image from 'next/image';
import { useFormatter, useTranslations } from 'next-intl';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { AnonymousBeneficiaryIndicator, PrivacyIndicator } from '@/components/ui/privacy-indicator';
import { TrustStatePill } from '@/components/ui/status-pill';
import { Link } from '@/lib/i18n/navigation';
import { getPublicAvatarUrl } from '@/features/profiles/avatar';
import type { ImpactDetail } from '../queries';

/**
 * One Impact Story.
 *
 * Two things are load-bearing here. The trust state is rendered as a statement
 * about the *action* — "confirmed by the person who was helped" — never as a
 * medal on the author; and an anonymous beneficiary is shown as a real
 * participant in the story ("a family benefited") rather than being omitted,
 * so the story keeps its meaning without costing anyone their privacy.
 *
 * There is no reaction count, no view count and no share count on this page.
 */
export function ImpactView({
  impact,
  isAuthor,
}: {
  impact: ImpactDetail;
  isAuthor: boolean;
}) {
  const t = useTranslations('impact');
  const categoryLabels = useTranslations('taxonomy.impactCategory');
  const format = useFormatter();

  const location = [impact.city, impact.region, impact.countryCode]
    .filter((part): part is string => Boolean(part))
    .join(' · ');

  return (
    <article className="flex flex-col gap-6">
      <header className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <TrustStatePill state={impact.trustState} />
          {impact.categorySlug ? (
            <Badge tone="accent">{categoryLabels(impact.categorySlug)}</Badge>
          ) : null}
          {impact.secondaryCategorySlug ? (
            <Badge tone="neutral">{categoryLabels(impact.secondaryCategorySlug)}</Badge>
          ) : null}
          {/* Shown to the author only: it describes their setting, not the
              story's content, and other readers already know what they can
              see because they are seeing it. */}
          {isAuthor ? <PrivacyIndicator visibility={impact.visibility} /> : null}
          {isAuthor && impact.status !== 'published' ? (
            <Badge tone="warning">{t(`status.${impact.status}`)}</Badge>
          ) : null}
        </div>

        <h1 className="text-2xl font-semibold sm:text-3xl">{impact.title}</h1>

        <div className="flex flex-wrap items-center gap-3 text-sm text-text-muted">
          <Link
            href={`/people/${impact.authorId}`}
            className="flex items-center gap-2 hover:text-text-strong"
          >
            <Avatar
              src={getPublicAvatarUrl(impact.authorAvatarPath)}
              name={impact.authorName}
              fallbackLabel={t('unknownAuthor')}
              size="sm"
            />
            <span>{impact.authorName ?? t('unknownAuthor')}</span>
          </Link>

          {impact.happenedOn ? (
            <span>{format.dateTime(new Date(impact.happenedOn), { dateStyle: 'long' })}</span>
          ) : null}
          {location ? <span>{location}</span> : null}
        </div>
      </header>

      <div className="whitespace-pre-line text-pretty text-base leading-relaxed text-text-default">
        {impact.story}
      </div>

      {impact.media.length > 0 ? (
        <ul className="grid gap-3 sm:grid-cols-2">
          {impact.media.map((item) =>
            item.url ? (
              <li key={item.id} className="overflow-hidden rounded-card border border-border-subtle">
                {/*
                  `unoptimized`: the URL is a short-lived signed link into a
                  private bucket. Routing it through the image optimiser would
                  place a copy in a cache that outlives the signature and is
                  not behind the story's policy.
                */}
                <Image
                  src={item.url}
                  alt={item.altText ?? ''}
                  width={800}
                  height={600}
                  unoptimized
                  className="h-auto w-full object-cover"
                />
              </li>
            ) : null,
          )}
        </ul>
      ) : null}

      <BeneficiarySection impact={impact} />

      {impact.participants.length > 0 ? (
        <Card as="section">
          <h2 className="mb-3 text-base font-semibold">{t('sections.participants')}</h2>
          <ul className="flex flex-wrap gap-2">
            {impact.participants.map((participant) => (
              <li key={participant.id}>
                <Badge tone="neutral">
                  {participant.consentState === 'granted' && participant.participantName
                    ? participant.participantName
                    : (participant.label ?? t('someone'))}
                </Badge>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </article>
  );
}

/**
 * Who benefited.
 *
 * A named beneficiary appears only once they have granted consent. Before
 * that — and after a withdrawal — the story says a family or a neighbour
 * benefited, which is true and costs nobody anything.
 */
function BeneficiarySection({ impact }: { impact: ImpactDetail }) {
  const t = useTranslations('impact');
  const typeLabels = useTranslations('taxonomy.beneficiaryType');

  if (impact.beneficiaries.length === 0) return null;

  return (
    <Card as="section">
      <h2 className="mb-3 text-base font-semibold">{t('sections.whoBenefited')}</h2>

      <ul className="flex flex-col gap-3">
        {impact.beneficiaries.map((beneficiary) => {
          const named =
            !beneficiary.isAnonymous &&
            beneficiary.consentState === 'granted' &&
            beneficiary.beneficiaryName;

          return (
            <li key={beneficiary.id} className="flex flex-wrap items-center gap-2 text-sm">
              <Badge tone="neutral">{typeLabels(beneficiary.beneficiaryType)}</Badge>

              {named ? (
                <Link
                  href={`/people/${beneficiary.beneficiaryProfileId}`}
                  className="font-medium text-accent-text underline underline-offset-2"
                >
                  {beneficiary.beneficiaryName}
                </Link>
              ) : beneficiary.label && !beneficiary.isAnonymous ? (
                <span className="text-text-default">{beneficiary.label}</span>
              ) : (
                <AnonymousBeneficiaryIndicator />
              )}

              {beneficiary.peopleCount !== null ? (
                <span className="text-text-muted">
                  {t('peopleReached', { count: beneficiary.peopleCount })}
                </span>
              ) : null}

              {/* Said plainly rather than hidden: a reader should know that a
                  name is missing because it was not agreed to, not because
                  the author forgot. */}
              {!beneficiary.isAnonymous && beneficiary.consentState === 'pending' ? (
                <span className="text-xs text-text-muted">{t('consentPending')}</span>
              ) : null}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
