import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { useTranslations } from 'next-intl';
import type { Choice } from '@/components/forms/choice-group';
import { Card } from '@/components/ui/card';
import { getSessionProfile } from '@/features/auth/session';
import {
  AboutStep,
  AgeStep,
  ContributionStep,
  HelpInterestsStep,
  InterestsStep,
} from '@/features/profiles/components/onboarding-steps';
import { getProfileDetail, listImpactCategories } from '@/features/profiles/queries';
import { redirectTo } from '@/lib/i18n/redirect';
import type { LocaleRouteProps } from '@/lib/i18n/metadata';
import { LOCALES, type ImpactCategorySlug } from '@/lib/validation/enums';
import { cn } from '@/lib/utils/cn';

/**
 * Onboarding.
 *
 * One route, five steps, the step in a query parameter. Each step is saved by
 * its own action before the next appears, so this page only ever has to answer
 * "which question is next" — there is no draft state to carry, and closing the
 * tab loses nothing.
 *
 * The order is the product's order: what matters to you, how you would like to
 * contribute, what help you could use, who you are — and only then the one
 * question with a legal answer. Opening with "confirm you are 16" would make
 * the first thing this product says to somebody a demand.
 */
const STEPS = ['interests', 'contribute', 'help', 'about', 'age'] as const;
type Step = (typeof STEPS)[number];

function stepFrom(value: unknown): Step {
  return typeof value === 'string' && (STEPS as readonly string[]).includes(value)
    ? (value as Step)
    : 'interests';
}

interface OnboardingPageProps extends LocaleRouteProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: LocaleRouteProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'onboarding' });
  return { title: t('title'), description: t('description'), robots: { index: false } };
}

export default async function OnboardingPage({ params, searchParams }: OnboardingPageProps) {
  const { locale } = await params;
  setRequestLocale(locale);

  const profile = await getSessionProfile();
  if (!profile) redirectTo(locale, '/sign-in', { next: '/onboarding' });
  if (profile.status !== 'active') redirectTo(locale, '/account-deactivated');

  // Onboarding is not a gate someone has to pass twice. Once it is done, this
  // route stops existing for them.
  if (profile.onboardingCompletedAt) redirectTo(locale, '/profile');

  const step = stepFrom((await searchParams).step);
  const [categories, detail] = await Promise.all([
    listImpactCategories(),
    getProfileDetail(profile.id),
  ]);

  return (
    <OnboardingScreen
      locale={locale}
      step={step}
      categories={categories}
      interests={detail?.interests ?? []}
      helpInterests={detail?.helpInterests ?? []}
      contributionModes={detail?.contributionModes ?? []}
      languages={detail?.languages ?? []}
      displayName={detail?.displayName ?? profile.displayName ?? ''}
      mission={detail?.mission ?? ''}
      city={detail?.city ?? ''}
      region={detail?.region ?? ''}
      countryCode={detail?.countryCode ?? ''}
    />
  );
}

function OnboardingScreen({
  locale,
  step,
  categories,
  interests,
  helpInterests,
  contributionModes,
  languages,
  displayName,
  mission,
  city,
  region,
  countryCode,
}: {
  locale: string;
  step: Step;
  categories: readonly ImpactCategorySlug[];
  interests: readonly string[];
  helpInterests: readonly string[];
  contributionModes: readonly string[];
  languages: readonly string[];
  displayName: string;
  mission: string;
  city: string;
  region: string;
  countryCode: string;
}) {
  const t = useTranslations('onboarding');
  const localeNames = useTranslations('locale.names');

  // Offered as chips because these three are the interface languages and so
  // the ones most people here will pick. The column accepts any ISO 639-1
  // code; a fuller picker arrives when there is a reason for one.
  const languageChoices: Choice[] = LOCALES.map((code) => ({
    value: code,
    label: localeNames(code),
  }));

  const index = STEPS.indexOf(step);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <p className="text-sm font-medium text-accent-text">
          {t('stepCounter', { current: index + 1, total: STEPS.length })}
        </p>
        <h1 className="mt-1 text-2xl font-semibold sm:text-3xl">{t(`${step}.title`)}</h1>
        <p className="mt-2 text-pretty text-sm text-text-muted sm:text-base">
          {t(`${step}.intro`)}
        </p>
      </div>

      <ol className="flex gap-1.5" aria-label={t('progressLabel')}>
        {STEPS.map((value, position) => (
          <li
            key={value}
            aria-current={value === step ? 'step' : undefined}
            className={cn(
              'h-1.5 flex-1 rounded-full',
              position <= index ? 'bg-accent' : 'bg-border-subtle',
            )}
          >
            <span className="sr-only">{t(`${value}.title`)}</span>
          </li>
        ))}
      </ol>

      <Card tone="raised">
        {step === 'interests' ? (
          <InterestsStep locale={locale} categories={categories} selected={interests} />
        ) : null}

        {step === 'contribute' ? (
          <ContributionStep locale={locale} selected={contributionModes} />
        ) : null}

        {step === 'help' ? (
          <HelpInterestsStep locale={locale} categories={categories} selected={helpInterests} />
        ) : null}

        {step === 'about' ? (
          <AboutStep
            locale={locale}
            displayName={displayName}
            mission={mission}
            city={city}
            region={region}
            countryCode={countryCode}
            languages={languages}
            languageChoices={languageChoices}
          />
        ) : null}

        {step === 'age' ? <AgeStep locale={locale} /> : null}
      </Card>
    </div>
  );
}
