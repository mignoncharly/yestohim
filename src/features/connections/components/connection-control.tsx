'use client';

import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { FormMessage } from '@/components/forms/form-message';
import { SubmitButton } from '@/components/forms/submit-button';
import { IDLE_FORM_STATE } from '@/lib/forms/state';
import type { ConnectionStatus } from '@/lib/validation/enums';
import { acknowledgeConnectionAction, withdrawConnectionAction } from '../actions';

/**
 * The one control connections have.
 *
 * It is not a Follow button and the differences are worth naming, because from
 * a distance any single button on a profile looks like one:
 *
 *   * **It is not there for most people.** `status` is `none` for anybody the
 *     viewer has not been through something with, and this renders nothing at
 *     all. There is no greyed-out version and no "request" — eligibility comes
 *     from a completed interaction, so there is nothing to ask for.
 *   * **It is symmetric.** Pressing it once says one thing; the connection
 *     exists only when the other person has said it too, and the wording says
 *     so rather than implying a relationship that does not exist yet.
 *   * **It produces no number.** Nothing on this profile or any other counts
 *     these.
 *
 * The label is "we know each other", not "connect". The claim being made is
 * about a shared history that already happened, which is the only claim the
 * database will accept.
 */
export function ConnectionControl({
  locale,
  profileId,
  status,
}: {
  locale: string;
  profileId: string;
  status: ConnectionStatus;
}) {
  const t = useTranslations('connections');
  const [acknowledgeState, acknowledge] = useActionState(
    acknowledgeConnectionAction,
    IDLE_FORM_STATE,
  );
  const [withdrawState, withdraw] = useActionState(withdrawConnectionAction, IDLE_FORM_STATE);

  // Nothing between these two people. No control, no placeholder, no hint that
  // one might appear — the absence is the honest state.
  if (status === 'none') return null;

  const connected = status === 'connected';
  const waiting = status === 'awaiting_them';
  const action = connected || waiting ? withdraw : acknowledge;

  // Whichever of the two actions last said something. Two `useActionState`
  // hooks rather than one because the button submits to a different action
  // depending on the state, and a single hook would carry the previous
  // action's result into the next render of the other one.
  const message = acknowledgeState.status === 'idle' ? withdrawState : acknowledgeState;

  return (
    <div className="flex flex-col gap-2">
      <FormMessage state={message} />

      <form action={action} className="flex flex-wrap items-center gap-3">
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="profileId" value={profileId} />

        <SubmitButton
          size="sm"
          variant={connected || waiting ? 'quiet' : 'secondary'}
          pendingLabel={t('pending')}
        >
          {t(`action.${status}`)}
        </SubmitButton>

        <p className="min-w-0 flex-1 text-xs text-text-muted">{t(`hintByStatus.${status}`)}</p>
      </form>
    </div>
  );
}
