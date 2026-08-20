'use client';

import { useActionState, useState } from 'react';
import { useTranslations } from 'next-intl';
import { FormMessage, useFieldError } from '@/components/forms/form-message';
import { SubmitButton } from '@/components/forms/submit-button';
import { Card } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Input, Select, Textarea } from '@/components/ui/input';
import { PrivacyIndicator } from '@/components/ui/privacy-indicator';
import { IDLE_FORM_STATE } from '@/lib/forms/state';
import {
  BENEFICIARY_TYPES,
  VISIBILITY_LEVELS,
  type ImpactCategorySlug,
  type VisibilityLevel,
} from '@/lib/validation/enums';
import { MAX_STORY_LENGTH, MAX_TITLE_LENGTH } from '@/lib/validation/common';
import { MAX_BENEFICIARY_LABEL_LENGTH } from '@/lib/validation/impact';
import { createImpactAction, updateImpactAction } from '../actions';
import { AssistPanel } from './assist-panel';
import type { ImpactDetail } from '../queries';

/**
 * Writing an Impact Story.
 *
 * The order of the sections is the roadmap's interview and it is not
 * cosmetic: what happened, then who benefited, then the details, then who can
 * see it, then — last — whether you would like someone to confirm it. Asking
 * about the beneficiary early is what makes the anonymity question land before
 * the author has finished thinking of the story as theirs alone.
 */
export function ImpactForm({
  locale,
  categories,
  impact,
}: {
  locale: string;
  categories: readonly ImpactCategorySlug[];
  /** Absent when writing a new story. */
  impact?: ImpactDetail;
}) {
  const t = useTranslations('impact');
  const fields = useTranslations('impact.fields');
  const categoryLabels = useTranslations('taxonomy.impactCategory');
  const typeLabels = useTranslations('taxonomy.beneficiaryType');
  const visibilityLabels = useTranslations('taxonomy.visibility');

  const [state, formAction] = useActionState(
    impact ? updateImpactAction : createImpactAction,
    IDLE_FORM_STATE,
  );
  const fieldError = useFieldError(state);

  const beneficiary = impact?.beneficiaries[0];

  const [isAnonymous, setIsAnonymous] = useState(beneficiary?.isAnonymous ?? true);
  const [visibility, setVisibility] = useState<VisibilityLevel>(
    impact?.visibility ?? 'private',
  );

  return (
    <form action={formAction} className="flex flex-col gap-6">
      <input type="hidden" name="locale" value={locale} />
      {impact ? <input type="hidden" name="impactId" value={impact.id} /> : null}

      <FormMessage state={state} />

      {/* 1 — What happened? */}
      <Card as="section">
        <h2 className="mb-1 text-base font-semibold">{t('sections.whatHappened')}</h2>
        <p className="mb-4 text-sm text-text-muted">{t('sections.whatHappenedHint')}</p>

        <div className="flex flex-col gap-4">
          <Field label={fields('title')} error={fieldError('title')} required>
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                name="title"
                defaultValue={impact?.title ?? ''}
                maxLength={MAX_TITLE_LENGTH}
                required
                aria-describedby={describedBy}
                aria-invalid={invalid}
              />
            )}
          </Field>

          <Field
            label={fields('story')}
            description={fields('storyHint')}
            error={fieldError('story')}
            required
          >
            {({ id, describedBy, invalid }) => (
              <Textarea
                id={id}
                name="story"
                rows={8}
                maxLength={MAX_STORY_LENGTH}
                defaultValue={impact?.story ?? ''}
                required
                aria-describedby={describedBy}
                aria-invalid={invalid}
              />
            )}
          </Field>

          {/*
            The assistant sits under the story and not above it, because it has
            nothing to say until something has been written. Putting it first
            would suggest that writing this is a task you need help starting.
          */}
          <AssistPanel locale={locale} impactId={impact?.id ?? null} />
        </div>
      </Card>

      {/* 2 — Who benefited? */}
      <Card as="section">
        <h2 className="mb-1 text-base font-semibold">{t('sections.whoBenefited')}</h2>
        <p className="mb-4 text-sm text-text-muted">{t('sections.whoBenefitedHint')}</p>

        <div className="flex flex-col gap-4">
          <Field label={fields('beneficiaryType')} error={fieldError('beneficiaryType')}>
            {({ id, describedBy }) => (
              <Select
                id={id}
                name="beneficiaryType"
                defaultValue={beneficiary?.beneficiaryType ?? 'unknown'}
                aria-describedby={describedBy}
              >
                {BENEFICIARY_TYPES.map((value) => (
                  <option key={value} value={value}>
                    {typeLabels(value)}
                  </option>
                ))}
              </Select>
            )}
          </Field>

          {/*
            Checked by default. Someone writing about help they gave should
            have to make a deliberate decision to name the person they helped,
            not a deliberate decision to protect them.
          */}
          <label className="flex items-start gap-3 rounded-control bg-surface-sunken p-3 text-sm">
            <input
              type="checkbox"
              name="isAnonymous"
              defaultChecked={isAnonymous}
              onChange={(event) => setIsAnonymous(event.target.checked)}
              className="mt-0.5 size-4 shrink-0 rounded border-border-strong accent-[var(--accent)]"
            />
            <span>
              <span className="font-medium text-text-strong">{fields('anonymous')}</span>
              <span className="mt-0.5 block text-text-muted">{fields('anonymousHint')}</span>
            </span>
          </label>

          {isAnonymous ? (
            <p className="text-sm text-text-muted">{t('anonymousLocked')}</p>
          ) : (
            <div className="flex flex-col gap-4">
              <Field
                label={fields('beneficiaryLabel')}
                description={fields('beneficiaryLabelHint')}
                optionalLabel={fields('optional')}
                error={fieldError('label')}
              >
                {({ id, describedBy, invalid }) => (
                  <Input
                    id={id}
                    name="beneficiaryLabel"
                    defaultValue={beneficiary?.label ?? ''}
                    maxLength={MAX_BENEFICIARY_LABEL_LENGTH}
                    aria-describedby={describedBy}
                    aria-invalid={invalid}
                  />
                )}
              </Field>

              <Field
                label={fields('beneficiaryProfileId')}
                description={fields('beneficiaryProfileIdHint')}
                optionalLabel={fields('optional')}
                error={fieldError('beneficiaryProfileId')}
              >
                {({ id, describedBy, invalid }) => (
                  <Input
                    id={id}
                    name="beneficiaryProfileId"
                    defaultValue={beneficiary?.beneficiaryProfileId ?? ''}
                    aria-describedby={describedBy}
                    aria-invalid={invalid}
                  />
                )}
              </Field>
            </div>
          )}

          <Field
            label={fields('peopleCount')}
            description={fields('peopleCountHint')}
            optionalLabel={fields('optional')}
            error={fieldError('peopleCount')}
            className="sm:max-w-48"
          >
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                name="peopleCount"
                type="number"
                min={0}
                defaultValue={beneficiary?.peopleCount ?? ''}
                aria-describedby={describedBy}
                aria-invalid={invalid}
              />
            )}
          </Field>
        </div>
      </Card>

      {/* 3 — Details */}
      <Card as="section">
        <h2 className="mb-4 text-base font-semibold">{t('sections.details')}</h2>

        <div className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={fields('category')} optionalLabel={fields('optional')}>
              {({ id }) => (
                <Select id={id} name="categorySlug" defaultValue={impact?.categorySlug ?? ''}>
                  <option value="">{fields('noCategory')}</option>
                  {categories.map((slug) => (
                    <option key={slug} value={slug}>
                      {categoryLabels(slug)}
                    </option>
                  ))}
                </Select>
              )}
            </Field>

            <Field
              label={fields('secondaryCategory')}
              optionalLabel={fields('optional')}
              error={fieldError('secondaryCategorySlug')}
            >
              {({ id }) => (
                <Select
                  id={id}
                  name="secondaryCategorySlug"
                  defaultValue={impact?.secondaryCategorySlug ?? ''}
                >
                  <option value="">{fields('noCategory')}</option>
                  {categories.map((slug) => (
                    <option key={slug} value={slug}>
                      {categoryLabels(slug)}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </div>

          <Field
            label={fields('happenedOn')}
            optionalLabel={fields('optional')}
            error={fieldError('happenedOn')}
            className="sm:max-w-56"
          >
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                name="happenedOn"
                type="date"
                defaultValue={impact?.happenedOn ?? ''}
                aria-describedby={describedBy}
                aria-invalid={invalid}
              />
            )}
          </Field>

          <div className="grid gap-4 sm:grid-cols-3">
            <Field label={fields('city')} optionalLabel={fields('optional')}>
              {({ id }) => <Input id={id} name="city" defaultValue={impact?.city ?? ''} />}
            </Field>
            <Field label={fields('region')} optionalLabel={fields('optional')}>
              {({ id }) => <Input id={id} name="region" defaultValue={impact?.region ?? ''} />}
            </Field>
            <Field
              label={fields('countryCode')}
              optionalLabel={fields('optional')}
              error={fieldError('countryCode')}
            >
              {({ id }) => (
                <Input
                  id={id}
                  name="countryCode"
                  maxLength={2}
                  className="uppercase"
                  defaultValue={impact?.countryCode ?? ''}
                />
              )}
            </Field>
          </div>
        </div>
      </Card>

      {/* 4 — Who can see it */}
      <Card as="section">
        <h2 className="mb-1 text-base font-semibold">{t('sections.whoCanSee')}</h2>
        <p className="mb-4 text-sm text-text-muted">{t('sections.whoCanSeeHint')}</p>

        <div className="flex flex-col gap-4">
          <Field label={fields('visibility')} error={fieldError('visibility')}>
            {({ id }) => (
              <Select
                id={id}
                name="visibility"
                value={visibility}
                onChange={(event) => setVisibility(event.target.value as VisibilityLevel)}
              >
                {VISIBILITY_LEVELS.map((value) => (
                  <option key={value} value={value}>
                    {visibilityLabels(value)}
                  </option>
                ))}
              </Select>
            )}
          </Field>

          {/* The consequence of the choice, restated in the choice's own terms
              and visible while it is being made. */}
          <div className="flex items-start gap-3 rounded-control border border-border-subtle p-3">
            <PrivacyIndicator visibility={visibility} />
            <p className="min-w-0 text-sm text-text-muted">
              {t(`visibilityExplainer.${visibility}`)}
            </p>
          </div>

          {visibility === 'community' ? (
            <Field
              label={fields('communityId')}
              description={fields('communityIdHint')}
              error={fieldError('communityId')}
            >
              {({ id, describedBy, invalid }) => (
                <Input
                  id={id}
                  name="communityId"
                  defaultValue={impact?.communityId ?? ''}
                  aria-describedby={describedBy}
                  aria-invalid={invalid}
                />
              )}
            </Field>
          ) : null}
        </div>
      </Card>

      {/* 5 — The confirmation prompt from the roadmap. */}
      <Card as="section">
        <h2 className="mb-1 text-base font-semibold">{t('sections.confirmation')}</h2>
        <p className="mb-4 text-sm text-text-muted">{t('sections.confirmationHint')}</p>

        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            name="confirmationRequested"
            defaultChecked={impact?.confirmationRequested ?? false}
            className="mt-0.5 size-4 shrink-0 rounded border-border-strong accent-[var(--accent)]"
          />
          <span>
            <span className="font-medium text-text-strong">{fields('confirmationRequested')}</span>
            <span className="mt-0.5 block text-text-muted">
              {fields('confirmationRequestedHint')}
            </span>
          </span>
        </label>
      </Card>

      <div className="flex justify-end">
        <SubmitButton pendingLabel={t('form.pending')}>
          {impact ? t('form.save') : t('form.create')}
        </SubmitButton>
      </div>
    </form>
  );
}
