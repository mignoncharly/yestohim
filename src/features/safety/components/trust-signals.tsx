import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';

export interface TrustSignal {
  signal: string;
  evidenceCount: number;
}

/**
 * Evidence-based labels.
 *
 * "Recognized for mentoring — four people said so." The count is part of the
 * label, not a score beside it: a label without its evidence is a badge, and a
 * badge is a thing that can be bought.
 *
 * Deliberately never sorted by count, never summed, and never compared with
 * anybody else's. A person with one label is not behind a person with three;
 * they have done different things.
 */
export function TrustSignals({ signals }: { signals: readonly TrustSignal[] }) {
  const t = useTranslations('safety.trust');

  if (signals.length === 0) return null;

  return (
    <Card as="section">
      <h2 className="text-base font-semibold">{t('title')}</h2>
      <p className="mt-1 text-sm text-text-muted">{t('description')}</p>

      <ul className="mt-4 flex flex-wrap gap-2">
        {signals.map((signal) => (
          <li key={signal.signal}>
            <Badge tone="growth">
              {t(`signals.${signal.signal}`, { count: signal.evidenceCount })}
            </Badge>
          </li>
        ))}
      </ul>
    </Card>
  );
}
