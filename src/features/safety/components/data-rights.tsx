'use client';

import { useActionState, useState } from 'react';
import { useTranslations } from 'next-intl';
import { FormMessage } from '@/components/forms/form-message';
import { SubmitButton } from '@/components/forms/submit-button';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { IDLE_FORM_STATE } from '@/lib/forms/state';
import { createClient } from '@/lib/supabase/client';
import { deleteAccountAction, withdrawConsentAction } from '../actions';

/**
 * Taking a copy of your data.
 *
 * Runs in the browser against the person's own session, because the export
 * function is keyed to `auth.uid()` and there is no id to pass — it is
 * impossible to export anybody else even by trying. The file is assembled and
 * downloaded locally, so a copy of somebody's whole history never has to pass
 * through a server log on its way out.
 */
export function ExportButton({ locale }: { locale: string }) {
  const t = useTranslations('safety.privacy.export');
  const [state, setState] = useState<'idle' | 'working' | 'failed'>('idle');

  async function download() {
    setState('working');
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc('export_my_data');
      if (error || !data) throw error ?? new Error('empty');

      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `impact-network-export-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      URL.revokeObjectURL(url);
      setState('idle');
    } catch {
      setState('failed');
    }
  }

  return (
    <div className="mt-4 flex flex-col gap-2">
      <div>
        <Button variant="secondary" onClick={download} disabled={state === 'working'}>
          {state === 'working' ? t('working') : t('action')}
        </Button>
      </div>
      {state === 'failed' ? (
        <p role="alert" className="text-sm text-danger-text">
          {t('failed')}
        </p>
      ) : null}
      <p className="text-xs text-text-muted">{t('note')}</p>
      <input type="hidden" value={locale} readOnly />
    </div>
  );
}

/**
 * Withdrawing every consent at once.
 *
 * One control that pulls your name out of everything anybody else published
 * about you. The stories stay — they belong to the people who wrote them and
 * describe things that happened — but they stop saying who.
 */
export function ConsentWithdrawalForm({ locale }: { locale: string }) {
  const t = useTranslations('safety.privacy.consent');
  const [state, formAction] = useActionState(withdrawConsentAction, IDLE_FORM_STATE);

  return (
    <Card as="section">
      <h2 className="text-base font-semibold">{t('title')}</h2>
      <p className="mt-1 text-pretty text-sm text-text-muted">{t('description')}</p>

      <form action={formAction} className="mt-4 flex flex-col gap-3">
        <input type="hidden" name="locale" value={locale} />
        <FormMessage state={state} />
        <div className="flex justify-end">
          <SubmitButton variant="secondary" pendingLabel={t('working')}>
            {t('action')}
          </SubmitButton>
        </div>
      </form>
    </Card>
  );
}

/**
 * Leaving.
 *
 * A typed confirmation rather than a modal with an OK button. This is
 * irreversible, and somebody should have written the word before it happens —
 * a dialog you can dismiss by reflex is not consent to delete your own
 * history.
 *
 * What the copy says about the audit trail is the honest part: records that a
 * transition happened, by whom and when, survive. They contain no content, and
 * keeping them is what makes "confirmed by the person it helped" checkable a
 * year later.
 */
export function DeleteAccountForm({ locale }: { locale: string }) {
  const t = useTranslations('safety.privacy.delete');
  const [state, formAction] = useActionState(deleteAccountAction, IDLE_FORM_STATE);
  const [open, setOpen] = useState(false);

  const expected = t('confirmationWord');

  return (
    <Card as="section" className="border-danger">
      <h2 className="text-base font-semibold text-danger-text">{t('title')}</h2>
      <p className="mt-1 text-pretty text-sm text-text-muted">{t('description')}</p>
      <p className="mt-2 text-pretty text-sm text-text-muted">{t('auditNote')}</p>

      {!open ? (
        <div className="mt-4">
          <Button variant="danger" onClick={() => setOpen(true)}>
            {t('reveal')}
          </Button>
        </div>
      ) : (
        <form action={formAction} className="mt-4 flex flex-col gap-4">
          <input type="hidden" name="locale" value={locale} />
          <input type="hidden" name="expected" value={expected} />

          <FormMessage state={state} />

          <Field label={t('confirmLabel', { word: expected })}>
            {({ id }) => (
              <Input id={id} name="confirmation" required autoComplete="off" />
            )}
          </Field>

          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>
              {t('cancel')}
            </Button>
            <SubmitButton variant="danger" pendingLabel={t('working')}>
              {t('confirm')}
            </SubmitButton>
          </div>
        </form>
      )}
    </Card>
  );
}
