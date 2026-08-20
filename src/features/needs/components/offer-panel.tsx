'use client';

import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { FormMessage, useFieldError } from '@/components/forms/form-message';
import { SubmitButton } from '@/components/forms/submit-button';
import { Avatar } from '@/components/ui/avatar';
import { Card } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Textarea } from '@/components/ui/input';
import { HelpOfferStatusPill } from '@/components/ui/status-pill';
import { IDLE_FORM_STATE } from '@/lib/forms/state';
import { getPublicAvatarUrl } from '@/features/profiles/avatar';
import { MAX_OFFER_MESSAGE_LENGTH, offerActionsFor } from '@/lib/validation/need';
import type { HelpOfferStatus } from '@/lib/validation/enums';
import { offerHelpAction, transitionOfferAction } from '../actions';
import type { HelpOfferView } from '../queries';

/**
 * "I can help."
 *
 * The message is optional. Requiring a paragraph before someone may offer to
 * carry a box would filter for eloquence rather than availability.
 */
export function OfferHelpForm({
  locale,
  needId,
  fromMatch = false,
}: {
  locale: string;
  needId: string;
  /**
   * Whether the person arrived from a recommendation. Carried in the link and
   * recorded on the offer, so matching can be judged by the help it produced.
   * Nothing is recorded about people who arrive, look and leave.
   */
  fromMatch?: boolean;
}) {
  const t = useTranslations('need.offer');
  const [state, formAction] = useActionState(offerHelpAction, IDLE_FORM_STATE);
  const fieldError = useFieldError(state);

  if (state.status === 'success') {
    return (
      <Card as="section">
        <FormMessage state={state} />
      </Card>
    );
  }

  return (
    <Card as="section" tone="accent">
      <h2 className="mb-1 text-base font-semibold">{t('title')}</h2>
      <p className="mb-4 text-sm text-text-muted">{t('description')}</p>

      <form action={formAction} className="flex flex-col gap-4">
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="needId" value={needId} />
        {fromMatch ? <input type="hidden" name="fromMatch" value="true" /> : null}

        <FormMessage state={state} />

        <Field
          label={t('message')}
          description={t('messageHint')}
          optionalLabel={t('optional')}
          error={fieldError('message')}
        >
          {({ id, describedBy, invalid }) => (
            <Textarea
              id={id}
              name="message"
              rows={3}
              maxLength={MAX_OFFER_MESSAGE_LENGTH}
              placeholder={t('messagePlaceholder')}
              aria-describedby={describedBy}
              aria-invalid={invalid}
            />
          )}
        </Field>

        <div className="flex justify-end">
          <SubmitButton pendingLabel={t('pending')}>{t('submit')}</SubmitButton>
        </div>
      </form>
    </Card>
  );
}

/**
 * One offer, with whatever this viewer can do to it next.
 *
 * The available actions come from the shared transition table, which mirrors
 * the trigger that actually enforces them — so a button appears exactly when
 * the update would be accepted, and the database still checks independently.
 */
export function OfferRow({
  locale,
  offer,
  actor,
  safety,
  children,
}: {
  locale: string;
  offer: HelpOfferView;
  actor: 'helper' | 'requester';
  /**
   * Report, mute and block for the person on the other side, rendered by the
   * page because only the page knows whether there is a person to act on — an
   * anonymous requester has no id here by design.
   */
  safety?: React.ReactNode;
  /** The conversation, rendered by the page. */
  children?: React.ReactNode;
}) {
  const t = useTranslations('need.offer');
  const actions = offerActionsFor(offer.status, actor);

  return (
    <Card as="li">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Avatar
            src={getPublicAvatarUrl(offer.helperAvatarPath)}
            name={offer.helperName}
            fallbackLabel={t('someone')}
            size="md"
          />
          <div className="min-w-0">
            <p className="text-sm font-medium text-text-strong">
              {actor === 'helper' ? t('yourOffer') : (offer.helperName ?? t('someone'))}
            </p>
            <HelpOfferStatusPill status={offer.status} />
          </div>
        </div>
      </div>

      {offer.message ? (
        <p className="mt-3 text-pretty text-sm text-text-default">{offer.message}</p>
      ) : null}

      {actions.length > 0 ? (
        <div className="mt-4 flex flex-wrap gap-2">
          {actions.map((next) => (
            <OfferAction
              key={next}
              locale={locale}
              offerId={offer.id}
              next={next}
              label={t(`actions.${next}`)}
              pendingLabel={t('pending')}
            />
          ))}
        </div>
      ) : null}

      {children}

      {safety ? (
        <div className="mt-5 border-t border-border-subtle pt-4">{safety}</div>
      ) : null}
    </Card>
  );
}

const DESTRUCTIVE: readonly HelpOfferStatus[] = ['declined', 'withdrawn', 'cancelled'];

function OfferAction({
  locale,
  offerId,
  next,
  label,
  pendingLabel,
}: {
  locale: string;
  offerId: string;
  next: HelpOfferStatus;
  label: string;
  pendingLabel: string;
}) {
  return (
    <form action={transitionOfferAction}>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="offerId" value={offerId} />
      <input type="hidden" name="status" value={next} />
      <SubmitButton
        size="sm"
        variant={
          DESTRUCTIVE.includes(next) ? 'secondary' : next === 'completed' ? 'growth' : 'primary'
        }
        pendingLabel={pendingLabel}
      >
        {label}
      </SubmitButton>
    </form>
  );
}
