'use client';

import { useTranslations } from 'next-intl';
import { Link, usePathname } from '@/lib/i18n/navigation';
import { cn } from '@/lib/utils/cn';
import { MOBILE_NAV_ITEMS } from './nav-items';
import { isActivePath } from './nav-link';
import { CreateButton } from './create-menu';

/**
 * Mobile navigation.
 *
 * Five slots: four destinations and the create action in the middle, where a
 * thumb naturally rests. Labels stay visible — icon-only bars are faster to
 * design and slower to learn.
 */
export function BottomNav() {
  const t = useTranslations('nav');
  const pathname = usePathname();

  const [first, second, ...rest] = MOBILE_NAV_ITEMS;
  const leading = [first, second].filter(Boolean);

  return (
    <nav
      aria-label={t('primaryLabel')}
      className={cn(
        'fixed inset-x-0 bottom-0 z-40 md:hidden',
        'border-t border-border-subtle bg-surface-raised/95 backdrop-blur',
        'pb-[env(safe-area-inset-bottom)]',
      )}
    >
      <ul className="grid grid-cols-5">
        {leading.map((item) =>
          item ? (
            <li key={item.key}>
              <BottomNavLink item={item} active={isActivePath(pathname, item.href)} label={t(item.key)} />
            </li>
          ) : null,
        )}

        <li className="flex items-center justify-center">
          <CreateButton />
        </li>

        {rest.map((item) => (
          <li key={item.key}>
            <BottomNavLink item={item} active={isActivePath(pathname, item.href)} label={t(item.key)} />
          </li>
        ))}
      </ul>
    </nav>
  );
}

function BottomNavLink({
  item,
  active,
  label,
}: {
  item: (typeof MOBILE_NAV_ITEMS)[number];
  active: boolean;
  label: string;
}) {
  const { Icon } = item;
  return (
    <Link
      href={item.href}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'flex min-h-14 flex-col items-center justify-center gap-1 px-1 py-2',
        'text-[0.6875rem] font-medium transition-colors duration-150 ease-gentle',
        active ? 'text-accent-text' : 'text-text-muted hover:text-text-strong',
      )}
    >
      <Icon className={cn('size-6', active && 'text-accent')} />
      <span className="max-w-full truncate">{label}</span>
    </Link>
  );
}
