import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { PageHeader } from '@/components/layout/page-header';
import { SubmitButton } from '@/components/forms/submit-button';
import { Card } from '@/components/ui/card';
import { requireProfile } from '@/features/auth/session';
import { confirmAgeAction } from '@/features/safety/actions';
import {
  ConsentWithdrawalForm,
  DeleteAccountForm,
  ExportButton,
} from '@/features/safety/components/data-rights';
import { getProfileDetail } from '@/features/profiles/queries';
import { MatchingPreference } from '@/features/matching/components/matching-preference';
import { isMatchingEnabled } from '@/features/matching/queries';
import type { LocaleRouteProps } from '@/lib/i18n/metadata';

export async function generateMetadata({ params }: LocaleRouteProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'safety.privacy' });
  return { title: t('title'), robots: { index: false } };
}

/**
 * Privacy and data rights.
 *
 * Everything a person can do about what this product holds, on one page,
 * without a support ticket: take a copy, stop being named, or leave entirely.
 *
 * The three are deliberately separate controls rather than one flow. Wanting
 * your name out of somebody else's story is not the same as wanting to leave,
 * and a product that only offers "delete everything" is a product that makes
 * you choose between them.
 */
export default async function PrivacySettingsPage({ params }: LocaleRouteProps) {
  const { locale } = await params;
  setRequestLocale(locale);

  const session = await requireProfile(locale, { next: '/settings/privacy' });
  const [profile, matchingEnabled, t] = await Promise.all([
    getProfileDetail(session.id),
    isMatchingEnabled(),
    getTranslations({ locale, namespace: 'safety.privacy' }),
  ]);

  const ageConfirmed = Boolean(profile?.ageConfirmedAt);

  return (
    <>
      <PageHeader title={t('title')} description={t('description')} />

      <div className="flex flex-col gap-6">
        {/* The age floor. Asked once, stored as an answer and not as a date. */}
        <Card as="section">
          <h2 className="text-base font-semibold">{t('age.title')}</h2>
          <p className="mt-1 text-sm text-text-muted">{t('age.description')}</p>

          {ageConfirmed ? (
            <p className="mt-3 text-sm text-growth-text">{t('age.confirmed')}</p>
          ) : (
            <form action={confirmAgeAction} className="mt-4 flex flex-col gap-3">
              <input type="hidden" name="locale" value={locale} />
              <label className="flex items-start gap-3 text-sm">
                <input
                  type="checkbox"
                  name="confirmed"
                  required
                  className="mt-0.5 size-4 shrink-0 rounded border-border-strong accent-[var(--accent)]"
                />
                <span>{t('age.checkbox')}</span>
              </label>
              <div className="flex justify-end">
                <SubmitButton size="sm" pendingLabel={t('working')}>
                  {t('age.submit')}
                </SubmitButton>
              </div>
            </form>
          )}
        </Card>

        <Card as="section">
          <h2 className="text-base font-semibold">{t('export.title')}</h2>
          <p className="mt-1 text-pretty text-sm text-text-muted">{t('export.description')}</p>
          <ExportButton locale={locale} />
        </Card>

        {/* Phase 11's control. It belongs on the privacy page even though it
            grants nobody access to anything — this is where people look for
            "stop suggesting things to me". */}
        <MatchingPreference locale={locale} enabled={matchingEnabled} />

        <ConsentWithdrawalForm locale={locale} />

        <DeleteAccountForm locale={locale} />
      </div>
    </>
  );
}
