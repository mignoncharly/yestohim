import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { CommunityIcon } from '@/components/ui/icons';
import { Link } from '@/lib/i18n/navigation';
import type { CommunitySummary } from '@/features/communities/queries';

/**
 * The communities a person belongs to.
 *
 * The profile has promised this section since Phase 2 and rendered a card
 * saying it "arrives in a later phase" ever since — including for the whole of
 * the three phases after `community_members` shipped.
 *
 * Two things are deliberately absent. There is no member count on any chip: a
 * community is not bigger or better for having more people in it, and a number
 * next to a name is an invitation to compare. And there is no "joined in
 * March": how long somebody has been part of a group is not a credential.
 *
 * What a reader sees here depends on who they are. The membership policies
 * decide, so a private group this reader is outside contributes nothing — two
 * people can honestly see different lists on the same profile, and the shorter
 * one is not incomplete.
 */
export function ProfileCommunities({
  communities,
  isOwner,
}: {
  communities: readonly CommunitySummary[];
  isOwner: boolean;
}) {
  const t = useTranslations('profile.sections');
  const types = useTranslations('taxonomy.communityType');

  if (communities.length === 0 && !isOwner) return null;

  return (
    <Card as="section">
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent-subtle text-accent-text [&>svg]:size-5">
          <CommunityIcon />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold">{t('communities')}</h2>

          {communities.length === 0 ? (
            <p className="mt-1 text-pretty text-sm text-text-muted">
              {t('communitiesEmptyOwn')}
            </p>
          ) : (
            <>
              <p className="mt-1 text-pretty text-sm text-text-muted">
                {t('communitiesHint')}
              </p>
              <ul className="mt-3 flex flex-wrap gap-2">
                {communities.map((community) => (
                  <li key={community.id}>
                    <Link href={`/communities/${community.slug}`} className="group">
                      <Badge
                        tone="accent"
                        className="group-hover:underline group-hover:underline-offset-2"
                      >
                        {community.name}
                        <span className="ml-1.5 font-normal opacity-70">
                          {types(community.communityType)}
                        </span>
                      </Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </div>
    </Card>
  );
}
