-- ===========================================================================
-- Product vocabulary as PostgreSQL enums.
--
-- Mirrors src/lib/validation/enums.ts exactly. Adding a value requires a new
-- migration (`alter type ... add value`) AND a translation key in de/fr/en.
-- Workflow state is never an arbitrary string: it is always an enum, so an
-- invalid transition fails at the database boundary rather than in a branch
-- someone forgot to write.
-- ===========================================================================

create type public.app_locale as enum ('de', 'fr', 'en');

-- `connections` is reserved: the connection graph does not exist yet, so the
-- policies below currently treat it as owner-only. It is declared now because
-- retro-fitting an enum value used by RLS is a migration risk.
create type public.visibility_level as enum ('public', 'community', 'connections', 'private');

-- Deliberately orthogonal to visibility: a story can be public while its
-- beneficiary stays anonymous.
create type public.beneficiary_disclosure as enum ('named', 'anonymous', 'not_applicable');

create type public.beneficiary_type as enum (
  'individual', 'family', 'group', 'organization', 'community', 'unknown'
);

-- Evidence about an action, not a score attached to a person.
create type public.impact_trust_state as enum (
  'self_reported', 'community_confirmed', 'beneficiary_confirmed', 'organization_confirmed'
);

create type public.content_status as enum ('draft', 'published', 'archived', 'removed');

create type public.need_status as enum (
  'open', 'in_progress', 'resolved', 'closed', 'withdrawn'
);

create type public.help_offer_status as enum (
  'offered', 'accepted', 'declined', 'in_progress', 'completed', 'withdrawn', 'cancelled'
);

create type public.need_urgency as enum ('flexible', 'soon', 'urgent');

create type public.need_audience as enum ('individual', 'community');

-- Reactions describe a consequence or an intention, never popularity.
create type public.reaction_type as enum (
  'helped_someone', 'inspired_me', 'want_to_help', 'replicated'
);

-- Human qualities. There is no numeric rating anywhere in this schema.
create type public.recognition_quality as enum (
  'helpfulness', 'reliability', 'kindness', 'knowledge', 'mentoring', 'community_spirit'
);

-- Nothing that names a person becomes visible while consent is 'pending'.
create type public.consent_state as enum ('not_required', 'pending', 'granted', 'withdrawn');

create type public.community_type as enum (
  'local', 'association', 'parents', 'cultural', 'faith',
  'civic', 'school', 'university', 'municipality'
);

create type public.community_role as enum ('member', 'moderator', 'admin');

create type public.membership_state as enum ('pending', 'active', 'banned', 'left');

create type public.community_join_policy as enum ('open', 'request', 'invite');

create type public.impact_relation_type as enum ('replication', 'inspiration', 'continuation');

create type public.replication_status as enum ('intent', 'completed', 'abandoned');

create type public.report_reason as enum (
  'spam', 'harassment', 'scam', 'privacy_violation',
  'fake_impact', 'hate_speech', 'child_safety', 'other'
);

create type public.report_status as enum ('open', 'reviewing', 'resolved', 'dismissed');

create type public.entity_status as enum ('active', 'suspended', 'deactivated');

create type public.entity_type as enum (
  'profile', 'impact', 'recognition', 'need', 'help_offer',
  'community', 'community_member', 'comment'
);
