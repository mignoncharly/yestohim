import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { getSessionProfile } from '@/features/auth/session';
import { ProfileView } from '@/features/profiles/components/profile-view';
import { getProfileDetail } from '@/features/profiles/queries';
import { ImpactCard } from '@/features/impact/components/impact-card';
import { RecognitionList } from '@/features/impact/components/recognition-list';
import { listImpactsByAuthor, listRecognitionsFor } from '@/features/impact/queries';
import { Card } from '@/components/ui/card';
import { uuidSchema } from '@/lib/validation/common';

interface PersonPageProps {
  params: Promise<{ locale: string; id: string }>;
}

/**
 * Someone else's profile.
 *
 * Whether this page exists at all is decided by Row Level Security: the query
 * runs as the viewer, and a profile they may not see simply does not come
 * back. A hidden profile and a nonexistent one are therefore indistinguishable
 * from the outside, which is the point — "this account exists but you cannot
 * see it" is itself information about a person who chose not to be seen.
 */
export async function generateMetadata({ params }: PersonPageProps): Promise<Metadata> {
  const { locale, id } = await params;
  const parsed = uuidSchema.safeParse(id);
  if (!parsed.success) return {};

  const profile = await getProfileDetail(parsed.data);
  if (!profile) return {};

  const t = await getTranslations({ locale, namespace: 'profile' });

  return {
    title: profile.displayName ?? t('anonymousName'),
    description: profile.mission ?? undefined,
    // Public profiles are still people, not landing pages. Indexing them is a
    // Phase 8 decision made together with the rest of the public surface.
    robots: { index: false, follow: false },
  };
}

export default async function PersonPage({ params }: PersonPageProps) {
  const { locale, id } = await params;
  setRequestLocale(locale);

  const parsed = uuidSchema.safeParse(id);
  if (!parsed.success) notFound();

  const [profile, viewer, stories, recognitions, t] = await Promise.all([
    getProfileDetail(parsed.data),
    getSessionProfile(),
    listImpactsByAuthor(parsed.data),
    listRecognitionsFor(parsed.data),
    getTranslations({ locale, namespace: 'profile.sections' }),
  ]);

  if (!profile) notFound();

  // Reaching your own profile through /people/<your id> is not an error, but
  // the owner's view is the better one.
  return (
    <ProfileView
      profile={profile}
      isOwner={viewer?.id === profile.id}
      stories={
        stories.length === 0 ? undefined : (
          <Card as="section">
            <h2 className="mb-4 text-base font-semibold">{t('stories')}</h2>
            <ul className="flex flex-col gap-4">
              {stories.map((impact) => (
                <ImpactCard key={impact.id} impact={impact} />
              ))}
            </ul>
          </Card>
        )
      }
      recognitions={
        recognitions.length === 0 ? undefined : <RecognitionList recognitions={recognitions} />
      }
    />
  );
}
