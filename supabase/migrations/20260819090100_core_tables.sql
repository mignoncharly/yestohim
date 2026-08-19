-- ===========================================================================
-- Core domain tables.
--
-- Conventions (see docs/domain-vocabulary.md):
--   id           uuid primary key
--   created_at   / updated_at  timestamptz, maintained by trigger
--   deleted_at   soft delete for anything a person authored
--   author_id    the person the record is *about* / who wrote it
--   created_by   the actor, used only where that differs from the subject
--   status       enum, never free text
--   visibility   enum, enforced by RLS and not merely by hidden UI
--
-- Defaults are privacy-conservative: authored content starts 'draft' and
-- 'private'. Publishing is always an explicit act.
-- ===========================================================================

-- --------------------------------------------------------------------------
-- profiles
-- --------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  -- The human sentence at the top of a profile ("Helping communities use
  -- technology to make everyday life better"). Never a job title.
  mission text,
  avatar_path text,
  -- Voluntary, coarse location. A street address is never collected.
  city text,
  region text,
  country_code char(2),
  preferred_locale public.app_locale not null default 'de',
  visibility public.visibility_level not null default 'public',
  status public.entity_status not null default 'active',
  -- Lets a person stay reachable to people they already know while staying out
  -- of discovery surfaces.
  is_discoverable boolean not null default true,
  onboarding_completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint profiles_display_name_length
    check (display_name is null or char_length(btrim(display_name)) between 2 and 80),
  constraint profiles_mission_length
    check (mission is null or char_length(mission) <= 280),
  constraint profiles_country_code_format
    check (country_code is null or country_code ~ '^[A-Z]{2}$')
);

comment on table public.profiles is
  'A person. The profile is deliberately not a CV: no job titles, no employer, '
  'no follower count, no ranking columns.';
comment on column public.profiles.mission is
  'Short human sentence. Rendered above everything else on the profile.';

-- --------------------------------------------------------------------------
-- impact_categories
-- --------------------------------------------------------------------------
create table public.impact_categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint impact_categories_slug_format check (slug ~ '^[a-z][a-z0-9_]{1,40}$')
);

comment on table public.impact_categories is
  'Taxonomy of impact areas. Human labels are NEVER stored here — render them '
  'through the translation key taxonomy.impactCategory.<slug> so that no '
  'business vocabulary is hardcoded in one language.';

-- --------------------------------------------------------------------------
-- communities
-- --------------------------------------------------------------------------
create table public.communities (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  description text,
  community_type public.community_type not null default 'local',
  city text,
  region text,
  country_code char(2),
  visibility public.visibility_level not null default 'public',
  join_policy public.community_join_policy not null default 'request',
  created_by uuid references public.profiles (id) on delete set null,
  status public.entity_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint communities_slug_format check (slug ~ '^[a-z0-9][a-z0-9-]{1,60}$'),
  constraint communities_name_length check (char_length(btrim(name)) between 2 and 120),
  constraint communities_description_length
    check (description is null or char_length(description) <= 2000),
  constraint communities_country_code_format
    check (country_code is null or country_code ~ '^[A-Z]{2}$')
);

-- --------------------------------------------------------------------------
-- community_members
-- --------------------------------------------------------------------------
create table public.community_members (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  role public.community_role not null default 'member',
  state public.membership_state not null default 'pending',
  joined_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (community_id, profile_id)
);

-- --------------------------------------------------------------------------
-- impacts  (the Impact Story — the fundamental content object)
-- --------------------------------------------------------------------------
create table public.impacts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  story text not null,
  category_id uuid references public.impact_categories (id) on delete set null,
  secondary_category_id uuid references public.impact_categories (id) on delete set null,
  community_id uuid references public.communities (id) on delete set null,
  happened_on date,
  city text,
  region text,
  country_code char(2),
  visibility public.visibility_level not null default 'private',
  beneficiary_disclosure public.beneficiary_disclosure not null default 'not_applicable',
  trust_state public.impact_trust_state not null default 'self_reported',
  confirmation_requested boolean not null default false,
  status public.content_status not null default 'draft',
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint impacts_title_length check (char_length(btrim(title)) between 3 and 140),
  constraint impacts_story_length check (char_length(btrim(story)) between 10 and 5000),
  constraint impacts_distinct_categories
    check (secondary_category_id is null or secondary_category_id <> category_id),
  constraint impacts_country_code_format
    check (country_code is null or country_code ~ '^[A-Z]{2}$'),
  -- A story restricted to a community must say which one.
  constraint impacts_community_visibility_requires_community
    check (visibility <> 'community' or community_id is not null)
);

comment on table public.impacts is
  'An Impact Story: what positive difference someone made for another person, '
  'a community or a cause. There is no like counter and no score column — '
  'engagement is derived from impact_reactions, never denormalised into rank.';

-- --------------------------------------------------------------------------
-- impact_beneficiaries
-- --------------------------------------------------------------------------
create table public.impact_beneficiaries (
  id uuid primary key default gen_random_uuid(),
  impact_id uuid not null references public.impacts (id) on delete cascade,
  beneficiary_type public.beneficiary_type not null default 'unknown',
  beneficiary_profile_id uuid references public.profiles (id) on delete set null,
  beneficiary_community_id uuid references public.communities (id) on delete set null,
  -- Non-identifying description, e.g. "a newly arrived family". Forbidden when
  -- the beneficiary is anonymous.
  label text,
  people_count integer,
  is_anonymous boolean not null default true,
  consent_state public.consent_state not null default 'not_required',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint impact_beneficiaries_label_length
    check (label is null or char_length(label) <= 140),
  constraint impact_beneficiaries_people_count_range
    check (people_count is null or (people_count >= 0 and people_count <= 100000)),
  -- Structural guarantee: an anonymous beneficiary row cannot carry identity.
  -- This is what makes "anonymous" safe even if a query forgets to filter.
  constraint impact_beneficiaries_anonymous_carries_no_identity
    check (not is_anonymous or (beneficiary_profile_id is null and label is null)),
  -- Naming a real person always requires an explicit consent decision.
  constraint impact_beneficiaries_named_person_requires_consent
    check (
      beneficiary_profile_id is null
      or consent_state in ('pending', 'granted', 'withdrawn')
    )
);

-- --------------------------------------------------------------------------
-- needs  ("I need help" — first-class content, not a lesser object)
-- --------------------------------------------------------------------------
create table public.needs (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  description text not null,
  category_id uuid references public.impact_categories (id) on delete set null,
  community_id uuid references public.communities (id) on delete set null,
  audience public.need_audience not null default 'individual',
  urgency public.need_urgency not null default 'flexible',
  is_remote boolean not null default false,
  city text,
  region text,
  country_code char(2),
  language_codes text[] not null default '{}',
  -- A Need exists in order to be seen; identity protection is handled by
  -- is_anonymous, not by hiding the request itself.
  visibility public.visibility_level not null default 'public',
  is_anonymous boolean not null default false,
  status public.need_status not null default 'open',
  resolved_at timestamptz,
  resolved_impact_id uuid references public.impacts (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint needs_title_length check (char_length(btrim(title)) between 3 and 140),
  constraint needs_description_length check (char_length(btrim(description)) between 10 and 5000),
  constraint needs_language_codes_limit
    check (array_length(language_codes, 1) is null or array_length(language_codes, 1) <= 5),
  constraint needs_country_code_format
    check (country_code is null or country_code ~ '^[A-Z]{2}$'),
  constraint needs_community_visibility_requires_community
    check (visibility <> 'community' or community_id is not null)
);

-- --------------------------------------------------------------------------
-- help_offers  ("I can help")
-- --------------------------------------------------------------------------
create table public.help_offers (
  id uuid primary key default gen_random_uuid(),
  need_id uuid not null references public.needs (id) on delete cascade,
  helper_id uuid not null references public.profiles (id) on delete cascade,
  message text,
  status public.help_offer_status not null default 'offered',
  accepted_at timestamptz,
  completed_at timestamptz,
  resulting_impact_id uuid references public.impacts (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (need_id, helper_id),
  constraint help_offers_message_length
    check (message is null or char_length(message) <= 2000)
);

-- --------------------------------------------------------------------------
-- recognitions  ("someone helped me")
-- --------------------------------------------------------------------------
create table public.recognitions (
  id uuid primary key default gen_random_uuid(),
  -- The person who experienced the help and is writing the recognition.
  author_id uuid not null references public.profiles (id) on delete cascade,
  -- Null while an Invisible Hero nomination waits for the person to join and
  -- consent (Phase 6). Nothing is published in that state.
  recipient_profile_id uuid references public.profiles (id) on delete cascade,
  impact_id uuid references public.impacts (id) on delete set null,
  need_id uuid references public.needs (id) on delete set null,
  message text not null,
  qualities public.recognition_quality[] not null default '{}',
  visibility public.visibility_level not null default 'private',
  consent_state public.consent_state not null default 'pending',
  status public.content_status not null default 'draft',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint recognitions_message_length check (char_length(btrim(message)) between 10 and 2000),
  constraint recognitions_qualities_limit
    check (array_length(qualities, 1) is null or array_length(qualities, 1) <= 6),
  constraint recognitions_no_self_recognition
    check (recipient_profile_id is null or recipient_profile_id <> author_id)
);

comment on table public.recognitions is
  'A recognition written by the person who was helped. There is intentionally '
  'no rating column: reputation is a sentence from a human being, not 4.8/5.';

-- --------------------------------------------------------------------------
-- impact_reactions
-- --------------------------------------------------------------------------
create table public.impact_reactions (
  id uuid primary key default gen_random_uuid(),
  impact_id uuid not null references public.impacts (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  reaction_type public.reaction_type not null,
  created_at timestamptz not null default now(),
  unique (impact_id, profile_id, reaction_type)
);

comment on table public.impact_reactions is
  'Reaction semantics are stored explicitly so that inspiration, willingness to '
  'help and replication stay distinguishable. There is no aggregate counter '
  'column: a cached "likes" number is how a product becomes a popularity contest.';

-- --------------------------------------------------------------------------
-- impact_replications  /  impact_relations   (the Impact Chain)
-- --------------------------------------------------------------------------
create table public.impact_replications (
  id uuid primary key default gen_random_uuid(),
  source_impact_id uuid not null references public.impacts (id) on delete cascade,
  replica_impact_id uuid references public.impacts (id) on delete set null,
  declared_by uuid not null references public.profiles (id) on delete cascade,
  status public.replication_status not null default 'intent',
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source_impact_id, declared_by),
  constraint impact_replications_not_self
    check (replica_impact_id is null or replica_impact_id <> source_impact_id),
  constraint impact_replications_note_length
    check (note is null or char_length(note) <= 2000)
);

create table public.impact_relations (
  id uuid primary key default gen_random_uuid(),
  parent_impact_id uuid not null references public.impacts (id) on delete cascade,
  child_impact_id uuid not null references public.impacts (id) on delete cascade,
  relation_type public.impact_relation_type not null default 'replication',
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (parent_impact_id, child_impact_id, relation_type),
  constraint impact_relations_no_self_reference check (parent_impact_id <> child_impact_id)
);

comment on table public.impact_relations is
  'Lineage between actions: Herzberg -> Hamburg -> Munich. Self-reference is '
  'rejected here; full cycle detection over the transitive closure belongs to '
  'Phase 7, where chains are actually traversed.';

-- --------------------------------------------------------------------------
-- notifications
-- --------------------------------------------------------------------------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  type text not null,
  entity_type public.entity_type,
  entity_id uuid,
  payload jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  constraint notifications_type_length check (char_length(type) between 3 and 64)
);

comment on column public.notifications.payload is
  'Ids and non-sensitive counters only. Never story text, beneficiary identity '
  'or the identity behind an anonymous Need — this payload ends up on lock '
  'screens and in email subjects.';

-- --------------------------------------------------------------------------
-- reports
-- --------------------------------------------------------------------------
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references public.profiles (id) on delete set null,
  entity_type public.entity_type not null,
  entity_id uuid not null,
  reason public.report_reason not null,
  details text,
  status public.report_status not null default 'open',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (reporter_id, entity_type, entity_id),
  constraint reports_details_length check (details is null or char_length(details) <= 2000)
);

-- --------------------------------------------------------------------------
-- audit_logs
-- --------------------------------------------------------------------------
create table public.audit_logs (
  id bigint generated always as identity primary key,
  event_type text not null,
  actor_id uuid references public.profiles (id) on delete set null,
  entity_type text not null,
  entity_id uuid,
  from_state text,
  to_state text,
  context jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now(),
  constraint audit_logs_event_type_length check (char_length(event_type) between 3 and 96)
);

comment on table public.audit_logs is
  'Trust-sensitive state transitions only. This must never become a second copy '
  'of user content: store the event type, the actor, the entity reference, the '
  'transition and the minimum context needed to explain a decision later.';

-- --------------------------------------------------------------------------
-- Indexes for the access paths the product actually uses.
-- --------------------------------------------------------------------------
create index profiles_discovery_idx
  on public.profiles (visibility, status)
  where deleted_at is null and is_discoverable;

create index impacts_author_idx on public.impacts (author_id, created_at desc);
create index impacts_public_feed_idx
  on public.impacts (published_at desc)
  where deleted_at is null and status = 'published' and visibility = 'public';
create index impacts_community_idx on public.impacts (community_id) where community_id is not null;
create index impacts_category_idx on public.impacts (category_id) where category_id is not null;

create index impact_beneficiaries_impact_idx on public.impact_beneficiaries (impact_id);

create index needs_author_idx on public.needs (author_id, created_at desc);
create index needs_open_idx
  on public.needs (status, urgency, created_at desc)
  where deleted_at is null and status = 'open';
create index needs_community_idx on public.needs (community_id) where community_id is not null;

create index help_offers_need_idx on public.help_offers (need_id, status);
create index help_offers_helper_idx on public.help_offers (helper_id, created_at desc);

create index recognitions_recipient_idx on public.recognitions (recipient_profile_id, created_at desc);
create index recognitions_author_idx on public.recognitions (author_id, created_at desc);
create index recognitions_impact_idx on public.recognitions (impact_id) where impact_id is not null;

create index impact_reactions_impact_idx on public.impact_reactions (impact_id, reaction_type);
create index impact_reactions_profile_idx on public.impact_reactions (profile_id);

create index impact_replications_source_idx on public.impact_replications (source_impact_id);
create index impact_replications_declared_by_idx on public.impact_replications (declared_by);

create index impact_relations_parent_idx on public.impact_relations (parent_impact_id);
create index impact_relations_child_idx on public.impact_relations (child_impact_id);

create index community_members_profile_idx on public.community_members (profile_id, state);
create index community_members_community_idx on public.community_members (community_id, state);

create index notifications_recipient_idx
  on public.notifications (recipient_id, created_at desc)
  where read_at is null;

create index reports_status_idx on public.reports (status, created_at desc);

create index audit_logs_entity_idx on public.audit_logs (entity_type, entity_id, occurred_at desc);
create index audit_logs_actor_idx on public.audit_logs (actor_id, occurred_at desc);
