import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { PageHeader } from '@/components/layout/page-header';
import { Badge } from '@/components/ui/badge';
import { buttonClassName } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { CommunityIcon } from '@/components/ui/icons';
import { PrivacyIndicator } from '@/components/ui/privacy-indicator';
import { listCommunities } from '@/features/communities/queries';
import { Link } from '@/lib/i18n/navigation';
import { pageMetadata, type LocaleRouteProps } from '@/lib/i18n/metadata';

export async function generateMetadata({ params }: LocaleRouteProps): Promise<Metadata> {
  const { locale } = await params;
  return pageMetadata(locale, 'communities', { pathname: '/communities' });
}

/**
 * Communities the viewer can see.
 *
 * Listed alphabetically. Not by size, not by activity, not by anything that
 * would let a reader rank one against another — a group that helps four people
 * well is not behind one that helps forty badly.
 */
export default async function CommunitiesPage({ params }: LocaleRouteProps) {
  const { locale } = await params;
  setRequestLocale(locale);

  const [communities, t, typeLabels] = await Promise.all([
    listCommunities(),
    getTranslations({ locale, namespace: 'pages.communities' }),
    getTranslations({ locale, namespace: 'taxonomy.communityType' }),
  ]);

  return (
    <>
      <PageHeader
        title={t('title')}
        description={t('description')}
        action={
          <Link href="/communities/new" className={buttonClassName({ variant: 'primary' })}>
            {t('create')}
          </Link>
        }
      />

      {communities.length === 0 ? (
        <EmptyState
          layout="page"
          icon={<CommunityIcon />}
          title={t('empty.title')}
          description={t('empty.description')}
          action={
            <Link href="/communities/new" className={buttonClassName({ variant: 'primary' })}>
              {t('create')}
            </Link>
          }
        />
      ) : (
        <ul className="flex flex-col gap-4">
          {communities.map((community) => (
            <Card as="li" key={community.id} className="transition-colors hover:border-border-strong">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="accent">{typeLabels(community.communityType)}</Badge>
                {community.city ? <Badge tone="neutral">{community.city}</Badge> : null}
                {community.visibility !== 'public' ? (
                  <PrivacyIndicator visibility={community.visibility} />
                ) : null}
              </div>

              <h2 className="mt-3 text-lg font-semibold">
                <Link href={`/communities/${community.slug}`} className="hover:underline">
                  {community.name}
                </Link>
              </h2>

              {community.description ? (
                <p className="mt-2 text-pretty text-sm text-text-muted">
                  {community.description.length > 200
                    ? `${community.description.slice(0, 200).trimEnd()}…`
                    : community.description}
                </p>
              ) : null}
            </Card>
          ))}
        </ul>
      )}
    </>
  );
}
