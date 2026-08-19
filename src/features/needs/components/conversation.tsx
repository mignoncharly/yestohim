'use client';

import { useActionState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { FormMessage, useFieldError } from '@/components/forms/form-message';
import { SubmitButton } from '@/components/forms/submit-button';
import { Field } from '@/components/ui/field';
import { Textarea } from '@/components/ui/input';
import { cn } from '@/lib/utils/cn';
import { IDLE_FORM_STATE } from '@/lib/forms/state';
import { MAX_CONVERSATION_MESSAGE_LENGTH } from '@/lib/validation/need';
import { retractNeedMessageAction, sendNeedMessageAction } from '../actions';
import type { NeedMessageView } from '../queries';

/**
 * The conversation attached to one offer.
 *
 * Two people, scoped to the offer rather than to the Need — see the migration
 * for why. Sides are placed using `fromRequester`, never by comparing profile
 * ids, because on an anonymous Need the requester has no id in this data and
 * that is the point.
 *
 * A message can be retracted but never edited. Changing words after they were
 * read is worse than leaving them, and in a thread where one party may be
 * anonymous it is also unfalsifiable.
 */
export function Conversation({
  locale,
  helpOfferId,
  needId,
  messages,
  viewerIsRequester,
}: {
  locale: string;
  helpOfferId: string;
  needId: string;
  messages: readonly NeedMessageView[];
  viewerIsRequester: boolean;
}) {
  const t = useTranslations('need.conversation');
  const format = useFormatter();
  const [state, formAction] = useActionState(sendNeedMessageAction, IDLE_FORM_STATE);
  const fieldError = useFieldError(state);

  return (
    <section className="mt-5 border-t border-border-subtle pt-5">
      <h3 className="text-sm font-semibold text-text-strong">{t('title')}</h3>
      <p className="mt-1 text-xs text-text-muted">{t('scopeNote')}</p>

      {messages.length === 0 ? (
        <p className="mt-4 text-sm text-text-muted">{t('empty')}</p>
      ) : (
        <ul className="mt-4 flex flex-col gap-3">
          {messages.map((message) => {
            const mine = message.fromRequester === viewerIsRequester;
            return (
              <li
                key={message.id}
                className={cn('flex flex-col gap-1', mine ? 'items-end' : 'items-start')}
              >
                <div
                  className={cn(
                    'max-w-[85%] rounded-card px-3 py-2 text-sm',
                    mine
                      ? 'bg-accent-subtle text-accent-text'
                      : 'bg-surface-sunken text-text-default',
                  )}
                >
                  <p className="text-pretty whitespace-pre-line">{message.body}</p>
                </div>

                <div className="flex items-center gap-2 text-xs text-text-muted">
                  <span>{format.relativeTime(new Date(message.createdAt))}</span>
                  {mine ? (
                    <form action={retractNeedMessageAction}>
                      <input type="hidden" name="locale" value={locale} />
                      <input type="hidden" name="messageId" value={message.id} />
                      <input type="hidden" name="needId" value={needId} />
                      <button
                        type="submit"
                        className="underline underline-offset-2 hover:text-text-strong"
                      >
                        {t('retract')}
                      </button>
                    </form>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <form action={formAction} className="mt-4 flex flex-col gap-3">
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="helpOfferId" value={helpOfferId} />

        <FormMessage state={state} />

        <Field label={t('write')} error={fieldError('body')}>
          {({ id, describedBy, invalid }) => (
            <Textarea
              id={id}
              name="body"
              rows={2}
              maxLength={MAX_CONVERSATION_MESSAGE_LENGTH}
              required
              placeholder={t('placeholder')}
              aria-describedby={describedBy}
              aria-invalid={invalid}
            />
          )}
        </Field>

        <div className="flex justify-end">
          <SubmitButton size="sm" variant="secondary" pendingLabel={t('sending')}>
            {t('send')}
          </SubmitButton>
        </div>
      </form>
    </section>
  );
}
