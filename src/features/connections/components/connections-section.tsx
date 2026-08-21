import { getTranslations } from 'next-intl/server';
import { Avatar } from '@/components/ui/avatar';
import { Card } from '@/components/ui/card';
import { LinkIcon } from '@/components/ui/icons';
import { getPublicAvatarUrl } from '@/features/profiles/avatar';
import { Link } from '@/lib/i18n/navigation';
import type { ConnectedPerson, PendingAcknowledgement } from '../queries';
import { AcknowledgeBack } from './acknowledge-back';

/**
 * The viewer's own connections, on their own profile.
 *
 * **Only ever their own.** There is no version of this component that takes a
 * profile id, because there is no query that would answer one: a connection
 * list on somebody else's profile is a follower list with a different word on
 * it, and it is the shape from which every mechanic this product refuses gets
 * built.
 *
 * It renders people, never a count. "Connected to 14 people" is a score, and a
 * score is one `order by` away from a leaderboard.
 *
 * The pending block is here rather than in the notification centre on purpose:
 * an acknowledgement waiting for an answer is not an event to be interrupted
 * by, it is a small piece of unfinished business that belongs next to the
 * finished ones.
 */
export async function ConnectionsSection({
  locale,
  connections,
  pending,
}: {
  locale: string;
  connections: readonly ConnectedPerson[];
  pending: readonly PendingAcknowledgement[];
}) {
  const t = await getTranslations({ locale, namespace: 'connections' });

  return (
    <Card as="section">
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent-subtle text-accent-text [&>svg]:size-5">
          <LinkIcon />
        </span>

        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold">{t('title')}</h2>
          <p className="mt-1 text-pretty text-sm text-text-muted">
            {connections.length === 0 && pending.length === 0 ? t('empty') : t('hint')}
          </p>

          {pending.length > 0 ? (
            <div className="mt-4 rounded-card border border-accent bg-accent-subtle/40 p-4">
              <h3 className="text-sm font-medium text-text-strong">{t('waiting.title')}</h3>
              <p className="mt-1 text-xs text-text-muted">{t('waiting.hint')}</p>

              <ul className="mt-3 flex flex-col gap-3">
                {pending.map((person) => (
                  <li
                    key={person.profileId}
                    className="flex flex-wrap items-center justify-between gap-3"
                  >
                    <Link
                      href={`/people/${person.profileId}`}
                      className="flex min-w-0 items-center gap-2"
                    >
                      <Avatar
                        src={getPublicAvatarUrl(person.avatarPath)}
                        name={person.displayName}
                        fallbackLabel={t('someone')}
                        size="sm"
                      />
                      <span className="truncate text-sm font-medium text-text-strong">
                        {person.displayName ?? t('someone')}
                      </span>
                    </Link>

                    <AcknowledgeBack locale={locale} profileId={person.profileId} />
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {connections.length > 0 ? (
            <ul className="mt-4 flex flex-col gap-3">
              {connections.map((person) => (
                <li key={person.profileId}>
                  <Link
                    href={`/people/${person.profileId}`}
                    className="flex min-w-0 items-start gap-3"
                  >
                    <Avatar
                      src={getPublicAvatarUrl(person.avatarPath)}
                      name={person.displayName}
                      fallbackLabel={t('someone')}
                      size="sm"
                    />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium text-text-strong">
                        {person.displayName ?? t('someone')}
                      </span>
                      {person.mission ? (
                        <span className="mt-0.5 block line-clamp-1 text-xs text-text-muted">
                          {person.mission}
                        </span>
                      ) : null}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
    </Card>
  );
}
