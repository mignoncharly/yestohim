-- ===========================================================================
-- Phase 2 — identity taxonomies.
--
-- Onboarding asks three questions, and the answers to all three are queried
-- and matched later (finding people who can help with what you need, and
-- needs you could help with). They are therefore relations, never
-- comma-separated strings in a column.
--
-- The important product decision is expressed in the schema itself:
-- `profile_interests` and `profile_help_interests` are two tables over the
-- *same* taxonomy. A person declares what they care about and what they could
-- use help with using the identical vocabulary, because there is no helper
-- caste and no beneficiary caste — only people, on both sides at different
-- times.
-- ===========================================================================

-- --------------------------------------------------------------------------
-- contribution_mode
--
-- Mirrors CONTRIBUTION_MODES in src/lib/validation/enums.ts. Adding a value
-- requires changing both, and tests/unit/enums.test.ts guards the mirror.
-- --------------------------------------------------------------------------
create type public.contribution_mode as enum (
  'give_time',
  'share_knowledge',
  'mentor',
  'donate_things',
  'organize',
  'volunteer',
  'support_locally'
);

-- --------------------------------------------------------------------------
-- can_read_profile
--
-- The single definition of "may this caller see this person". The profiles
-- SELECT policy below is rewritten to call it so that the profile row and
-- everything hanging off it can never drift apart — a taxonomy row leaking
-- while the profile it belongs to stays hidden would be a privacy bug that no
-- amount of careful querying in the application could fix.
--
-- SECURITY DEFINER so that calling it from a policy on another table does not
-- recurse into the profiles policy. It reveals only a boolean.
-- --------------------------------------------------------------------------
create or replace function public.can_read_profile(p_profile_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = p_profile_id
      and p.deleted_at is null
      and (
        p.id = (select auth.uid())
        or (
          p.status = 'active'
          and (
            p.visibility = 'public'
            -- 'connections' stays owner-only until the connection graph exists.
            or (p.visibility = 'community' and public.shares_community_with(p.id))
          )
        )
      )
  );
$$;

comment on function public.can_read_profile(uuid) is
  'Authoritative read predicate for a profile and everything attached to it. '
  'Mirrored (not replaced) by canViewProfile() in src/lib/permissions.';

drop policy if exists "profiles: read public, shared-community or own" on public.profiles;

create policy "profiles: read public, shared-community or own"
  on public.profiles for select
  to anon, authenticated
  using (public.can_read_profile(id));

-- --------------------------------------------------------------------------
-- profile_interests — "What matters to you?" (onboarding step 1)
-- --------------------------------------------------------------------------
create table public.profile_interests (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  category_id uuid not null references public.impact_categories (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (profile_id, category_id)
);

comment on table public.profile_interests is
  'Impact areas a person cares about. Labels are never stored — render through '
  'taxonomy.impactCategory.<slug>.';

-- --------------------------------------------------------------------------
-- profile_help_interests — "What kind of help could you use?" (step 3)
--
-- Deliberately the same taxonomy as profile_interests. Asking for help is a
-- normal part of onboarding, not a stigmatised secondary role, so it is not
-- modelled as a lesser or optional variant of anything.
-- --------------------------------------------------------------------------
create table public.profile_help_interests (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  category_id uuid not null references public.impact_categories (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (profile_id, category_id)
);

-- --------------------------------------------------------------------------
-- profile_contribution_modes — "How would you like to contribute?" (step 2)
-- --------------------------------------------------------------------------
create table public.profile_contribution_modes (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  mode public.contribution_mode not null,
  created_at timestamptz not null default now(),
  primary key (profile_id, mode)
);

-- --------------------------------------------------------------------------
-- profile_languages
--
-- The languages a person can actually help in — ISO 639-1, not the three
-- interface locales. Someone helping a newly arrived family may share Arabic,
-- Ukrainian or Turkish with them while the interface stays in German, and
-- collapsing this into app_locale would make exactly the integration use case
-- unrepresentable.
-- --------------------------------------------------------------------------
create table public.profile_languages (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  language_code char(2) not null,
  created_at timestamptz not null default now(),
  primary key (profile_id, language_code),
  constraint profile_languages_code_format check (language_code ~ '^[a-z]{2}$')
);

-- --------------------------------------------------------------------------
-- Reverse-lookup indexes.
--
-- The primary keys already index profile_id (leading column). These cover the
-- other direction — "who cares about education", "who can give time" — which
-- is how matching in Phase 5 will read these tables.
-- --------------------------------------------------------------------------
create index profile_interests_category_idx
  on public.profile_interests (category_id);
create index profile_help_interests_category_idx
  on public.profile_help_interests (category_id);
create index profile_contribution_modes_mode_idx
  on public.profile_contribution_modes (mode);
create index profile_languages_code_idx
  on public.profile_languages (language_code);

-- ===========================================================================
-- Row Level Security
--
-- Read: whatever the profile itself allows. Write: the owner, and only for
-- their own rows. There is no update policy because these rows have nothing to
-- update — changing a selection is a delete plus an insert, which is also what
-- makes "replace my whole selection" a safe, idempotent operation.
-- ===========================================================================
alter table public.profile_interests           enable row level security;
alter table public.profile_help_interests      enable row level security;
alter table public.profile_contribution_modes  enable row level security;
alter table public.profile_languages           enable row level security;

create policy "profile_interests: read with profile"
  on public.profile_interests for select
  to anon, authenticated
  using (public.can_read_profile(profile_id));

create policy "profile_interests: write own"
  on public.profile_interests for insert
  to authenticated
  with check (profile_id = (select auth.uid()));

create policy "profile_interests: delete own"
  on public.profile_interests for delete
  to authenticated
  using (profile_id = (select auth.uid()));

create policy "profile_help_interests: read with profile"
  on public.profile_help_interests for select
  to anon, authenticated
  using (public.can_read_profile(profile_id));

create policy "profile_help_interests: write own"
  on public.profile_help_interests for insert
  to authenticated
  with check (profile_id = (select auth.uid()));

create policy "profile_help_interests: delete own"
  on public.profile_help_interests for delete
  to authenticated
  using (profile_id = (select auth.uid()));

create policy "profile_contribution_modes: read with profile"
  on public.profile_contribution_modes for select
  to anon, authenticated
  using (public.can_read_profile(profile_id));

create policy "profile_contribution_modes: write own"
  on public.profile_contribution_modes for insert
  to authenticated
  with check (profile_id = (select auth.uid()));

create policy "profile_contribution_modes: delete own"
  on public.profile_contribution_modes for delete
  to authenticated
  using (profile_id = (select auth.uid()));

create policy "profile_languages: read with profile"
  on public.profile_languages for select
  to anon, authenticated
  using (public.can_read_profile(profile_id));

create policy "profile_languages: write own"
  on public.profile_languages for insert
  to authenticated
  with check (profile_id = (select auth.uid()));

create policy "profile_languages: delete own"
  on public.profile_languages for delete
  to authenticated
  using (profile_id = (select auth.uid()));

-- ===========================================================================
-- Onboarding completion
--
-- Recorded on the profile rather than inferred from "has at least one
-- interest", because finishing onboarding and having selections are different
-- facts: a person is allowed to skip every optional question and still be
-- done. Only the owner can set it, which the profiles UPDATE policy already
-- guarantees.
-- ===========================================================================
comment on column public.profiles.onboarding_completed_at is
  'Set once the person finishes onboarding. Null means the onboarding flow '
  'still owns their next navigation; it is never inferred from selections.';

-- ===========================================================================
-- Selection setters.
--
-- Every one of these questions is answered as a whole: "these are my
-- interests", not "add this one". Doing that from the client would be a DELETE
-- followed by an INSERT with a window in between where the person has no
-- selections at all — and if the second call fails, that window never closes.
--
-- SECURITY INVOKER, deliberately: these run as the caller, so the RLS policies
-- above still apply and the function cannot be turned into a way to write
-- someone else's rows. The `auth.uid()` guard is belt and braces.
--
-- Taking slugs rather than ids also means the browser never handles a primary
-- key it has no business knowing, and an unknown or retired slug is silently
-- dropped by the join instead of raising a foreign-key error at someone who
-- just ticked a box.
-- ===========================================================================

create or replace function public.set_profile_interests(p_slugs text[])
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_profile uuid := (select auth.uid());
begin
  if v_profile is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  delete from public.profile_interests where profile_id = v_profile;

  insert into public.profile_interests (profile_id, category_id)
  select v_profile, c.id
  from public.impact_categories c
  where c.slug = any(p_slugs) and c.is_active;
end;
$$;

create or replace function public.set_profile_help_interests(p_slugs text[])
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_profile uuid := (select auth.uid());
begin
  if v_profile is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  delete from public.profile_help_interests where profile_id = v_profile;

  insert into public.profile_help_interests (profile_id, category_id)
  select v_profile, c.id
  from public.impact_categories c
  where c.slug = any(p_slugs) and c.is_active;
end;
$$;

create or replace function public.set_profile_contribution_modes(
  p_modes public.contribution_mode[]
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_profile uuid := (select auth.uid());
begin
  if v_profile is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  delete from public.profile_contribution_modes where profile_id = v_profile;

  insert into public.profile_contribution_modes (profile_id, mode)
  select v_profile, m
  from unnest(p_modes) as m
  on conflict do nothing;
end;
$$;

create or replace function public.set_profile_languages(p_codes text[])
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_profile uuid := (select auth.uid());
begin
  if v_profile is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  delete from public.profile_languages where profile_id = v_profile;

  insert into public.profile_languages (profile_id, language_code)
  select v_profile, lower(code)
  from unnest(p_codes) as code
  where lower(code) ~ '^[a-z]{2}$'
  on conflict do nothing;
end;
$$;
