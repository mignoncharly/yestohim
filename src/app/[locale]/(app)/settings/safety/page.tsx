import type { Metadata } from 'next';
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { PageHeader } from '@/components/layout/page-header';
import { SubmitButton } from '@/components/forms/submit-button';
import { Card } from '@/components/ui/card';
import { requireProfile } from '@/features/auth/session';
import { toggleMuteAction, unblockAction } from '@/features/safety/actions';
import { listBlocked, listMuted } from '@/features/safety/queries';
import type { LocaleRouteProps } from '@/lib/i18n/metadata';

export async function generateMetadata({ params }: LocaleRouteProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'safety.settings' });
  return { title: t('title'), robots: { index: false } };
}

/**
 * Blocked and muted.
 *
 * The list exists because both actions have to be undoable, and neither can be
 * undone where it was done. A blocked person's profile is invisible to the
 * person who blocked them — that is what blocking means — so there is nowhere
 * else the button could live. A muted person's profile is still reachable, but
 * somebody who muted six accounts months ago should not have to remember who.
 *
 * Note what the blocked list cannot show: names. The policy hides a blocked
 * profile from the blocker as well as the other way round, so the join comes
 * back empty and the row is identified by nothing but the fact that it exists.
 * That is the block working, not a bug — and the id is all that undoing it
 * needs.
 */
export default async function SafetySettingsPage({ params }: LocaleRouteProps) {
  const { locale } = await params;
  setRequestLocale(locale);

  await requireProfile(locale, { next: '/settings/safety' });

  const [blocked, muted, t, format] = await Promise.all([
    listBlocked(),
    listMuted(),
    getTranslations({ locale, namespace: 'safety.settings' }),
    getFormatter({ locale }),
  ]);

  const block = await getTranslations({ locale, namespace: 'safety.block' });

  return (
    <>
      <PageHeader title={t('title')} description={t('description')} />

      <div className="flex flex-col gap-6">
        <Card as="section">
          <h2 className="text-base font-semibold">{t('blocked.title')}</h2>
          <p className="mt-1 text-pretty text-sm text-text-muted">{t('blocked.description')}</p>

          {blocked.length === 0 ? (
            <p className="mt-4 text-sm text-text-muted">{t('blocked.empty')}</p>
          ) : (
            <ul className="mt-4 flex flex-col divide-y divide-border-subtle">
              {blocked.map((person) => (
                <li
                  key={person.profileId}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-text-strong">
                      {person.displayName ?? t('unknown')}
                    </p>
                    <p className="text-xs text-text-muted">
                      {t('since')} {format.relativeTime(new Date(person.createdAt))}
                    </p>
                  </div>

                  <form action={unblockAction}>
                    <input type="hidden" name="locale" value={locale} />
                    <input type="hidden" name="profileId" value={person.profileId} />
                    <SubmitButton size="sm" variant="secondary" pendingLabel={block('pending')}>
                      {block('unblock')}
                    </SubmitButton>
                  </form>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card as="section">
          <h2 className="text-base font-semibold">{t('muted.title')}</h2>
          <p className="mt-1 text-pretty text-sm text-text-muted">{t('muted.description')}</p>

          {muted.length === 0 ? (
            <p className="mt-4 text-sm text-text-muted">{t('muted.empty')}</p>
          ) : (
            <ul className="mt-4 flex flex-col divide-y divide-border-subtle">
              {muted.map((person) => (
                <li
                  key={person.profileId}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-text-strong">
                      {person.displayName ?? t('unknown')}
                    </p>
                    <p className="text-xs text-text-muted">
                      {t('since')} {format.relativeTime(new Date(person.createdAt))}
                    </p>
                  </div>

                  {/* The same toggle as on the profile: muting and unmuting
                      are one action, so there is one place it is written. */}
                  <form action={toggleMuteAction}>
                    <input type="hidden" name="locale" value={locale} />
                    <input type="hidden" name="profileId" value={person.profileId} />
                    <SubmitButton size="sm" variant="secondary" pendingLabel={block('pending')}>
                      {block('unmute')}
                    </SubmitButton>
                  </form>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
