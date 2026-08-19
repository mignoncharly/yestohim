'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button, buttonClassName } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Link } from '@/lib/i18n/navigation';
import { Dialog } from '@/components/ui/dialog';
import {
  HeartIcon,
  HelpingHandIcon,
  PlusIcon,
  SparkIcon,
} from '@/components/ui/icons';
import { cn } from '@/lib/utils/cn';

/**
 * The create action.
 *
 * The order of the three intents is a product statement: "I need help" comes
 * first. Asking for help must never read as the lesser option next to
 * announcing what you have already done.
 *
 * All three intents are live. `href` is what distinguishes an intent that
 * works from one still being explained, so a future addition can appear here
 * with a null href and describe itself without pretending to be ready.
 */
const INTENTS = [
  { key: 'need', Icon: HelpingHandIcon, href: '/needs/new' },
  { key: 'impact', Icon: SparkIcon, href: '/impact/new' },
  { key: 'recognition', Icon: HeartIcon, href: '/heroes' },
] as const;

export function CreateButton({ expanded = false }: { expanded?: boolean }) {
  const t = useTranslations('create');
  const [open, setOpen] = useState(false);

  return (
    <>
      {expanded ? (
        <Button
          variant="primary"
          size="md"
          onClick={() => setOpen(true)}
          iconLeading={<PlusIcon className="size-5" />}
          className="w-11 justify-center px-0 xl:w-full xl:justify-start xl:px-4"
        >
          <span className="hidden xl:inline">{t('trigger')}</span>
        </Button>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={t('trigger')}
          className={cn(
            'flex size-12 items-center justify-center rounded-full',
            'bg-accent text-on-accent shadow-card',
            'transition-transform duration-150 ease-gentle active:scale-95',
          )}
        >
          <PlusIcon className="size-6" />
        </button>
      )}

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={t('title')}
        description={t('description')}
        closeLabel={t('close')}
      >
        <ul className="flex flex-col gap-3">
          {INTENTS.map(({ key, Icon, href }) => (
            <li key={key}>
              <Card padded={false} className="p-4">
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-accent-subtle text-accent-text">
                    <Icon className="size-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-text-strong">
                      {t(`intents.${key}.title`)}
                    </p>
                    <p className="mt-1 text-sm text-text-muted">
                      {t(`intents.${key}.description`)}
                    </p>
                    {href ? (
                      <Link
                        href={href}
                        onClick={() => setOpen(false)}
                        className={buttonClassName({
                          variant: 'secondary',
                          size: 'sm',
                          className: 'mt-3',
                        })}
                      >
                        {t('start')}
                      </Link>
                    ) : (
                      <p className="mt-2 text-xs font-medium text-text-muted">
                        {t('comingSoon')}
                      </p>
                    )}
                  </div>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      </Dialog>
    </>
  );
}
