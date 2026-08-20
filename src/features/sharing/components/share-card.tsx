'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { LinkIcon } from '@/components/ui/icons';
import { shareUrlFor, type ShareTarget } from '../shareable';

const TARGETS: readonly ShareTarget[] = ['whatsapp', 'linkedin', 'facebook', 'x', 'copy'];

/**
 * Sharing an Impact Card.
 *
 * Rendered only when `isShareable` says so, which the page decides — this
 * component is never the thing standing between a private story and the
 * internet.
 *
 * The preview shows what will actually be sent, before it is sent. Somebody
 * sharing a story about helping a family should be able to see, in advance,
 * that the card says what the action was and not who received it.
 */
export function ShareCard({
  url,
  headline,
  attribution,
}: {
  url: string;
  /** The action, which leads. */
  headline: string;
  /** The author, small. */
  attribution: string;
}) {
  const t = useTranslations('sharing');
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(`${headline} — ${url}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 4_000);
    } catch {
      // Clipboard access can be refused. The URL is on screen either way.
    }
  }

  return (
    <Card as="section">
      <h2 className="text-base font-semibold">{t('title')}</h2>
      <p className="mt-1 text-sm text-text-muted">{t('description')}</p>

      {/* What will be sent, shown before it is sent. */}
      <div className="mt-4 rounded-card border border-border-subtle bg-surface-sunken p-4">
        <p className="text-pretty text-base font-medium text-text-strong">{headline}</p>
        <p className="mt-2 text-xs text-text-muted">{attribution}</p>
      </div>

      <ul className="mt-4 flex flex-wrap gap-2">
        {TARGETS.map((target) => {
          const href = shareUrlFor(target, url, headline);

          if (!href) {
            return (
              <li key={target}>
                <Button variant="secondary" size="sm" onClick={copy} iconLeading={<LinkIcon className="size-4" />}>
                  {copied ? t('copied') : t('copyLink')}
                </Button>
              </li>
            );
          }

          return (
            <li key={target}>
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-control border border-border-strong px-3 text-sm font-medium text-text-default transition-colors duration-150 ease-gentle hover:bg-surface-sunken hover:text-text-strong"
              >
                {t(`targets.${target}`)}
              </a>
            </li>
          );
        })}
      </ul>

      <p className="mt-4 text-xs text-text-muted">{t('privacyNote')}</p>
    </Card>
  );
}
