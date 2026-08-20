import { getTranslations } from 'next-intl/server';
import { PanelSkeleton } from '@/components/layout/list-skeleton';

/**
 * Shown while the page's queries run.
 *
 * Next renders this immediately and swaps in the real page when the server
 * component resolves, so the reader gets the frame — navigation, header, the
 * shape of what is coming — instead of a blank tab.
 *
 * No props: a `loading.tsx` is rendered outside the route's params, so the
 * locale comes from the request rather than from the segment. Getting that
 * wrong is silent in development and a 500 on every navigation in production,
 * which is how this was found.
 */
export default async function Loading() {
  const t = await getTranslations('common');
  return <PanelSkeleton panels={3} label={t('loading')} />;
}
