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
  COMMUNITY_JOIN_POLICIES,
  COMMUNITY_TYPES,
  COMMUNITY_VISIBILITY_LEVELS,
  type VisibilityLevel,
} from '@/lib/validation/enums';
import {
  MAX_COMMUNITY_DESCRIPTION_LENGTH,
  MAX_COMMUNITY_NAME_LENGTH,
  slugify,
} from '@/lib/validation/community';
import { createCommunityAction } from '../actions';

export function CommunityForm({ locale }: { locale: string }) {
  const t = useTranslations('community.create');
  const fields = useTranslations('community.fields');
  const typeLabels = useTranslations('taxonomy.communityType');
  const visibilityLabels = useTranslations('taxonomy.visibility');
  const joinLabels = useTranslations('community.joinPolicy');

  const [state, formAction] = useActionState(createCommunityAction, IDLE_FORM_STATE);
  const fieldError = useFieldError(state);

  const [name, setName] = useState('');
  const [visibility, setVisibility] = useState<VisibilityLevel>('public');

  return (
    <form action={formAction} className="flex flex-col gap-6">
      <input type="hidden" name="locale" value={locale} />

      <FormMessage state={state} />

      <Card as="section">
        <h2 className="mb-4 text-base font-semibold">{t('about')}</h2>

        <div className="flex flex-col gap-4">
          <Field label={fields('name')} error={fieldError('name')} required>
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                name="name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={MAX_COMMUNITY_NAME_LENGTH}
                required
                placeholder={fields('namePlaceholder')}
                aria-describedby={describedBy}
                aria-invalid={invalid}
              />
            )}
          </Field>

          {/* Derived from the name and shown rather than asked for. Somebody
              starting a parents' group should not have to think about URLs. */}
          <Field
            label={fields('slug')}
            description={fields('slugHint')}
            error={fieldError('slug')}
          >
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                name="slug"
                defaultValue=""
                placeholder={slugify(name) || fields('slugPlaceholder')}
                aria-describedby={describedBy}
                aria-invalid={invalid}
              />
            )}
          </Field>

          <Field
            label={fields('description')}
            description={fields('descriptionHint')}
            optionalLabel={fields('optional')}
            error={fieldError('description')}
          >
            {({ id, describedBy, invalid }) => (
              <Textarea
                id={id}
                name="description"
                rows={4}
                maxLength={MAX_COMMUNITY_DESCRIPTION_LENGTH}
                aria-describedby={describedBy}
                aria-invalid={invalid}
              />
            )}
          </Field>

          <Field label={fields('type')}>
            {({ id }) => (
              <Select id={id} name="communityType" defaultValue="local">
                {COMMUNITY_TYPES.map((value) => (
                  <option key={value} value={value}>
                    {typeLabels(value)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
      </Card>

      <Card as="section">
        <h2 className="mb-4 text-base font-semibold">{t('where')}</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label={fields('city')} optionalLabel={fields('optional')}>
            {({ id }) => <Input id={id} name="city" />}
          </Field>
          <Field label={fields('region')} optionalLabel={fields('optional')}>
            {({ id }) => <Input id={id} name="region" />}
          </Field>
          <Field
            label={fields('countryCode')}
            optionalLabel={fields('optional')}
            error={fieldError('countryCode')}
          >
            {({ id }) => <Input id={id} name="countryCode" maxLength={2} className="uppercase" />}
          </Field>
        </div>
      </Card>

      <Card as="section">
        <h2 className="mb-4 text-base font-semibold">{t('access')}</h2>

        <div className="flex flex-col gap-4">
          <Field label={fields('visibility')} error={fieldError('visibility')}>
            {({ id }) => (
              <Select
                id={id}
                name="visibility"
                value={visibility}
                onChange={(event) => setVisibility(event.target.value as VisibilityLevel)}
              >
                {COMMUNITY_VISIBILITY_LEVELS.map((value) => (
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

          <Field label={fields('joinPolicy')} description={fields('joinPolicyHint')}>
            {({ id }) => (
              <Select id={id} name="joinPolicy" defaultValue="request">
                {COMMUNITY_JOIN_POLICIES.map((value) => (
                  <option key={value} value={value}>
                    {joinLabels(value)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
      </Card>

      <div className="flex justify-end">
        <SubmitButton pendingLabel={t('pending')}>{t('submit')}</SubmitButton>
      </div>
    </form>
  );
}
