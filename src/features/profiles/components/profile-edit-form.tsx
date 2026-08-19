'use client';

import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { ChoiceGroup, type Choice } from '@/components/forms/choice-group';
import { FormMessage, useFieldError } from '@/components/forms/form-message';
import { SubmitButton } from '@/components/forms/submit-button';
import { Card } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Input, Select, Textarea } from '@/components/ui/input';
import { IDLE_FORM_STATE } from '@/lib/forms/state';
import {
  CONTRIBUTION_MODES,
  LOCALES,
  VISIBILITY_LEVELS,
  type ImpactCategorySlug,
} from '@/lib/validation/enums';
import {
  MAX_CONTRIBUTION_MODES,
  MAX_HELP_INTERESTS,
  MAX_INTERESTS,
  MAX_LANGUAGES,
  MAX_MISSION_LENGTH,
} from '@/lib/validation/profile';
import { updateProfileAction } from '../actions';
import type { ProfileDetail } from '../queries';
import { LocationFields } from './onboarding-steps';

/**
 * The profile edit form.
 *
 * One form, one save. The alternative — a save button per section — makes the
 * page feel like a settings panel and makes half-saved state possible, and
 * neither is what a person editing who they are should have to think about.
 */
export function ProfileEditForm({
  locale,
  profile,
  categories,
}: {
  locale: string;
  profile: ProfileDetail;
  categories: readonly ImpactCategorySlug[];
}) {
  const t = useTranslations('profile');
  const fields = useTranslations('profile.fields');
  const categoryLabels = useTranslations('taxonomy.impactCategory');
  const modeLabels = useTranslations('taxonomy.contributionMode');
  const visibilityLabels = useTranslations('taxonomy.visibility');
  const localeNames = useTranslations('locale.names');
  const onboarding = useTranslations('onboarding');

  const [state, formAction] = useActionState(updateProfileAction, IDLE_FORM_STATE);
  const fieldError = useFieldError(state);

  const counts = (max: number) => ({
    countLabel: (selected: number) => onboarding('selectedCount', { selected, max }),
    maxReachedLabel: onboarding('maxReached', { max }),
  });

  const categoryChoices: Choice[] = categories.map((slug) => ({
    value: slug,
    label: categoryLabels(slug),
  }));

  const languageChoices: Choice[] = LOCALES.map((code) => ({
    value: code,
    label: localeNames(code),
  }));

  return (
    <form action={formAction} className="flex flex-col gap-6">
      <input type="hidden" name="locale" value={locale} />

      <FormMessage state={state} />

      <Card as="section">
        <h2 className="mb-4 text-base font-semibold">{t('edit.aboutYou')}</h2>

        <div className="flex flex-col gap-4">
          <Field label={fields('displayName')} error={fieldError('displayName')} required>
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                name="displayName"
                defaultValue={profile.displayName ?? ''}
                autoComplete="name"
                required
                aria-describedby={describedBy}
                aria-invalid={invalid}
              />
            )}
          </Field>

          <Field
            label={fields('mission')}
            description={fields('missionHint')}
            optionalLabel={fields('optional')}
            error={fieldError('mission')}
          >
            {({ id, describedBy, invalid }) => (
              <Textarea
                id={id}
                name="mission"
                rows={3}
                maxLength={MAX_MISSION_LENGTH}
                defaultValue={profile.mission ?? ''}
                aria-describedby={describedBy}
                aria-invalid={invalid}
              />
            )}
          </Field>
        </div>
      </Card>

      <Card as="section">
        <h2 className="mb-4 text-base font-semibold">{t('edit.whereYouAre')}</h2>
        <LocationFields
          city={profile.city ?? ''}
          region={profile.region ?? ''}
          countryCode={profile.countryCode ?? ''}
          fieldError={fieldError}
        />
      </Card>

      <Card as="section">
        <h2 className="mb-4 text-base font-semibold">{t('edit.whatYouCareAbout')}</h2>

        <div className="flex flex-col gap-6">
          <ChoiceGroup
            name="interests"
            legend={t('sections.cares')}
            choices={categoryChoices}
            defaultValue={profile.interests}
            max={MAX_INTERESTS}
            error={fieldError('interests')}
            {...counts(MAX_INTERESTS)}
          />

          <ChoiceGroup
            name="contributionModes"
            legend={t('sections.contributes')}
            choices={CONTRIBUTION_MODES.map((mode) => ({
              value: mode,
              label: modeLabels(mode),
            }))}
            defaultValue={profile.contributionModes}
            max={MAX_CONTRIBUTION_MODES}
            error={fieldError('contributionModes')}
            {...counts(MAX_CONTRIBUTION_MODES)}
          />

          <ChoiceGroup
            name="helpInterests"
            legend={t('sections.couldUseHelp')}
            description={t('sections.couldUseHelpHint')}
            choices={categoryChoices}
            defaultValue={profile.helpInterests}
            max={MAX_HELP_INTERESTS}
            error={fieldError('helpInterests')}
            {...counts(MAX_HELP_INTERESTS)}
          />

          <ChoiceGroup
            name="languages"
            legend={fields('languages')}
            description={fields('languagesHint')}
            choices={languageChoices}
            defaultValue={profile.languages}
            max={MAX_LANGUAGES}
            error={fieldError('languages')}
            {...counts(MAX_LANGUAGES)}
          />
        </div>
      </Card>

      <Card as="section">
        <h2 className="mb-1 text-base font-semibold">{t('edit.whoCanSeeYou')}</h2>
        <p className="mb-4 text-sm text-text-muted">{t('edit.privacyHint')}</p>

        <div className="flex flex-col gap-4">
          <Field label={fields('visibility')} error={fieldError('visibility')}>
            {({ id, describedBy, invalid }) => (
              <Select
                id={id}
                name="visibility"
                defaultValue={profile.visibility}
                aria-describedby={describedBy}
                aria-invalid={invalid}
              >
                {VISIBILITY_LEVELS.map((value) => (
                  <option key={value} value={value}>
                    {visibilityLabels(value)}
                  </option>
                ))}
              </Select>
            )}
          </Field>

          {/* Separate from visibility on purpose: "can be found" and "can be
              read" are different questions, and someone may want one without
              the other. */}
          <label className="flex items-start gap-3 text-sm text-text-default">
            <input
              type="checkbox"
              name="isDiscoverable"
              defaultChecked={profile.isDiscoverable}
              className="mt-0.5 size-4 shrink-0 rounded border-border-strong accent-[var(--accent)]"
            />
            <span>
              <span className="font-medium text-text-strong">{fields('discoverable')}</span>
              <span className="mt-0.5 block text-text-muted">{fields('discoverableHint')}</span>
            </span>
          </label>

          <Field
            label={fields('preferredLocale')}
            description={fields('preferredLocaleHint')}
            error={fieldError('preferredLocale')}
          >
            {({ id, describedBy, invalid }) => (
              <Select
                id={id}
                name="preferredLocale"
                defaultValue={profile.preferredLocale}
                aria-describedby={describedBy}
                aria-invalid={invalid}
              >
                {LOCALES.map((value) => (
                  <option key={value} value={value}>
                    {localeNames(value)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
      </Card>

      <div className="flex justify-end">
        <SubmitButton pendingLabel={t('edit.pending')}>{t('edit.submit')}</SubmitButton>
      </div>
    </form>
  );
}
