'use client';

import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { FormMessage } from '@/components/forms/form-message';
import { SubmitButton } from '@/components/forms/submit-button';
import { Card } from '@/components/ui/card';
import { IDLE_FORM_STATE } from '@/lib/forms/state';
import { OFFERED_CHANNELS } from '@/lib/validation/notification';
import { savePreferencesAction } from '../actions';
import type { PreferenceRow } from '../queries';

/**
 * Notification preferences.
 *
 * A grid of type against channel, because "granular" in the roadmap means a
 * person can want an email when their help is accepted and nothing at all when
 * a request appears nearby — and those are genuinely different wishes.
 *
 * Two channels, not three. Push was offered here from Phase 8 with nothing
 * behind it — no service-worker handler, no subscription, no sender — and a
 * switch that changes nothing is a lie told politely. It comes back when it
 * delivers something; the note under the grid says so plainly meanwhile.
 */
export function PreferencesForm({
  locale,
  preferences,
}: {
  locale: string;
  preferences: readonly PreferenceRow[];
}) {
  const t = useTranslations('notifications');
  const [state, formAction] = useActionState(savePreferencesAction, IDLE_FORM_STATE);

  return (
    <form action={formAction} className="flex flex-col gap-6">
      <input type="hidden" name="locale" value={locale} />

      <FormMessage state={state} />

      <Card as="section" padded={false} className="overflow-x-auto">
        <table className="w-full min-w-[32rem] text-sm">
          <caption className="sr-only">{t('preferences.tableCaption')}</caption>
          <thead>
            <tr className="border-b border-border-subtle">
              <th scope="col" className="p-4 text-left font-medium text-text-strong">
                {t('preferences.type')}
              </th>
              {OFFERED_CHANNELS.map((channel) => (
                <th key={channel} scope="col" className="p-4 text-center font-medium">
                  <span className="block text-text-strong">{t(`channels.${channel}`)}</span>
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {preferences.map((row) => (
              <tr key={row.notificationType} className="border-b border-border-subtle last:border-0">
                <th scope="row" className="p-4 text-left font-normal">
                  <span className="block font-medium text-text-strong">
                    {t(`types.${row.notificationType.replace('.', '_')}`)}
                  </span>
                  <span className="mt-0.5 block text-xs text-text-muted">
                    {t(`typeHints.${row.notificationType.replace('.', '_')}`)}
                  </span>
                </th>

                {OFFERED_CHANNELS.map((channel) => {
                  const checked = channel === 'in_app' ? row.inApp : row.email;
                  return (
                    <td key={channel} className="p-4 text-center">
                      <input
                        type="checkbox"
                        name={`${row.notificationType}:${channel}`}
                        defaultChecked={checked}
                        aria-label={`${t(
                          `types.${row.notificationType.replace('.', '_')}`,
                        )} — ${t(`channels.${channel}`)}`}
                        className="size-4 rounded border-border-strong accent-[var(--accent)]"
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <p className="text-sm text-text-muted">{t('preferences.note')}</p>
      <p className="text-sm text-text-muted">{t('preferences.channelNote')}</p>

      <div className="flex justify-end">
        <SubmitButton pendingLabel={t('working')}>{t('preferences.save')}</SubmitButton>
      </div>
    </form>
  );
}
