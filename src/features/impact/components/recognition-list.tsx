import { useTranslations } from 'next-intl';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Link } from '@/lib/i18n/navigation';
import { getPublicAvatarUrl } from '@/features/profiles/avatar';
import type { RecognitionView } from '../queries';

/**
 * Recognitions attached to a story or a person.
 *
 * Every entry is a sentence somebody chose to write, shown in full. There is
 * no average, no total and no "most recognised" ordering — the qualities are
 * labels pointing at what happened, not scores being summed. The list is
 * chronological because that is the only ordering that is not an opinion.
 *
 * Only consented recognitions reach here: the read policy requires `granted`,
 * so a withdrawn one disappears rather than being filtered out below.
 */
export function RecognitionList({
  recognitions,
  emptyHint,
}: {
  recognitions: readonly RecognitionView[];
  emptyHint?: string;
}) {
  const t = useTranslations('recognition');
  const qualityLabels = useTranslations('taxonomy.recognitionQuality');

  if (recognitions.length === 0) {
    return emptyHint ? (
      <Card as="section">
        <h2 className="text-base font-semibold">{t('listTitle')}</h2>
        <p className="mt-1 text-sm text-text-muted">{emptyHint}</p>
      </Card>
    ) : null;
  }

  return (
    <Card as="section">
      <h2 className="mb-4 text-base font-semibold">{t('listTitle')}</h2>

      <ul className="flex flex-col gap-5">
        {recognitions.map((recognition) => (
          <li key={recognition.id} className="flex gap-3">
            <Avatar
              src={getPublicAvatarUrl(recognition.authorAvatarPath)}
              name={recognition.authorName}
              fallbackLabel={t('someone')}
              size="md"
            />

            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-text-strong">
                <Link href={`/people/${recognition.authorId}`} className="hover:underline">
                  {recognition.authorName ?? t('someone')}
                </Link>
              </p>

              <p className="mt-1 text-pretty text-sm text-text-default">{recognition.message}</p>

              {recognition.qualities.length > 0 ? (
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {recognition.qualities.map((quality) => (
                    <li key={quality}>
                      <Badge tone="growth">{qualityLabels(quality)}</Badge>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}
