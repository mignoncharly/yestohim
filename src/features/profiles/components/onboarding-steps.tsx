'use client';

import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { ChoiceGroup, type Choice } from '@/components/forms/choice-group';
import { FormMessage, useFieldError } from '@/components/forms/form-message';
import { SubmitButton } from '@/components/forms/submit-button';
import { Field } from '@/components/ui/field';
import { Input, Textarea } from '@/components/ui/input';
import { IDLE_FORM_STATE } from '@/lib/forms/state';
import type { ContributionMode, ImpactCategorySlug } from '@/lib/validation/enums';
import {
  MAX_CONTRIBUTION_MODES,
  MAX_HELP_INTERESTS,
  MAX_INTERESTS,
  MAX_LANGUAGES,
  MAX_MISSION_LENGTH,
} from '@/lib/validation/profile';
import {
  completeOnboardingAction,
  finishOnboardingAction,
  saveContributionModesAction,
  saveHelpInterestsAction,
  saveInterestsAction,
} from '../actions';

/**
 * The five onboarding steps.
 *
 * Each is its own form posting its own action, which is what makes the flow
 * resumable: the answer is in the database before the next question appears.
 *
 * Every step can be submitted empty. Onboarding is an invitation, not a form
 * to be completed before the product will speak to you, and a person who wants
 * to look around first is allowed to.
 */

function useCountLabel() {
  const t = useTranslations('onboarding');
  return (max: number) => ({
    countLabel: (selected: number) => t('selectedCount', { selected, max }),
    maxReachedLabel: t('maxReached', { max }),
  });
}

export function InterestsStep({
  locale,
  categories,
  selected,
}: {
  locale: string;
  categories: readonly ImpactCategorySlug[];
  selected: readonly string[];
}) {
  const t = useTranslations('onboarding.interests');
  const taxonomy = useTranslations('taxonomy.impactCategory');
  const [state, formAction] = useActionState(saveInterestsAction, IDLE_FORM_STATE);
  const fieldError = useFieldError(state);
  const counts = useCountLabel()(MAX_INTERESTS);

  const choices: Choice[] = categories.map((slug) => ({
    value: slug,
    label: taxonomy(slug),
  }));

  return (
    <form action={formAction} className="flex flex-col gap-6">
      <input type="hidden" name="locale" value={locale} />
      <FormMessage state={state} />

      <ChoiceGroup
        name="interests"
        legend={t('legend')}
        description={t('description')}
        choices={choices}
        defaultValue={selected}
        max={MAX_INTERESTS}
        error={fieldError('interests')}
        {...counts}
      />

      <StepActions nextLabel={t('next')} pendingLabel={t('pending')} />
    </form>
  );
}

export function ContributionStep({
  locale,
  selected,
}: {
  locale: string;
  selected: readonly string[];
}) {
  const t = useTranslations('onboarding.contribute');
  const taxonomy = useTranslations('taxonomy.contributionMode');
  const [state, formAction] = useActionState(saveContributionModesAction, IDLE_FORM_STATE);
  const fieldError = useFieldError(state);
  const counts = useCountLabel()(MAX_CONTRIBUTION_MODES);

  const modes: ContributionMode[] = [
    'give_time',
    'share_knowledge',
    'mentor',
    'donate_things',
    'organize',
    'volunteer',
    'support_locally',
  ];

  return (
    <form action={formAction} className="flex flex-col gap-6">
      <input type="hidden" name="locale" value={locale} />
      <FormMessage state={state} />

      <ChoiceGroup
        name="contributionModes"
        legend={t('legend')}
        description={t('description')}
        choices={modes.map((mode) => ({ value: mode, label: taxonomy(mode) }))}
        defaultValue={selected}
        max={MAX_CONTRIBUTION_MODES}
        error={fieldError('contributionModes')}
        {...counts}
      />

      <StepActions nextLabel={t('next')} pendingLabel={t('pending')} />
    </form>
  );
}

/**
 * Step 3 — "What kind of help could you use?"
 *
 * Presented exactly like step 1: same chips, same taxonomy, same weight on the
 * page. The one difference is the sentence above it, which says plainly that
 * everyone here is on both sides at different times. Making this step look
 * smaller or optional would undo the product's central claim.
 */
export function HelpInterestsStep({
  locale,
  categories,
  selected,
}: {
  locale: string;
  categories: readonly ImpactCategorySlug[];
  selected: readonly string[];
}) {
  const t = useTranslations('onboarding.help');
  const taxonomy = useTranslations('taxonomy.impactCategory');
  const [state, formAction] = useActionState(saveHelpInterestsAction, IDLE_FORM_STATE);
  const fieldError = useFieldError(state);
  const counts = useCountLabel()(MAX_HELP_INTERESTS);

  return (
    <form action={formAction} className="flex flex-col gap-6">
      <input type="hidden" name="locale" value={locale} />
      <FormMessage state={state} />

      <ChoiceGroup
        name="helpInterests"
        legend={t('legend')}
        description={t('description')}
        choices={categories.map((slug) => ({ value: slug, label: taxonomy(slug) }))}
        defaultValue={selected}
        max={MAX_HELP_INTERESTS}
        error={fieldError('helpInterests')}
        {...counts}
      />

      <StepActions nextLabel={t('next')} pendingLabel={t('pending')} />
    </form>
  );
}

export function AboutStep({
  locale,
  displayName,
  mission,
  city,
  region,
  countryCode,
  languages,
  languageChoices,
}: {
  locale: string;
  displayName: string;
  mission: string;
  city: string;
  region: string;
  countryCode: string;
  languages: readonly string[];
  languageChoices: readonly Choice[];
}) {
  const t = useTranslations('onboarding.about');
  const common = useTranslations('profile.fields');
  const [state, formAction] = useActionState(completeOnboardingAction, IDLE_FORM_STATE);
  const fieldError = useFieldError(state);
  const counts = useCountLabel()(MAX_LANGUAGES);

  return (
    <form action={formAction} className="flex flex-col gap-6">
      <input type="hidden" name="locale" value={locale} />
      <FormMessage state={state} />

      <Field label={common('displayName')} error={fieldError('displayName')} required>
        {({ id, describedBy, invalid }) => (
          <Input
            id={id}
            name="displayName"
            defaultValue={displayName}
            autoComplete="name"
            required
            aria-describedby={describedBy}
            aria-invalid={invalid}
          />
        )}
      </Field>

      <Field
        label={common('mission')}
        description={common('missionHint')}
        error={fieldError('mission')}
        optionalLabel={common('optional')}
      >
        {({ id, describedBy, invalid }) => (
          <Textarea
            id={id}
            name="mission"
            rows={3}
            maxLength={MAX_MISSION_LENGTH}
            defaultValue={mission}
            aria-describedby={describedBy}
            aria-invalid={invalid}
          />
        )}
      </Field>

      <LocationFields
        city={city}
        region={region}
        countryCode={countryCode}
        fieldError={fieldError}
      />

      <ChoiceGroup
        name="languages"
        legend={common('languages')}
        description={common('languagesHint')}
        choices={languageChoices}
        defaultValue={languages}
        max={MAX_LANGUAGES}
        error={fieldError('languages')}
        {...counts}
      />

      <StepActions nextLabel={t('next')} pendingLabel={t('pending')} />
    </form>
  );
}

/**
 * Step 5 — the age floor.
 *
 * The checkbox is not `required`, and that is the whole design of this screen.
 * The database refuses to let an unattested account publish anything publicly,
 * so the consequence of skipping is real and immediate; making it a hard gate
 * on finishing onboarding would turn an invitation into a form, and would put
 * a legal declaration in front of somebody before they had seen anything the
 * product does.
 *
 * The note under it says exactly what skipping costs, which is the part people
 * are usually not told.
 */
export function AgeStep({ locale }: { locale: string }) {
  const t = useTranslations('onboarding.age');
  const [state, formAction] = useActionState(finishOnboardingAction, IDLE_FORM_STATE);

  return (
    <form action={formAction} className="flex flex-col gap-6">
      <input type="hidden" name="locale" value={locale} />
      <FormMessage state={state} />

      <fieldset className="flex flex-col gap-3">
        <legend className="text-sm font-medium text-text-strong">{t('legend')}</legend>
        <p className="text-pretty text-sm text-text-muted">{t('description')}</p>

        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            name="ageConfirmed"
            className="mt-0.5 size-4 shrink-0 rounded border-border-strong accent-[var(--accent)]"
          />
          <span>{t('checkbox')}</span>
        </label>
      </fieldset>

      <p className="text-pretty text-xs text-text-muted">{t('note')}</p>

      <StepActions nextLabel={t('finish')} pendingLabel={t('pending')} />
    </form>
  );
}

/**
 * Location, everywhere it appears.
 *
 * City, region, country — and nothing finer. There is no street-address field
 * anywhere in this product, which is a schema decision as much as a UI one.
 */
export function LocationFields({
  city,
  region,
  countryCode,
  fieldError,
}: {
  city: string;
  region: string;
  countryCode: string;
  fieldError: (field: string) => string | undefined;
}) {
  const t = useTranslations('profile.fields');

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-text-muted">{t('locationHint')}</p>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('city')} optionalLabel={t('optional')} error={fieldError('city')}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              name="city"
              defaultValue={city}
              autoComplete="address-level2"
              aria-describedby={describedBy}
              aria-invalid={invalid}
            />
          )}
        </Field>

        <Field label={t('region')} optionalLabel={t('optional')} error={fieldError('region')}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              name="region"
              defaultValue={region}
              autoComplete="address-level1"
              aria-describedby={describedBy}
              aria-invalid={invalid}
            />
          )}
        </Field>
      </div>

      <Field
        label={t('countryCode')}
        description={t('countryCodeHint')}
        optionalLabel={t('optional')}
        error={fieldError('countryCode')}
        className="sm:max-w-40"
      >
        {({ id, describedBy, invalid }) => (
          <Input
            id={id}
            name="countryCode"
            defaultValue={countryCode}
            maxLength={2}
            autoComplete="country"
            className="uppercase"
            aria-describedby={describedBy}
            aria-invalid={invalid}
          />
        )}
      </Field>
    </div>
  );
}

function StepActions({ nextLabel, pendingLabel }: { nextLabel: string; pendingLabel: string }) {
  return (
    <div className="flex justify-end">
      <SubmitButton pendingLabel={pendingLabel}>{nextLabel}</SubmitButton>
    </div>
  );
}
