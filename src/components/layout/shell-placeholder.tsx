import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from './page-header';

/**
 * Scaffolding for the Phase 1 shell.
 *
 * Every primary destination exists as a real, navigable, translated route from
 * day one — that is what makes the shell testable — but none of them has data
 * yet. Rather than mocking a feed, each screen says plainly what will live
 * there and why. These pages are replaced one at a time as the phases that own
 * them land; this component disappears with the last of them.
 */
export type ShellPage =
  | 'home'
  | 'discover'
  | 'needs'
  | 'people'
  | 'communities'
  | 'profile';

export function ShellPlaceholder({ page, icon }: { page: ShellPage; icon: ReactNode }) {
  const t = useTranslations(`pages.${page}`);

  return (
    <>
      <PageHeader title={t('title')} description={t('description')} />
      <EmptyState
        layout="page"
        icon={icon}
        title={t('empty.title')}
        description={t('empty.description')}
      />
    </>
  );
}
