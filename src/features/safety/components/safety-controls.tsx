'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { SubmitButton } from '@/components/forms/submit-button';
import { useToast } from '@/components/ui/toast';
import type { REPORTABLE_ENTITY_TYPES } from '@/lib/validation/enums';
import { blockAction, toggleMuteAction } from '../actions';
import { ReportDialog } from './report-dialog';

/**
 * What you can do about another person.
 *
 * Three controls, and the differences between them are the point:
 *
 *  - **Report** asks somebody else to look. It says nothing about what will
 *    happen, because a person decides that.
 *  - **Block** is mutual and immediate. It is behind a confirmation because it
 *    is the only one that changes what the *other* person can see, and because
 *    undoing it means finding them again in a list of settings.
 *  - **Mute** is one-way, silent, and reversible in a click. It is the option
 *    for "I do not want to read this", which is most of the cases, and keeping
 *    it cheap is what stops people reaching for blocking instead.
 *
 * Muting is the one action in this product with no visible consequence
 * anywhere — that is its design — so it is also the one that genuinely needs a
 * toast. Without it, the only feedback for turning someone off is that nothing
 * happens, which is indistinguishable from a broken button.
 *
 * These are quiet controls, at the bottom of whatever they belong to. A
 * prominent block button next to a person's name teaches people to see each
 * other as things to be managed.
 */
export function SafetyControls({
  locale,
  profileId,
  isMuted,
  entityType = 'profile',
  entityId,
}: {
  locale: string;
  profileId: string;
  isMuted: boolean;
  /** What the report is about, when it is not the person themselves. */
  entityType?: (typeof REPORTABLE_ENTITY_TYPES)[number];
  entityId?: string;
}) {
  const t = useTranslations('safety.block');
  const { showToast } = useToast();
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();

  function toggleMute() {
    const form = new FormData();
    form.set('locale', locale);
    form.set('profileId', profileId);

    startTransition(async () => {
      await toggleMuteAction(form);
      showToast(isMuted ? t('unmuted') : t('muted'), 'success');
    });
  }

  return (
    <div className="flex flex-wrap items-center justify-center gap-2">
      <ReportDialog locale={locale} entityType={entityType} entityId={entityId ?? profileId} />

      <Button variant="quiet" size="sm" onClick={toggleMute} disabled={pending}>
        {pending ? t('pending') : isMuted ? t('unmute') : t('mute')}
      </Button>

      <Button variant="quiet" size="sm" onClick={() => setConfirming(true)}>
        {t('block')}
      </Button>

      <Dialog
        open={confirming}
        onClose={() => setConfirming(false)}
        title={t('confirmTitle')}
        description={t('blockNote')}
        closeLabel={t('close')}
      >
        <form action={blockAction} className="flex justify-end gap-2">
          <input type="hidden" name="locale" value={locale} />
          <input type="hidden" name="profileId" value={profileId} />
          <Button variant="secondary" size="sm" onClick={() => setConfirming(false)}>
            {t('cancel')}
          </Button>
          <SubmitButton variant="danger" size="sm" pendingLabel={t('pending')}>
            {t('block')}
          </SubmitButton>
        </form>
      </Dialog>
    </div>
  );
}
