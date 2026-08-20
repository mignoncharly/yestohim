'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { CloseIcon } from '@/components/ui/icons';
import { IconButton } from '@/components/ui/button';
import { cn } from '@/lib/utils/cn';

const DISMISSED_KEY = 'impact-network:install-dismissed';

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/**
 * The install invitation.
 *
 * The roadmap asks for a custom prompt and says plainly: avoid aggressive
 * install popups. So this is not a popup. It is a quiet strip at the bottom of
 * the page that:
 *
 *   * never appears on a first visit — it waits until somebody has been here
 *     before, because asking a stranger to install something is the internet
 *     habit this product is trying not to have;
 *   * never blocks anything. No overlay, no dimmed background, nothing to
 *     dismiss before reading the page;
 *   * takes "no" permanently. One dismissal and it does not come back.
 *
 * It also only ever renders when the browser has actually offered an install,
 * so nobody is invited to do something their device cannot do.
 */
export function InstallInvitation() {
  const t = useTranslations('pwa');
  const [event, setEvent] = useState<InstallPromptEvent | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let dismissed = false;
    let seenBefore = false;
    try {
      dismissed = localStorage.getItem(DISMISSED_KEY) === '1';
      seenBefore = localStorage.getItem('impact-network:seen') === '1';
      localStorage.setItem('impact-network:seen', '1');
    } catch {
      // Storage can be unavailable. Treating that as "first visit" means the
      // invitation simply never appears, which is the quieter failure.
      dismissed = true;
    }

    if (dismissed || !seenBefore) return;

    function onPrompt(nativeEvent: Event) {
      // Suppressing the browser's own banner is only defensible because we
      // show something less intrusive in its place.
      nativeEvent.preventDefault();
      setEvent(nativeEvent as InstallPromptEvent);
      setVisible(true);
    }

    window.addEventListener('beforeinstallprompt', onPrompt);
    return () => window.removeEventListener('beforeinstallprompt', onPrompt);
  }, []);

  function dismiss() {
    setVisible(false);
    try {
      localStorage.setItem(DISMISSED_KEY, '1');
    } catch {
      // Nothing to do; it will simply be offered again next time.
    }
  }

  async function install() {
    if (!event) return;
    await event.prompt();
    await event.userChoice;
    dismiss();
  }

  if (!visible || !event) return null;

  return (
    <div
      role="region"
      aria-label={t('label')}
      className={cn(
        'fixed inset-x-0 bottom-0 z-40 md:bottom-4 md:left-auto md:right-4 md:max-w-sm',
        // Clears the mobile navigation bar.
        'mb-[calc(env(safe-area-inset-bottom)+3.75rem)] md:mb-0',
        'mx-3 rounded-card border border-border-subtle bg-surface-raised p-4 shadow-raised',
      )}
    >
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-text-strong">{t('title')}</p>
          <p className="mt-1 text-sm text-text-muted">{t('body')}</p>
        </div>
        <IconButton
          variant="quiet"
          size="sm"
          label={t('dismiss')}
          icon={<CloseIcon />}
          onClick={dismiss}
        />
      </div>

      <div className="mt-3 flex justify-end">
        <Button size="sm" variant="secondary" onClick={install}>
          {t('action')}
        </Button>
      </div>
    </div>
  );
}
