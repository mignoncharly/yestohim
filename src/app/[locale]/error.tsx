'use client';

import { useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { AlertIcon } from '@/components/ui/icons';

/**
 * Route-level error boundary.
 *
 * The message never contains the error itself: an unhandled failure in this
 * product can carry a need, a name or a story in its payload, and none of that
 * belongs on screen. The digest is enough to find the entry in the server log.
 */
export default function LocaleError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations('errors.unexpected');

  useEffect(() => {
    console.error('[app] unhandled route error', error.digest ?? error.message);
  }, [error]);

  return (
    <EmptyState
      layout="page"
      icon={<AlertIcon />}
      title={t('title')}
      description={t('description')}
      action={
        <Button variant="secondary" onClick={reset}>
          {t('action')}
        </Button>
      }
    />
  );
}
