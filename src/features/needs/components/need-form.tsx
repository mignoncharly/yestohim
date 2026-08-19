'use client';

import { useActionState, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ChoiceGroup } from '@/components/forms/choice-group';
import { FormMessage, useFieldError } from '@/components/forms/form-message';
import { SubmitButton } from '@/components/forms/submit-button';
import { Card } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Input, Select, Textarea } from '@/components/ui/input';
import { PrivacyIndicator } from '@/components/ui/privacy-indicator';
import { MAX_STORY_LENGTH, MAX_TITLE_LENGTH } from '@/lib/validation/common';
import { IDLE_FORM_STATE } from '@/lib/forms/state';
import {
  LOCALES,
  NEED_AUDIENCES,
  NEED_URGENCIES,
  VISIBILITY_LEVELS,
  type ImpactCategorySlug,
  type VisibilityLevel,
} from '@/lib/validation/enums';
import { MAX_NEED_LANGUAGES } from '@/lib/validation/need';
import { createNeedAction, updateNeedAction } from '../actions';
import type { NeedSummary } from '../queries';

/**
 * "I need help."
 *
 * The anonymity control sits with the visibility control rather than at the
 * end, because the two answer different questions and people conflate them:
 * how far the request travels, and whether it travels with your name on it. A
 * Need can be fully public and still anonymous — it has to be seen to be
 * answered, but you do not have to be seen to ask.
 */
export function NeedForm({
  locale,
  categories,
  need,
}: {
  locale: string;
  categories: readonly ImpactCategorySlug[];
  need?: NeedSummary;
}) {
  const t = useTranslations('need');
  const fields = useTranslations('need.fields');
  const categoryLabels = useTranslations('taxonomy.impactCategory');
  const audienceLabels = useTranslations('taxonomy.needAudience');
  const urgencyLabels = useTranslations('taxonomy.needUrgency');
  const visibilityLabels = useTranslations('taxonomy.visibility');
  const localeNames = useTranslations('locale.names');
  const onboarding = useTranslations('onboarding');

  const [state, formAction] = useActionState(
    need ? updateNeedAction : createNeedAction,
    IDLE_FORM_STATE,
  );
  const fieldError = useFieldError(state);

  const [visibility, setVisibility] = useState<VisibilityLevel>(need?.visibility ?? 'public');
  const [isRemote, setIsRemote] = useState(need?.isRemote ?? false);

  return (
    <form action={formAction} className="flex flex-col gap-6">
      <input type="hidden" name="locale" value={locale} />
      {need ? <input type="hidden" name="needId" value={need.id} /> : null}

      <FormMessage state={state} />

      <Card as="section">
        <h2 className="mb-1 text-base font-semibold">{t('sections.what')}</h2>
        <p className="mb-4 text-sm text-text-muted">{t('sections.whatHint')}</p>

        <div className="flex flex-col gap-4">
          <Field label={fields('title')} error={fieldError('title')} required>
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                name="title"
                defaultValue={need?.title ?? ''}
                maxLength={MAX_TITLE_LENGTH}
                required
                placeholder={fields('titlePlaceholder')}
                aria-describedby={describedBy}
                aria-invalid={invalid}
              />
            )}
          </Field>

          <Field
            label={fields('description')}
            description={fields('descriptionHint')}
            error={fieldError('description')}
            required
          >
            {({ id, describedBy, invalid }) => (
              <Textarea
                id={id}
                name="description"
                rows={6}
                maxLength={MAX_STORY_LENGTH}
                defaultValue={need?.description ?? ''}
                required
                aria-describedby={describedBy}
                aria-invalid={invalid}
              />
            )}
          </Field>

          <div className="grid gap-4 sm:grid-cols-3">
            <Field label={fields('category')} optionalLabel={fields('optional')}>
              {({ id }) => (
                <Select id={id} name="categorySlug" defaultValue={need?.categorySlug ?? ''}>
                  <option value="">{fields('noCategory')}</option>
                  {categories.map((slug) => (
                    <option key={slug} value={slug}>
                      {categoryLabels(slug)}
                    </option>
                  ))}
                </Select>
              )}
            </Field>

            <Field label={fields('urgency')}>
              {({ id }) => (
                <Select id={id} name="urgency" defaultValue={need?.urgency ?? 'flexible'}>
                  {NEED_URGENCIES.map((value) => (
                    <option key={value} value={value}>
                      {urgencyLabels(value)}
                    </option>
                  ))}
                </Select>
              )}
            </Field>

            <Field label={fields('audience')}>
              {({ id }) => (
                <Select id={id} name="audience" defaultValue={need?.audience ?? 'individual'}>
                  {NEED_AUDIENCES.map((value) => (
                    <option key={value} value={value}>
                      {audienceLabels(value)}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </div>
        </div>
      </Card>

      <Card as="section">
        <h2 className="mb-1 text-base font-semibold">{t('sections.where')}</h2>
        <p className="mb-4 text-sm text-text-muted">{t('sections.whereHint')}</p>

        <div className="flex flex-col gap-4">
          <label className="flex items-start gap-3 text-sm">
            <input
              type="checkbox"
              name="isRemote"
              defaultChecked={isRemote}
              onChange={(event) => setIsRemote(event.target.checked)}
              className="mt-0.5 size-4 shrink-0 rounded border-border-strong accent-[var(--accent)]"
            />
            <span>
              <span className="font-medium text-text-strong">{fields('remote')}</span>
              <span className="mt-0.5 block text-text-muted">{fields('remoteHint')}</span>
            </span>
          </label>

          <div className="grid gap-4 sm:grid-cols-3">
            <Field
              label={fields('city')}
              optionalLabel={isRemote ? fields('optional') : undefined}
              error={fieldError('city')}
            >
              {({ id, describedBy, invalid }) => (
                <Input
                  id={id}
                  name="city"
                  defaultValue={need?.city ?? ''}
                  aria-describedby={describedBy}
                  aria-invalid={invalid}
                />
              )}
            </Field>
            <Field label={fields('region')} optionalLabel={fields('optional')}>
              {({ id }) => <Input id={id} name="region" defaultValue={need?.region ?? ''} />}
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
                  defaultValue={need?.countryCode ?? ''}
                />
              )}
            </Field>
          </div>

          <ChoiceGroup
            name="languageCodes"
            legend={fields('languages')}
            description={fields('languagesHint')}
            choices={LOCALES.map((code) => ({ value: code, label: localeNames(code) }))}
            defaultValue={need?.languageCodes ?? []}
            max={MAX_NEED_LANGUAGES}
            error={fieldError('languageCodes')}
            countLabel={(selected) =>
              onboarding('selectedCount', { selected, max: MAX_NEED_LANGUAGES })
            }
            maxReachedLabel={onboarding('maxReached', { max: MAX_NEED_LANGUAGES })}
          />
        </div>
      </Card>

      <Card as="section">
        <h2 className="mb-1 text-base font-semibold">{t('sections.who')}</h2>
        <p className="mb-4 text-sm text-text-muted">{t('sections.whoHint')}</p>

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
                  defaultValue={need?.communityId ?? ''}
                  aria-describedby={describedBy}
                  aria-invalid={invalid}
                />
              )}
            </Field>
          ) : null}

          {/* The separate question, next to the one people confuse it with. */}
          <label className="flex items-start gap-3 rounded-control bg-surface-sunken p-3 text-sm">
            <input
              type="checkbox"
              name="isAnonymous"
              defaultChecked={need?.isAnonymous ?? false}
              className="mt-0.5 size-4 shrink-0 rounded border-border-strong accent-[var(--accent)]"
            />
            <span>
              <span className="font-medium text-text-strong">{fields('anonymous')}</span>
              <span className="mt-0.5 block text-text-muted">{fields('anonymousHint')}</span>
            </span>
          </label>
        </div>
      </Card>

      <div className="flex justify-end">
        <SubmitButton pendingLabel={t('form.pending')}>
          {need ? t('form.save') : t('form.create')}
        </SubmitButton>
      </div>
    </form>
  );
}
