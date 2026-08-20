import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { PageHeader } from '@/components/layout/page-header';
import { buttonClassName } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { HelpingHandIcon } from '@/components/ui/icons';
import { getSessionProfile } from '@/features/auth/session';
import { MatchList } from '@/features/matching/components/match-list';
import { listMatches } from '@/features/matching/queries';
import { NeedCard } from '@/features/needs/components/need-card';
import { listNeedsByAuthor, listOpenNeeds } from '@/features/needs/queries';
import { Link } from '@/lib/i18n/navigation';
import { pageMetadata, type LocaleRouteProps } from '@/lib/i18n/metadata';
import { Card } from '@/components/ui/card';

export async function generateMetadata({ params }: LocaleRouteProps): Promise<Metadata> {
  const { locale } = await params;
  return pageMetadata(locale, 'needs', { pathname: '/needs' });
}

/**
 * Open requests for help.
 *
 * Every Need here is read through `needs_public`, so an anonymous request
 * arrives with no author id at all — there is nothing for this page to
 * remember to hide.
 */
export default async function NeedsPage({ params }: LocaleRouteProps) {
  const { locale } = await params;
  setRequestLocale(locale);

  const session = await getSessionProfile();
  const [needs, mine, matches, t] = await Promise.all([
    listOpenNeeds(),
    session ? listNeedsByAuthor(session.id) : Promise.resolve([]),
    // Signed out there is nobody to match, and nothing to ask the database.
    session ? listMatches() : Promise.resolve([]),
    getTranslations({ locale, namespace: 'pages.needs' }),
  ]);

  const others = needs.filter((need) => !session || need.authorId !== session.id);

  return (
    <>
      <PageHeader
        title={t('title')}
        description={t('description')}
        action={
          <Link href="/needs/new" className={buttonClassName({ variant: 'primary' })}>
            {t('ask')}
          </Link>
        }
      />

      <div className="flex flex-col gap-6">
        {/*
          Above the full list, below your own requests. Matching reorders what
          is already on this page; putting it at the top would make it look
          like a separate, better feed.
        */}
        <MatchList locale={locale} matches={matches} />

        {mine.length > 0 ? (
          <Card as="section">
            <h2 className="mb-4 text-base font-semibold">{t('yours')}</h2>
            <ul className="flex flex-col gap-4">
              {mine.map((need) => (
                <NeedCard key={need.id} need={need} showStatus />
              ))}
            </ul>
          </Card>
        ) : null}

        {others.length === 0 ? (
          <EmptyState
            layout="page"
            icon={<HelpingHandIcon />}
            title={t('empty.title')}
            description={t('empty.description')}
            action={
              <Link href="/needs/new" className={buttonClassName({ variant: 'primary' })}>
                {t('ask')}
              </Link>
            }
          />
        ) : (
          <section>
            <h2 className="mb-4 text-base font-semibold">{t('open')}</h2>
            <ul className="flex flex-col gap-4">
              {others.map((need) => (
                <NeedCard key={need.id} need={need} />
              ))}
            </ul>
          </section>
        )}
      </div>
    </>
  );
}
