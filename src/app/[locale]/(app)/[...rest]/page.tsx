import { notFound } from 'next/navigation';

/**
 * Catch-all for unmatched paths under a language prefix.
 *
 * Without it, `/de/anything` falls through to Next's own root 404, which sits
 * outside the locale segment and therefore outside i18n — an untranslated
 * page with no navigation. Delegating to `notFound()` here renders
 * `[locale]/not-found.tsx` inside the shell instead.
 */
export default function CatchAllPage() {
  notFound();
}
