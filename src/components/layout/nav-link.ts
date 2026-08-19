/**
 * Active-state matching for navigation.
 *
 * `/` is only active on an exact match; every other destination is active for
 * its whole subtree so that `/needs/123` still highlights "Needs".
 *
 * The pathname passed in comes from next-intl's `usePathname`, which is already
 * stripped of the locale prefix.
 */
export function isActivePath(pathname: string, href: string): boolean {
  if (href === '/') return pathname === '/';
  return pathname === href || pathname.startsWith(`${href}/`);
}
