import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { PageHeader } from '@/components/layout/page-header';
import { EmptyState } from '@/components/ui/empty-state';
import { CompassIcon } from '@/components/ui/icons';
import { ImpactCard } from '@/features/impact/components/impact-card';
import { listPublicImpactsInCity } from '@/features/sharing/queries';
import { absoluteUrl } from '@/lib/env';
import { routing } from '@/lib/i18n/routing';

interface CityPageProps {
  params: Promise<{ locale: string; city: string }>;
}

/**
 * Public impact in one place.
 *
 * One of the four surfaces the roadmap marks indexable, and the only one that
 * is derived rather than stored: a city page exists because public stories
 * mention that city, so it cannot name a place that appears only in something
 * private.
 *
 * Everything here comes from a query restricted to published, public stories.
 * There is no session-dependent content on the page at all, which is what
 * makes it safe to hand to a crawler.
 */
export async function generateMetadata({ params }: CityPageProps): Promise<Metadata> {
  const { locale, city } = await params;
  const name = decodeURIComponent(city);
  const t = await getTranslations({ locale, namespace: 'cities' });

  const stories = await listPublicImpactsInCity(name);
  if (stories.length === 0) return { robots: { index: false, follow: false } };

  const path = `/cities/${encodeURIComponent(name.toLowerCase())}`;

  return {
    title: t('title', { city: titleCase(name) }),
    description: t('description', { city: titleCase(name) }),
    alternates: {
      canonical: `/${locale}${path}`,
      languages: {
        ...Object.fromEntries(routing.locales.map((value) => [value, `/${value}${path}`])),
        'x-default': `/${routing.defaultLocale}${path}`,
      },
    },
    openGraph: {
      type: 'website',
      title: t('title', { city: titleCase(name) }),
      description: t('description', { city: titleCase(name) }),
      url: absoluteUrl(`/${locale}${path}`),
    },
  };
}

export default async function CityPage({ params }: CityPageProps) {
  const { locale, city } = await params;
  setRequestLocale(locale);

  const name = decodeURIComponent(city);
  if (!name || name.length > 80) notFound();

  const [stories, t] = await Promise.all([
    listPublicImpactsInCity(name),
    getTranslations({ locale, namespace: 'cities' }),
  ]);

  return (
    <>
      <PageHeader
        title={t('title', { city: titleCase(name) })}
        description={t('description', { city: titleCase(name) })}
      />

      {/*
        Schema.org, only on a page that is entirely public. Structured data is
        a machine-readable copy of what is on screen, so it must never describe
        anything the page itself would not show a stranger.
      */}
      {stories.length > 0 ? (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              '@context': 'https://schema.org',
              '@type': 'ItemList',
              name: t('title', { city: titleCase(name) }),
              numberOfItems: stories.length,
              itemListElement: stories.slice(0, 20).map((story, index) => ({
                '@type': 'ListItem',
                position: index + 1,
                url: absoluteUrl(`/${locale}/impact/${story.id}`),
                name: story.title,
              })),
            }),
          }}
        />
      ) : null}

      {stories.length === 0 ? (
        <EmptyState
          layout="page"
          icon={<CompassIcon />}
          title={t('empty.title', { city: titleCase(name) })}
          description={t('empty.description')}
        />
      ) : (
        <ul className="flex flex-col gap-4">
          {stories.map((story) => (
            <ImpactCard key={story.id} impact={story} />
          ))}
        </ul>
      )}
    </>
  );
}

/** "mainz" → "Mainz". The URL is lowercased; the heading should not be. */
function titleCase(value: string): string {
  return value
    .split(/(\s|-)/)
    .map((part) => (part.length > 1 ? part[0]!.toUpperCase() + part.slice(1) : part))
    .join('');
}
