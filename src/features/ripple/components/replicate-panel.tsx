'use client';

import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { FormMessage, useFieldError } from '@/components/forms/form-message';
import { SubmitButton } from '@/components/forms/submit-button';
import { Card } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Select, Textarea } from '@/components/ui/input';
import { IDLE_FORM_STATE } from '@/lib/forms/state';
import {
  declareReplicationAction,
  linkReplicaAction,
  withdrawReplicationAction,
} from '../actions';
import type { MyReplication } from '../queries';

/**
 * "I did this too."
 *
 * Two steps that mean different things. Saying you intend to costs nothing and
 * creates no lineage — an intention is not yet impact, and a chain full of
 * things people meant to do would be worthless. Pointing at the story you
 * actually wrote is what joins the chain.
 *
 * The gap between them is the honest part of this feature, so the panel names
 * it rather than hiding it behind one button.
 */
export function ReplicatePanel({
  locale,
  impactId,
  mine,
  myStories,
}: {
  locale: string;
  impactId: string;
  mine: MyReplication | null;
  /** The viewer's own published stories, to point at. */
  myStories: readonly { id: string; title: string }[];
}) {
  const t = useTranslations('ripple.replicate');

  if (!mine) {
    return <DeclareForm locale={locale} impactId={impactId} />;
  }

  if (mine.status === 'completed' && mine.replicaImpactId) {
    return (
      <Card as="section" tone="accent">
        <h2 className="text-base font-semibold">{t('doneTitle')}</h2>
        <p className="mt-1 text-sm text-text-muted">{t('doneBody')}</p>
        <WithdrawForm locale={locale} impactId={impactId} label={t('withdraw')} />
      </Card>
    );
  }

  return (
    <Card as="section" tone="accent">
      <h2 className="text-base font-semibold">{t('intentTitle')}</h2>
      <p className="mt-1 text-sm text-text-muted">{t('intentBody')}</p>
      <LinkForm locale={locale} impactId={impactId} myStories={myStories} />
      <WithdrawForm locale={locale} impactId={impactId} label={t('withdrawIntent')} />
    </Card>
  );
}

function DeclareForm({ locale, impactId }: { locale: string; impactId: string }) {
  const t = useTranslations('ripple.replicate');
  const [state, formAction] = useActionState(declareReplicationAction, IDLE_FORM_STATE);
  const fieldError = useFieldError(state);

  return (
    <Card as="section" tone="accent">
      <h2 className="text-base font-semibold">{t('title')}</h2>
      <p className="mt-1 text-sm text-text-muted">{t('description')}</p>

      <form action={formAction} className="mt-4 flex flex-col gap-4">
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="impactId" value={impactId} />

        <FormMessage state={state} />

        <Field
          label={t('note')}
          description={t('noteHint')}
          optionalLabel={t('optional')}
          error={fieldError('note')}
        >
          {({ id, describedBy, invalid }) => (
            <Textarea
              id={id}
              name="note"
              rows={2}
              placeholder={t('notePlaceholder')}
              aria-describedby={describedBy}
              aria-invalid={invalid}
            />
          )}
        </Field>

        <div className="flex justify-end">
          <SubmitButton variant="growth" pendingLabel={t('pending')}>
            {t('submit')}
          </SubmitButton>
        </div>
      </form>
    </Card>
  );
}

function LinkForm({
  locale,
  impactId,
  myStories,
}: {
  locale: string;
  impactId: string;
  myStories: readonly { id: string; title: string }[];
}) {
  const t = useTranslations('ripple.replicate');
  const [state, formAction] = useActionState(linkReplicaAction, IDLE_FORM_STATE);
  const fieldError = useFieldError(state);

  if (myStories.length === 0) {
    return <p className="mt-4 text-sm text-text-muted">{t('noStoryYet')}</p>;
  }

  return (
    <form action={formAction} className="mt-4 flex flex-col gap-4">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="impactId" value={impactId} />

      <FormMessage state={state} />

      <Field label={t('chooseStory')} error={fieldError('replicaImpactId')}>
        {({ id }) => (
          <Select id={id} name="replicaImpactId" required>
            {myStories.map((story) => (
              <option key={story.id} value={story.id}>
                {story.title}
              </option>
            ))}
          </Select>
        )}
      </Field>

      <div className="flex justify-end">
        <SubmitButton variant="growth" pendingLabel={t('pending')}>
          {t('link')}
        </SubmitButton>
      </div>
    </form>
  );
}

function WithdrawForm({
  locale,
  impactId,
  label,
}: {
  locale: string;
  impactId: string;
  label: string;
}) {
  const t = useTranslations('ripple.replicate');

  return (
    <form action={withdrawReplicationAction} className="mt-4">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="impactId" value={impactId} />
      <SubmitButton variant="quiet" size="sm" pendingLabel={t('pending')}>
        {label}
      </SubmitButton>
    </form>
  );
}
