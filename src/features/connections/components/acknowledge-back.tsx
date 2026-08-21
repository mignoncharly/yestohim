'use client';

import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { SubmitButton } from '@/components/forms/submit-button';
import { IDLE_FORM_STATE } from '@/lib/forms/state';
import { acknowledgeConnectionAction } from '../actions';

/**
 * Answering an acknowledgement from the profile page.
 *
 * The same action as the control on somebody's profile, in the one other place
 * it is needed: next to the person who is waiting. Making somebody navigate to
 * a profile to complete something they have already been shown would be a
 * small piece of friction with nothing on the other side of it.
 *
 * There is no "decline". Ignoring an acknowledgement is declining it, silently
 * and with no notification to the other person — the same asymmetry muting has,
 * and for the same reason: a refusal somebody is told about is a refusal they
 * can take badly.
 */
export function AcknowledgeBack({ locale, profileId }: { locale: string; profileId: string }) {
  const t = useTranslations('connections');
  const [, formAction] = useActionState(acknowledgeConnectionAction, IDLE_FORM_STATE);

  return (
    <form action={formAction}>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="profileId" value={profileId} />
      <SubmitButton size="sm" variant="secondary" pendingLabel={t('pending')}>
        {t('action.awaiting_you')}
      </SubmitButton>
    </form>
  );
}
