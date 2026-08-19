import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { buttonClassName } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { CommunityIcon, HelpingHandIcon, RepeatIcon } from '@/components/ui/icons';
import { PrivacyIndicator } from '@/components/ui/privacy-indicator';
import { Link } from '@/lib/i18n/navigation';
import type { ProfileDetail } from '../queries';
import { getPublicAvatarUrl } from '../avatar';

/**
 * Profile V1.
 *
 * The order on the page is the roadmap's order, and the roadmap's order is an
 * argument: who you are, then what you are trying to do, then what you care
 * about, then the evidence, then the people who vouched for it. Numbers come
 * last and small.
 *
 * There is no follower count, no score, no rank, and no "profile strength"
 * meter. The sections that will hold real evidence — stories, recognitions,
 * communities, the ripple — say what will go there rather than showing a zero.
 */
export function ProfileView({
  profile,
  isOwner,
  stories,
  recognitions,
}: {
  profile: ProfileDetail;
  isOwner: boolean;
  /** Rendered by the page, which owns the queries. */
  stories?: ReactNode;
  recognitions?: ReactNode;
}) {
  const t = useTranslations('profile');

  return (
    <div className="flex flex-col gap-6">
      <ProfileHeader profile={profile} isOwner={isOwner} />

      {/* 3 — impact areas, and the two directions they run in. */}
      <div className="grid gap-4 sm:grid-cols-2">
        <TaxonomyCard
          title={t('sections.cares')}
          emptyLabel={isOwner ? t('sections.caresEmptyOwn') : t('sections.caresEmpty')}
          namespace="impactCategory"
          values={profile.interests}
        />
        <TaxonomyCard
          title={t('sections.couldUseHelp')}
          description={t('sections.couldUseHelpHint')}
          emptyLabel={isOwner ? t('sections.helpEmptyOwn') : t('sections.helpEmpty')}
          namespace="impactCategory"
          values={profile.helpInterests}
        />
      </div>

      <TaxonomyCard
        title={t('sections.contributes')}
        emptyLabel={isOwner ? t('sections.contributesEmptyOwn') : t('sections.contributesEmpty')}
        namespace="contributionMode"
        values={profile.contributionModes}
      />

      {/* 4–7 — evidence. Nothing here is invented to fill the space. */}
      {stories}
      {recognitions}
      <PendingSection
        icon={<CommunityIcon />}
        title={t('sections.communities')}
        description={t('sections.communitiesPending')}
      />
      <PendingSection
        icon={<RepeatIcon />}
        title={t('sections.ripple')}
        description={t('sections.ripplePending')}
      />

      {isOwner ? (
        <div className="flex justify-center pt-2">
          <Link href="/profile/edit" className={buttonClassName({ variant: 'secondary' })}>
            {t('edit.title')}
          </Link>
        </div>
      ) : null}
    </div>
  );
}

/** 1 and 2 — who this is, and the sentence they chose to lead with. */
function ProfileHeader({ profile, isOwner }: { profile: ProfileDetail; isOwner: boolean }) {
  const t = useTranslations('profile');
  const localeNames = useTranslations('locale.names');

  const location = [profile.city, profile.region, profile.countryCode]
    .filter((part): part is string => Boolean(part))
    .join(' · ');

  return (
    <Card tone="raised">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:gap-6">
        <Avatar
          src={getPublicAvatarUrl(profile.avatarPath)}
          name={profile.displayName}
          fallbackLabel={t('anonymousName')}
          size="xl"
          className="mx-auto sm:mx-0"
        />

        <div className="min-w-0 flex-1 text-center sm:text-left">
          <h1 className="text-2xl font-semibold">
            {profile.displayName ?? t('anonymousName')}
          </h1>

          {profile.mission ? (
            <p className="mt-2 text-pretty text-base text-text-default">{profile.mission}</p>
          ) : isOwner ? (
            <p className="mt-2 text-sm text-text-muted">{t('missionEmptyOwn')}</p>
          ) : null}

          <div className="mt-4 flex flex-wrap items-center justify-center gap-2 sm:justify-start">
            {location ? <Badge tone="neutral">{location}</Badge> : null}

            {profile.languages.map((code) => (
              <Badge key={code} tone="neutral">
                {isInterfaceLocale(code) ? localeNames(code) : code.toUpperCase()}
              </Badge>
            ))}

            {/* Shown to the owner only: it is a statement about their own
                settings, not a label other people need to see on them. */}
            {isOwner ? <PrivacyIndicator visibility={profile.visibility} /> : null}
          </div>
        </div>
      </div>
    </Card>
  );
}

function isInterfaceLocale(code: string): code is 'de' | 'fr' | 'en' {
  return code === 'de' || code === 'fr' || code === 'en';
}

function TaxonomyCard({
  title,
  description,
  emptyLabel,
  namespace,
  values,
}: {
  title: string;
  description?: string;
  emptyLabel: string;
  namespace: 'impactCategory' | 'contributionMode';
  values: readonly string[];
}) {
  const t = useTranslations(`taxonomy.${namespace}`);

  return (
    <Card>
      <h2 className="text-base font-semibold">{title}</h2>
      {description ? <p className="mt-1 text-sm text-text-muted">{description}</p> : null}

      {values.length === 0 ? (
        <p className="mt-3 text-sm text-text-muted">{emptyLabel}</p>
      ) : (
        <ul className="mt-3 flex flex-wrap gap-2">
          {values.map((value) => (
            <li key={value}>
              <Badge tone="accent">{t(value)}</Badge>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/**
 * A section whose content belongs to a later phase.
 *
 * It says what will live there in the product's own words. The alternative —
 * a "0 Impact Stories" counter — would turn an empty profile into a scoreboard
 * reading zero, which is the exact framing this product exists to avoid.
 */
function PendingSection({
  icon,
  title,
  description,
}: {
  icon: ReactNode;
  title: string;
  description: string;
}) {
  return (
    <Card as="section">
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent-subtle text-accent-text [&>svg]:size-5">
          {icon}
        </span>
        <div className="min-w-0">
          <h2 className="text-base font-semibold">{title}</h2>
          <p className="mt-1 text-pretty text-sm text-text-muted">{description}</p>
        </div>
      </div>
    </Card>
  );
}

/** Exported for the "nothing here yet" case on a stranger's profile. */
export function EmptyProfileHint() {
  const t = useTranslations('profile');
  return (
    <EmptyState
      layout="page"
      icon={<HelpingHandIcon />}
      title={t('notFound.title')}
      description={t('notFound.description')}
    />
  );
}
