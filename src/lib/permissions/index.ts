/**
 * Permission predicates.
 *
 * These mirror the Row Level Security policies in
 * `supabase/migrations/20260819090300_rls_policies.sql`. They exist so the UI
 * can hide an action a person cannot perform, and so the rules are unit
 * testable without a database.
 *
 * They are NOT the security boundary. RLS is. If these two ever disagree, the
 * database wins and this file is the bug.
 */

import type {
  CommunityRole,
  ContentStatus,
  MembershipState,
  VisibilityLevel,
} from '@/lib/validation/enums';

/** Who is asking. `null` means an anonymous visitor. */
export type Viewer = {
  profileId: string;
  /** Communities the viewer is an active member of. */
  communityIds: readonly string[];
  /** Communities the viewer moderates. */
  moderatedCommunityIds: readonly string[];
} | null;

export const ANONYMOUS_VIEWER: Viewer = null;

export interface VisibleRecord {
  authorId: string;
  visibility: VisibilityLevel;
  status: ContentStatus;
  communityId?: string | null;
  deletedAt?: string | null;
}

function isMemberOf(viewer: Viewer, communityId: string | null | undefined): boolean {
  if (!viewer || !communityId) return false;
  return viewer.communityIds.includes(communityId);
}

export function isAuthor(viewer: Viewer, authorId: string): boolean {
  return viewer?.profileId === authorId;
}

/**
 * Read access to authored content (Impact Stories, Recognitions, Needs).
 *
 * `connections` deliberately resolves to author-only: the connection graph does
 * not exist yet, and defaulting an unimplemented privacy level to "visible"
 * would be exactly the kind of silent leak the product cannot afford.
 */
export function canViewRecord(viewer: Viewer, record: VisibleRecord): boolean {
  if (record.deletedAt) return false;
  if (isAuthor(viewer, record.authorId)) return true;
  if (record.status !== 'published') return false;

  switch (record.visibility) {
    case 'public':
      return true;
    case 'community':
      return isMemberOf(viewer, record.communityId);
    case 'connections':
    case 'private':
      return false;
    default: {
      // Exhaustiveness guard: a new visibility level must be handled here
      // before it can be used, and defaults to "not visible" if it is not.
      const _never: never = record.visibility;
      void _never;
      return false;
    }
  }
}

export function canEditRecord(viewer: Viewer, record: Pick<VisibleRecord, 'authorId'>): boolean {
  return isAuthor(viewer, record.authorId);
}

export interface ProfileVisibility {
  profileId: string;
  visibility: VisibilityLevel;
  isActive: boolean;
  deletedAt?: string | null;
  /** Communities the profile owner is an active member of. */
  communityIds?: readonly string[];
}

export function canViewProfile(viewer: Viewer, profile: ProfileVisibility): boolean {
  if (profile.deletedAt) return false;
  if (viewer?.profileId === profile.profileId) return true;
  if (!profile.isActive) return false;

  switch (profile.visibility) {
    case 'public':
      return true;
    case 'community':
      return Boolean(
        viewer && profile.communityIds?.some((id) => viewer.communityIds.includes(id)),
      );
    case 'connections':
    case 'private':
      return false;
    default: {
      const _never: never = profile.visibility;
      void _never;
      return false;
    }
  }
}

export interface Membership {
  communityId: string;
  role: CommunityRole;
  state: MembershipState;
}

export function canModerateCommunity(viewer: Viewer, communityId: string): boolean {
  return Boolean(viewer?.moderatedCommunityIds.includes(communityId));
}

/**
 * A recognition names a person. It becomes visible to anyone other than the two
 * people involved only after that person has actively consented — and stops
 * being visible the moment they withdraw.
 */
export function canViewRecognition(
  viewer: Viewer,
  recognition: {
    authorId: string;
    recipientProfileId: string | null;
    visibility: VisibilityLevel;
    status: ContentStatus;
    consentState: 'not_required' | 'pending' | 'granted' | 'withdrawn';
    deletedAt?: string | null;
  },
): boolean {
  if (recognition.deletedAt) return false;
  if (isAuthor(viewer, recognition.authorId)) return true;
  if (viewer && recognition.recipientProfileId === viewer.profileId) return true;

  return (
    recognition.status === 'published' &&
    recognition.consentState === 'granted' &&
    recognition.visibility === 'public'
  );
}

/**
 * Media inherits the visibility of the story it belongs to — it can never be
 * more public than the story, which is what makes signed URLs safe to hand out.
 */
export function canViewImpactMedia(viewer: Viewer, story: VisibleRecord): boolean {
  return canViewRecord(viewer, story);
}

/** Builds a Viewer from the shapes the data layer returns. */
export function toViewer(
  profileId: string | null | undefined,
  memberships: readonly Membership[] = [],
): Viewer {
  if (!profileId) return null;
  const active = memberships.filter((m) => m.state === 'active');
  return {
    profileId,
    communityIds: active.map((m) => m.communityId),
    moderatedCommunityIds: active
      .filter((m) => m.role === 'moderator' || m.role === 'admin')
      .map((m) => m.communityId),
  };
}
