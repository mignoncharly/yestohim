import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { LegalDocument } from '@/components/layout/legal-document';
import { Card } from '@/components/ui/card';
import { operator, operatorIsConfigured } from '@/lib/legal/operator';
import type { LocaleRouteProps } from '@/lib/i18n/metadata';

export async function generateMetadata({ params }: LocaleRouteProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'legal.impressum' });
  return { title: t('title'), description: t('description') };
}

/**
 * The Impressum.
 *
 * German law (§5 DDG) requires a reachable, named operator on a page a visitor
 * can find in two clicks. That is a fact about whoever deployed this, not
 * about the repository, so the details come from the environment — and when
 * they are missing this page says so plainly.
 *
 * An Impressum with plausible invented details would be worse than an empty
 * one: it is a legal problem wearing the clothes of a solved one, and nobody
 * would notice until it mattered.
 */
export default async function ImpressumPage({ params }: LocaleRouteProps) {
  const { locale } = await params;
  setRequestLocale(locale);

  const t = await getTranslations({ locale, namespace: 'legal.impressum' });
  const labels = await getTranslations({ locale, namespace: 'legal.impressum.labels' });

  const rows: [string, string | null][] = [
    [labels('operator'), operator.name],
    [labels('address'), operator.address],
    [labels('email'), operator.email],
    [labels('representative'), operator.representative],
    [labels('register'), operator.register],
    [labels('vatId'), operator.vatId],
    [labels('dpo'), operator.dpoEmail],
    [labels('supervisoryAuthority'), operator.supervisoryAuthority],
  ];

  return (
    <LegalDocument locale={locale} namespace="legal.impressum">
      <Card as="section">
        {!operatorIsConfigured() ? (
          <p role="status" className="text-pretty text-sm text-danger-text">
            {t('notConfigured')}
          </p>
        ) : (
          <dl className="flex flex-col gap-3">
            {rows
              .filter(([, value]) => value)
              .map(([label, value]) => (
                <div key={label} className="flex flex-col gap-0.5">
                  <dt className="text-xs font-medium uppercase tracking-wide text-text-muted">
                    {label}
                  </dt>
                  <dd className="whitespace-pre-line text-sm text-text-default">{value}</dd>
                </div>
              ))}
          </dl>
        )}
      </Card>
    </LegalDocument>
  );
}
