'use client';

import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { FormMessage } from '@/components/forms/form-message';
import { SubmitButton } from '@/components/forms/submit-button';
import { Card } from '@/components/ui/card';
import { IDLE_FORM_STATE } from '@/lib/forms/state';
import { setImpactStatusAction } from '../actions';

/**
 * Publishing is separate from saving.
 *
 * A story about another person should never go public on the same click that
 * wrote it, so the create action always produces a draft and this is the only
 * control that changes that.
 *
 * It is a client component for one reason: publishing is the request most
 * likely to be *refused* — the age floor lives on exactly this transition —
 * and the refusal needs somewhere to appear. As a plain server-action form the
 * failure was invisible, and the redirect afterwards made an update that never
 * happened look successful.
 */
export function PublishPanel({
  locale,
  impactId,
  status,
}: {
  locale: string;
  impactId: string;
  status: string;
}) {
  const t = useTranslations('impact.publish');
  const [state, formAction] = useActionState(setImpactStatusAction, IDLE_FORM_STATE);
  const published = status === 'published';

  return (
    <Card as="section" tone="accent">
      <h2 className="text-base font-semibold">{t(published ? 'publishedTitle' : 'draftTitle')}</h2>
      <p className="mt-1 text-sm text-text-muted">
        {t(published ? 'publishedBody' : 'draftBody')}
      </p>

      <form action={formAction} className="mt-4 flex flex-col gap-3">
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="impactId" value={impactId} />
        <input type="hidden" name="status" value={published ? 'draft' : 'published'} />

        <FormMessage state={state} />

        <div>
          <SubmitButton
            variant={published ? 'secondary' : 'primary'}
            pendingLabel={t('pending')}
          >
            {t(published ? 'unpublish' : 'publish')}
          </SubmitButton>
        </div>
      </form>
    </Card>
  );
}
