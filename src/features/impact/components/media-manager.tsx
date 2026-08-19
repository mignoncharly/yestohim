'use client';

import Image from 'next/image';
import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { FormMessage } from '@/components/forms/form-message';
import { SubmitButton } from '@/components/forms/submit-button';
import { Card } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { IDLE_FORM_STATE } from '@/lib/forms/state';
import { IMAGE_MIME_TYPES, MAX_IMPACT_MEDIA_BYTES } from '@/lib/validation/upload';
import { MAX_ALT_TEXT_LENGTH, MAX_MEDIA_PER_STORY } from '@/lib/validation/impact';
import { addImpactMediaAction, removeImpactMediaAction } from '../actions';
import type { ImpactMediaView } from '../queries';

/**
 * Photographs on a story.
 *
 * The upload is its own form, separate from the story text: a rejected image
 * must not throw away what someone just wrote. Alt text is asked for every
 * time — a photograph nobody can see is also a photograph a blind reader
 * cannot see, and asking once at upload is the only moment the author still
 * remembers what is in it.
 */
export function MediaManager({
  locale,
  impactId,
  media,
}: {
  locale: string;
  impactId: string;
  media: readonly ImpactMediaView[];
}) {
  const t = useTranslations('impact.media');
  const [state, formAction] = useActionState(addImpactMediaAction, IDLE_FORM_STATE);

  const accept = Object.keys(IMAGE_MIME_TYPES).join(',');
  const maxMegabytes = Math.round(MAX_IMPACT_MEDIA_BYTES / (1024 * 1024));
  const atLimit = media.length >= MAX_MEDIA_PER_STORY;

  return (
    <Card as="section">
      <h2 className="mb-1 text-base font-semibold">{t('title')}</h2>
      <p className="mb-4 text-sm text-text-muted">{t('privacyNote')}</p>

      {media.length > 0 ? (
        <ul className="mb-4 grid gap-3 sm:grid-cols-2">
          {media.map((item) => (
            <li key={item.id} className="overflow-hidden rounded-card border border-border-subtle">
              {item.url ? (
                <Image
                  src={item.url}
                  alt={item.altText ?? ''}
                  width={400}
                  height={300}
                  unoptimized
                  className="h-40 w-full object-cover"
                />
              ) : null}
              <div className="flex items-center justify-between gap-2 p-3">
                <p className="min-w-0 truncate text-xs text-text-muted">
                  {item.altText || t('noAltText')}
                </p>
                <form action={removeImpactMediaAction}>
                  <input type="hidden" name="locale" value={locale} />
                  <input type="hidden" name="mediaId" value={item.id} />
                  <SubmitButton variant="quiet" size="sm" pendingLabel={t('removing')}>
                    {t('remove')}
                  </SubmitButton>
                </form>
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      {atLimit ? (
        <p className="text-sm text-text-muted">{t('limitReached', { max: MAX_MEDIA_PER_STORY })}</p>
      ) : (
        <form action={formAction} className="flex flex-col gap-4">
          <input type="hidden" name="locale" value={locale} />
          <input type="hidden" name="impactId" value={impactId} />

          <FormMessage state={state} />

          <Field label={t('choose')} description={t('constraints', { size: maxMegabytes })}>
            {({ id, describedBy }) => (
              <input
                id={id}
                type="file"
                name="photo"
                accept={accept}
                required
                aria-describedby={describedBy}
                className="w-full text-sm text-text-muted file:mr-3 file:min-h-9 file:rounded-control file:border file:border-border-strong file:bg-surface-raised file:px-3 file:text-sm file:font-medium file:text-text-strong hover:file:bg-surface-sunken"
              />
            )}
          </Field>

          <Field label={t('altText')} description={t('altTextHint')}>
            {({ id, describedBy }) => (
              <Input
                id={id}
                name="altText"
                maxLength={MAX_ALT_TEXT_LENGTH}
                aria-describedby={describedBy}
              />
            )}
          </Field>

          <div className="flex justify-end">
            <SubmitButton variant="secondary" pendingLabel={t('pending')}>
              {t('submit')}
            </SubmitButton>
          </div>
        </form>
      )}
    </Card>
  );
}
