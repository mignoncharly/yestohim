'use client';

import { useTranslations } from 'next-intl';
import type {
  HelpOfferStatus,
  ImpactTrustState,
  NeedStatus,
} from '@/lib/validation/enums';
import { Badge, type BadgeTone } from './badge';
import { CheckIcon, HelpingHandIcon, SeedlingIcon, UsersIcon } from './icons';

/**
 * Workflow state, rendered consistently wherever it appears.
 *
 * Trust states describe an *action*, never a person, and they are not ranked
 * against each other: a self-reported story is a legitimate story. The visual
 * difference is informational, not a medal.
 */
const TRUST_PRESENTATION: Record<ImpactTrustState, { tone: BadgeTone; icon: React.ReactNode }> = {
  self_reported: { tone: 'neutral', icon: <SeedlingIcon /> },
  community_confirmed: { tone: 'accent', icon: <UsersIcon /> },
  beneficiary_confirmed: { tone: 'growth', icon: <CheckIcon /> },
  organization_confirmed: { tone: 'growth', icon: <CheckIcon /> },
};

export function TrustStatePill({ state }: { state: ImpactTrustState }) {
  const t = useTranslations('taxonomy.impactTrustState');
  const { tone, icon } = TRUST_PRESENTATION[state];
  return (
    <Badge tone={tone} icon={icon}>
      {t(state)}
    </Badge>
  );
}

const NEED_PRESENTATION: Record<NeedStatus, BadgeTone> = {
  open: 'accent',
  in_progress: 'warning',
  resolved: 'growth',
  closed: 'neutral',
  withdrawn: 'neutral',
};

export function NeedStatusPill({ status }: { status: NeedStatus }) {
  const t = useTranslations('taxonomy.needStatus');
  return (
    <Badge tone={NEED_PRESENTATION[status]} icon={<HelpingHandIcon />}>
      {t(status)}
    </Badge>
  );
}

const HELP_OFFER_PRESENTATION: Record<HelpOfferStatus, BadgeTone> = {
  offered: 'accent',
  accepted: 'growth',
  declined: 'neutral',
  in_progress: 'warning',
  completed: 'growth',
  withdrawn: 'neutral',
  cancelled: 'neutral',
};

export function HelpOfferStatusPill({ status }: { status: HelpOfferStatus }) {
  const t = useTranslations('taxonomy.helpOfferStatus');
  return <Badge tone={HELP_OFFER_PRESENTATION[status]}>{t(status)}</Badge>;
}
