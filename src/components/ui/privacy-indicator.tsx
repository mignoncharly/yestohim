'use client';

import { useTranslations } from 'next-intl';
import type { VisibilityLevel } from '@/lib/validation/enums';
import { Badge, type BadgeTone } from './badge';
import { CommunityIcon, GlobeIcon, LinkIcon, LockIcon } from './icons';

const VISIBILITY_PRESENTATION: Record<
  VisibilityLevel,
  { icon: React.ReactNode; tone: BadgeTone }
> = {
  public: { icon: <GlobeIcon />, tone: 'neutral' },
  community: { icon: <CommunityIcon />, tone: 'accent' },
  connections: { icon: <LinkIcon />, tone: 'accent' },
  private: { icon: <LockIcon />, tone: 'warning' },
};

/**
 * Always-visible statement of who can see a piece of content.
 *
 * Privacy is a first-class part of the interface here, not a setting buried in
 * a menu: a person sharing a story about someone else's difficult situation
 * must be able to see, at a glance and at every step, how far it travels.
 */
export function PrivacyIndicator({
  visibility,
  className,
}: {
  visibility: VisibilityLevel;
  className?: string;
}) {
  const t = useTranslations('taxonomy.visibility');
  const { icon, tone } = VISIBILITY_PRESENTATION[visibility];

  return (
    <Badge tone={tone} icon={icon} className={className}>
      {t(visibility)}
    </Badge>
  );
}

/**
 * Marks a story whose beneficiary stays unnamed. Shown next to, not instead of,
 * the visibility badge — the two answer different questions.
 */
export function AnonymousBeneficiaryIndicator({ className }: { className?: string }) {
  const t = useTranslations('taxonomy.beneficiaryDisclosure');
  return (
    <Badge tone="neutral" icon={<LockIcon />} className={className}>
      {t('anonymous')}
    </Badge>
  );
}
