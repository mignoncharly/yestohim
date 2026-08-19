import { getTranslations } from 'next-intl/server';
import { SubmitButton } from '@/components/forms/submit-button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Link } from '@/lib/i18n/navigation';
import { decideBeneficiaryConsentAction, decideRecognitionConsentAction } from '../actions';
import type { RecognitionView } from '../queries';

/**
 * Things other people have written that name you, waiting for your answer.
 *
 * This is where "privacy before virality" stops being a slogan. None of it is
 * visible to anyone else while it sits here; the read policies require
 * `granted`, so silence keeps it hidden rather than letting it through after a
 * timeout. Declining is a plain button next to accepting, not a link in small
 * print.
 */
export async function ConsentQueue({
  locale,
  recognitions,
  beneficiaryConsents,
}: {
  locale: string;
  recognitions: readonly RecognitionView[];
  beneficiaryConsents: readonly { id: string; impactId: string; title: string }[];
}) {
  const t = await getTranslations({ locale, namespace: 'consent' });

  if (recognitions.length === 0 && beneficiaryConsents.length === 0) return null;

  return (
    <Card as="section" tone="accent">
      <h2 className="text-base font-semibold">{t('title')}</h2>
      <p className="mt-1 text-sm text-text-muted">{t('description')}</p>

      <ul className="mt-4 flex flex-col gap-4">
        {recognitions.map((recognition) => (
          <li key={recognition.id} className="rounded-card bg-surface-raised p-4">
            <p className="text-sm text-text-muted">
              {t('recognitionFrom', { name: recognition.authorName ?? t('someone') })}
            </p>
            <p className="mt-2 text-pretty text-sm text-text-default">
              &ldquo;{recognition.message}&rdquo;
            </p>

            {recognition.qualities.length > 0 ? (
              <ul className="mt-3 flex flex-wrap gap-1.5">
                {recognition.qualities.map((quality) => (
                  <li key={quality}>
                    <Badge tone="neutral">{quality}</Badge>
                  </li>
                ))}
              </ul>
            ) : null}

            <div className="mt-4 flex flex-wrap gap-2">
              <ConsentButton
                action={decideRecognitionConsentAction}
                locale={locale}
                name="recognitionId"
                value={recognition.id}
                decision="granted"
                label={t('accept')}
                pendingLabel={t('pending')}
                variant="growth"
              />
              <ConsentButton
                action={decideRecognitionConsentAction}
                locale={locale}
                name="recognitionId"
                value={recognition.id}
                decision="withdrawn"
                label={t('decline')}
                pendingLabel={t('pending')}
                variant="secondary"
              />
            </div>
          </li>
        ))}

        {beneficiaryConsents.map((consent) => (
          <li key={consent.id} className="rounded-card bg-surface-raised p-4">
            <p className="text-sm text-text-muted">{t('namedAsBeneficiary')}</p>
            <Link
              href={`/impact/${consent.impactId}`}
              className="mt-1 block font-medium text-accent-text underline underline-offset-2"
            >
              {consent.title}
            </Link>
            <p className="mt-2 text-sm text-text-muted">{t('beneficiaryExplainer')}</p>

            <div className="mt-4 flex flex-wrap gap-2">
              <ConsentButton
                action={decideBeneficiaryConsentAction}
                locale={locale}
                name="beneficiaryId"
                value={consent.id}
                decision="granted"
                label={t('allowMyName')}
                pendingLabel={t('pending')}
                variant="growth"
              />
              <ConsentButton
                action={decideBeneficiaryConsentAction}
                locale={locale}
                name="beneficiaryId"
                value={consent.id}
                decision="withdrawn"
                label={t('keepMeAnonymous')}
                pendingLabel={t('pending')}
                variant="secondary"
              />
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function ConsentButton({
  action,
  locale,
  name,
  value,
  decision,
  label,
  pendingLabel,
  variant,
}: {
  action: (form: FormData) => Promise<void>;
  locale: string;
  name: string;
  value: string;
  decision: 'granted' | 'withdrawn';
  label: string;
  pendingLabel: string;
  variant: 'growth' | 'secondary';
}) {
  return (
    <form action={action}>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name={name} value={value} />
      <input type="hidden" name="decision" value={decision} />
      <SubmitButton variant={variant} size="sm" pendingLabel={pendingLabel}>
        {label}
      </SubmitButton>
    </form>
  );
}
