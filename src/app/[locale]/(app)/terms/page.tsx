import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { LegalDocument } from '@/components/layout/legal-document';
import type { LocaleRouteProps } from '@/lib/i18n/metadata';

export async function generateMetadata({ params }: LocaleRouteProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'legal.terms' });
  return { title: t('title'), description: t('description') };
}

/**
 * The terms.
 *
 * Until Phase 20 this page opened with "this document is still being written",
 * under a sign-up form that asked people to accept it. That is a worse thing
 * to publish than nothing: it invites agreement to something unstated.
 *
 * What is here now says what the product actually does — including the parts
 * that are unusual and would be easier to leave out, like the fact that no
 * follower count or ranking will ever appear, and that a moderator's decision
 * is either "stays" or "removed" because there is no reach to quietly reduce.
 */
export default async function TermsPage({ params }: LocaleRouteProps) {
  const { locale } = await params;
  setRequestLocale(locale);

  return <LegalDocument locale={locale} namespace="legal.terms" />;
}
