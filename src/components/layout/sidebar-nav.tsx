'use client';

import { useTranslations } from 'next-intl';
import { Link, usePathname } from '@/lib/i18n/navigation';
import { cn } from '@/lib/utils/cn';
import { NAV_ITEMS } from './nav-items';
import { isActivePath } from './nav-link';
import { CreateButton } from './create-menu';
import { Wordmark } from './wordmark';

/**
 * Tablet and desktop navigation — one component, two intentional shapes:
 *
 *  - md … xl : an icon rail. Tablets have the height for a sidebar but not the
 *              width to give it labels without squeezing the content column.
 *  - xl +    : the full sidebar with labels.
 *
 * This is why the desktop layout is not a stretched phone: the primary
 * navigation genuinely changes form at each size rather than being hidden
 * behind a hamburger.
 */
export function SidebarNav() {
  const t = useTranslations('nav');
  const pathname = usePathname();

  return (
    <nav
      aria-label={t('primaryLabel')}
      className={cn(
        'hidden md:flex md:flex-col md:gap-1',
        'md:w-20 md:items-center xl:w-64 xl:items-stretch',
        'shrink-0 border-r border-border-subtle bg-surface-raised px-3 py-6',
        'sticky top-0 h-dvh overflow-y-auto',
      )}
    >
      <div className="mb-6 flex items-center justify-center xl:justify-start xl:px-2">
        <Wordmark labelClassName="hidden xl:inline" />
      </div>

      <div className="mb-4 flex justify-center xl:justify-stretch">
        <CreateButton expanded />
      </div>

      <ul className="flex flex-col gap-1">
        {NAV_ITEMS.map((item) => {
          const active = isActivePath(pathname, item.href);
          const { Icon } = item;
          return (
            <li key={item.key}>
              <Link
                href={item.href}
                aria-current={active ? 'page' : undefined}
                title={t(item.key)}
                className={cn(
                  'flex min-h-11 items-center gap-3 rounded-control px-3',
                  'text-sm font-medium transition-colors duration-150 ease-gentle',
                  'justify-center xl:justify-start',
                  active
                    ? 'bg-accent-subtle text-accent-text'
                    : 'text-text-muted hover:bg-surface-sunken hover:text-text-strong',
                )}
              >
                <Icon className={cn('size-5 shrink-0', active && 'text-accent')} />
                <span className="hidden xl:inline">{t(item.key)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
