import { getTranslations } from 'next-intl/server';
import { Card } from '@/components/ui/card';
import { SubmitButton } from '@/components/forms/submit-button';
import { TrustStatePill } from '@/components/ui/status-pill';
import { confirmImpactAction, revokeConfirmationAction } from '../actions';
import { mayConfirm } from '../queries';
import type { ImpactDetail } from '../queries';

/**
 * The confirmation control.
 *
 * Whether to render a button is decided by asking the database the same
 * question the write path will ask — `may_confirm_impact()` — rather than by
 * reimplementing the rule in TypeScript. The two can therefore never disagree
 * about who is allowed to confirm, and the RPC checks again regardless.
 *
 * The author never sees a button. A claim you make about yourself is
 * self-reported, and that is the whole point of this layer.
 */
export async function ConfirmationPanel({
  locale,
  impact,
  viewerId,
}: {
  locale: string;
  impact: ImpactDetail;
  viewerId: string | null;
}) {
  const t = await getTranslations({ locale, namespace: 'impact.confirmation' });

  if (!viewerId || viewerId === impact.authorId) {
    // The author sees why their own story says self-reported, and nothing to
    // press. Explaining it is worth more than hiding it.
    if (viewerId === impact.authorId && impact.trustState === 'self_reported') {
      return (
        <Card as="section" tone="accent">
          <h2 className="text-base font-semibold">{t('title')}</h2>
          <p className="mt-1 text-sm text-text-muted">
            {impact.confirmationRequested ? t('authorRequested') : t('authorExplainer')}
          </p>
        </Card>
      );
    }
    return null;
  }

  const [canConfirmAsBeneficiary, canConfirmAsCommunity] = await Promise.all([
    mayConfirm(impact.id, 'beneficiary_confirmed'),
    mayConfirm(impact.id, 'community_confirmed'),
  ]);

  const alreadyConfirmed = impact.trustState !== 'self_reported';
  const canRevoke = alreadyConfirmed && (canConfirmAsBeneficiary || canConfirmAsCommunity);

  if (!canConfirmAsBeneficiary && !canConfirmAsCommunity && !canRevoke) {
    return null;
  }

  return (
    <Card as="section" tone="accent">
      <h2 className="text-base font-semibold">{t('title')}</h2>

      {alreadyConfirmed ? (
        <>
          <div className="mt-3">
            <TrustStatePill state={impact.trustState} />
          </div>
          <p className="mt-2 text-sm text-text-muted">{t('revokeExplainer')}</p>

          {canRevoke ? (
            <form action={revokeConfirmationAction} className="mt-4">
              <input type="hidden" name="locale" value={locale} />
              <input type="hidden" name="impactId" value={impact.id} />
              <SubmitButton variant="secondary" pendingLabel={t('pending')}>
                {t('revoke')}
              </SubmitButton>
            </form>
          ) : null}
        </>
      ) : (
        <>
          <p className="mt-1 text-sm text-text-muted">{t('explainer')}</p>

          <div className="mt-4 flex flex-wrap gap-2">
            {canConfirmAsBeneficiary ? (
              <form action={confirmImpactAction}>
                <input type="hidden" name="locale" value={locale} />
                <input type="hidden" name="impactId" value={impact.id} />
                <input type="hidden" name="state" value="beneficiary_confirmed" />
                <SubmitButton variant="growth" pendingLabel={t('pending')}>
                  {t('asBeneficiary')}
                </SubmitButton>
              </form>
            ) : null}

            {canConfirmAsCommunity ? (
              <form action={confirmImpactAction}>
                <input type="hidden" name="locale" value={locale} />
                <input type="hidden" name="impactId" value={impact.id} />
                <input type="hidden" name="state" value="community_confirmed" />
                <SubmitButton variant="secondary" pendingLabel={t('pending')}>
                  {t('asCommunity')}
                </SubmitButton>
              </form>
            ) : null}
          </div>
        </>
      )}
    </Card>
  );
}
