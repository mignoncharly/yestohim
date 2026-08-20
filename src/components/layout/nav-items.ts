import type { ReactNode } from 'react';
import {
  CompassIcon,
  HelpingHandIcon,
  HomeIcon,
  InfoIcon,
  UserIcon,
  UsersIcon,
  CommunityIcon,
} from '@/components/ui/icons';

export interface NavItem {
  /** Translation key under the `nav` namespace. */
  key: string;
  href: string;
  Icon: (props: { className?: string }) => ReactNode;
  /** Present in the mobile bottom bar, which holds five slots at most. */
  mobile: boolean;
}

/**
 * Navigation is organised around what people do — find help, offer help, meet
 * the people and communities around them — not around content types. There is
 * deliberately no "notifications" or "activity" destination competing for
 * attention in the primary bar.
 */
export const NAV_ITEMS: readonly NavItem[] = [
  { key: 'home', href: '/', Icon: HomeIcon, mobile: true },
  { key: 'discover', href: '/discover', Icon: CompassIcon, mobile: true },
  { key: 'needs', href: '/needs', Icon: HelpingHandIcon, mobile: true },
  { key: 'people', href: '/people', Icon: UsersIcon, mobile: false },
  { key: 'communities', href: '/communities', Icon: CommunityIcon, mobile: false },
  // Desktop only. A notification bell in a five-slot mobile bar would compete
  // with the three destinations that are the product, which is exactly the
  // attention-seeking shape this navigation was written against.
  { key: 'notifications', href: '/notifications', Icon: InfoIcon, mobile: false },
  { key: 'profile', href: '/profile', Icon: UserIcon, mobile: true },
] as const;

export const MOBILE_NAV_ITEMS = NAV_ITEMS.filter((item) => item.mobile);
