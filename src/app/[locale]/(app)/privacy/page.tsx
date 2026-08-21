import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { LegalDocument } from '@/components/layout/legal-document';
import type { LocaleRouteProps } from '@/lib/i18n/metadata';

export async function generateMetadata({ params }: LocaleRouteProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'legal.privacy' });
  return { title: t('title'), description: t('description') };
}

/**
 * The privacy notice.
 *
 * Two things about it are worth knowing before editing it.
 *
 * The retention section names windows **in days**, and those days are the ones
 * `purge_expired_data()` actually enforces. If a window changes in the
 * migration it changes here, in three languages, and `docs/background-work.md`
 * says so at both ends. A notice that describes a retention policy nothing
 * implements is the thing this replaced.
 *
 * The subprocessor section names every third party and what each one receives.
 * That list is short on purpose and adding to it is a decision, not a
 * dependency bump: there is no analytics service here, and a privacy notice
 * that had to mention one would be describing a different product.
 */
export default async function PrivacyPage({ params }: LocaleRouteProps) {
  const { locale } = await params;
  setRequestLocale(locale);

  return <LegalDocument locale={locale} namespace="legal.privacy" />;
}
