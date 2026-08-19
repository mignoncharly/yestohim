import { createNavigation } from 'next-intl/navigation';
import { routing } from './routing';

/**
 * Locale-aware navigation primitives.
 *
 * Always import `Link`, `redirect`, `usePathname` and `useRouter` from here —
 * never from `next/link` or `next/navigation` — so that the active locale is
 * preserved automatically and no route silently drops the language prefix.
 */
export const { Link, redirect, permanentRedirect, usePathname, useRouter, getPathname } =
  createNavigation(routing);
