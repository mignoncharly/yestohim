'use client';

import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { FormMessage } from '@/components/forms/form-message';
import { SubmitButton } from '@/components/forms/submit-button';
import { Avatar } from '@/components/ui/avatar';
import { Card } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { IDLE_FORM_STATE } from '@/lib/forms/state';
import { IMAGE_MIME_TYPES, MAX_AVATAR_BYTES } from '@/lib/validation/upload';
import { updateAvatarAction } from '../actions';

/**
 * Avatar upload.
 *
 * Its own form, separate from the profile edit form: a file upload and a set
 * of text fields fail for completely different reasons, and pairing them means
 * a rejected image also throws away everything else the person just typed.
 *
 * The `accept` attribute mirrors the server's allowlist so the file picker
 * shows the right files. It is a convenience — the server checks the MIME type
 * and the size again, and the Storage policy checks them a third time.
 */
export function AvatarForm({
  locale,
  avatarUrl,
  displayName,
}: {
  locale: string;
  avatarUrl: string | null;
  displayName: string | null;
}) {
  const t = useTranslations('profile.avatar');
  const [state, formAction] = useActionState(updateAvatarAction, IDLE_FORM_STATE);

  const accept = Object.keys(IMAGE_MIME_TYPES).join(',');
  const maxMegabytes = Math.round(MAX_AVATAR_BYTES / (1024 * 1024));

  return (
    <Card as="section">
      <h2 className="mb-4 text-base font-semibold">{t('title')}</h2>

      <form action={formAction} className="flex flex-col gap-4">
        <input type="hidden" name="locale" value={locale} />

        <FormMessage state={state} />

        <div className="flex items-center gap-4">
          <Avatar src={avatarUrl} name={displayName} fallbackLabel={t('current')} size="lg" />

          <Field
            label={t('choose')}
            description={t('constraints', { size: maxMegabytes })}
            className="min-w-0 flex-1"
          >
            {({ id, describedBy }) => (
              <input
                id={id}
                type="file"
                name="avatar"
                accept={accept}
                required
                aria-describedby={describedBy}
                className="w-full text-sm text-text-muted file:mr-3 file:min-h-9 file:rounded-control file:border file:border-border-strong file:bg-surface-raised file:px-3 file:text-sm file:font-medium file:text-text-strong hover:file:bg-surface-sunken"
              />
            )}
          </Field>
        </div>

        <div className="flex justify-end">
          <SubmitButton variant="secondary" pendingLabel={t('pending')}>
            {t('submit')}
          </SubmitButton>
        </div>
      </form>
    </Card>
  );
}
