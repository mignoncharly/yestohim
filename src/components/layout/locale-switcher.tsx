'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useTransition } from 'react';
import { usePathname, useRouter } from '@/lib/i18n/navigation';
import { LOCALES, type Locale } from '@/lib/validation/enums';
import { Select } from '@/components/ui/input';
import { GlobeIcon } from '@/components/ui/icons';

/**
 * Language switcher.
 *
 * Switching replaces the locale segment of the current URL rather than sending
 * the person home, so they keep their place. Language names are written in
 * their own language ("Deutsch", not "German"), which is the only version a
 * reader who needs the switch can be expected to recognise.
 */
export function LocaleSwitcher() {
  const t = useTranslations('locale');
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const [isPending, startTransition] = useTransition();

  return (
    <label className="relative inline-flex items-center">
      <span className="sr-only">{t('label')}</span>
      <GlobeIcon className="pointer-events-none absolute left-2.5 size-4 text-text-muted" />
      <Select
        value={locale}
        disabled={isPending}
        onChange={(event) => {
          const next = event.target.value as Locale;
          startTransition(() => {
            // `usePathname` from `@/lib/i18n/navigation` returns the current
            // path with its dynamic segments already resolved and the locale
            // prefix stripped, so re-issuing it under another locale opens the
            // equivalent page rather than sending the person home.
            router.replace(pathname, { locale: next });
          });
        }}
        className="min-h-9 w-auto py-1.5 pl-8 pr-8 text-sm"
      >
        {LOCALES.map((value) => (
          <option key={value} value={value}>
            {t(`names.${value}`)}
          </option>
        ))}
      </Select>
    </label>
  );
}
