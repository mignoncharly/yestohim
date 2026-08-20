-- ===========================================================================
-- PHASE 10 — hardening for a closed beta.
--
-- Three things stand between the software working and thirty real people
-- using it:
--
--   1. Somebody has to be able to act on a report. Phase 9 could open a
--      moderation case and could not dispose of one, because there was no
--      such thing as a moderator. There is now — and deliberately not a
--      superuser: a moderator can see the one thing they are reviewing, for
--      as long as they are reviewing it, and the looking is itself logged.
--
--   2. A closed beta has to be closed. Not by refusing signup — Supabase Auth
--      owns that, and gating it there means the door is invisible — but by
--      admitting invited people to the product and telling everyone else,
--      honestly, that they are on a list.
--
--   3. It has to be possible to answer "is the behaviour actually happening"
--      without building surveillance to do it. Everything the roadmap wants
--      measured has already happened in a table. Counting rows we already
--      hold collects nothing new, and there is nothing to leak, opt out of,
--      or subpoena that did not already exist.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- 1. Staff
-- ---------------------------------------------------------------------------

create type public.staff_role as enum ('moderator', 'admin');

create table public.platform_staff (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  role public.staff_role not null default 'moderator',
  /**
   * Who granted it. Null only for the first administrator, who is necessarily
   * appointed out of band with the service role.
   */
  granted_by uuid references public.profiles (id) on delete set null,
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  note text,
  constraint platform_staff_note_length check (note is null or char_length(note) <= 500)
);

comment on table public.platform_staff is
  'Who may review moderation cases. Membership is granted out of band, never '
  'by self-service, and revocation is recorded rather than deleted so that a '
  'past decision can still be attributed to the role its author held.';

alter table public.platform_staff enable row level security;

-- No client-facing policy at all: staff membership is administered with the
-- service role. A table that grants power should not be writable by the people
-- it grants power to.
create policy "platform_staff: read your own row"
  on public.platform_staff for select
  to authenticated
  using (profile_id = (select auth.uid()));

create or replace function public.is_platform_staff(p_role public.staff_role default null)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.platform_staff s
    where s.profile_id = (select auth.uid())
      and s.revoked_at is null
      and (p_role is null or s.role = p_role or s.role = 'admin')
  );
$$;

revoke execute on function public.is_platform_staff(public.staff_role) from public;
grant execute on function public.is_platform_staff(public.staff_role) to authenticated;

comment on function public.is_platform_staff is
  'True when the caller currently holds the given staff role. An admin '
  'satisfies any role; a revoked grant satisfies none.';

-- ---------------------------------------------------------------------------
-- 2. Reviewing a case
--
-- The privacy tension is real and worth stating: reviewing a report means
-- reading something the reporter could see and the moderator, as an ordinary
-- account, could not. The narrowest honest answer is not "moderators can read
-- everything" but "a moderator can read the specific entity named by an open
-- case, and that read is logged".
-- ---------------------------------------------------------------------------

create policy "moderation_cases: staff read"
  on public.moderation_cases for select
  to authenticated
  using (public.is_platform_staff('moderator'));

create policy "reports: staff read"
  on public.reports for select
  to authenticated
  using (public.is_platform_staff('moderator'));

/**
 * The text behind a case, for the person reviewing it.
 *
 * Returns one row and only for an unresolved case. Every call writes an audit
 * entry naming the moderator, the case and the entity: if somebody uses the
 * queue to browse their neighbours, the trail says so.
 */
create or replace function public.moderation_case_subject(p_case_id uuid)
returns table (
  entity_type public.entity_type,
  entity_id uuid,
  author_id uuid,
  title text,
  body text,
  visibility public.visibility_level,
  status text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_case public.moderation_cases;
begin
  if not public.is_platform_staff('moderator') then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  select * into v_case from public.moderation_cases c where c.id = p_case_id;
  if not found then
    raise exception 'no such case' using errcode = 'P0002';
  end if;

  if v_case.status in ('resolved', 'dismissed') then
    raise exception 'case is closed' using errcode = '42501';
  end if;

  insert into public.audit_logs (event_type, actor_id, entity_type, entity_id, context)
  values (
    'moderation.subject_viewed',
    (select auth.uid()),
    v_case.entity_type::text,
    v_case.entity_id,
    jsonb_build_object('case_id', p_case_id)
  );

  if v_case.entity_type = 'impact' then
    return query
      select 'impact'::public.entity_type, i.id, i.author_id, i.title, i.story,
             i.visibility, i.status::text, i.created_at
      from public.impacts i where i.id = v_case.entity_id;
  elsif v_case.entity_type = 'need' then
    return query
      select 'need'::public.entity_type, n.id,
             case when n.is_anonymous then null else n.author_id end,
             n.title, n.description, n.visibility, n.status::text, n.created_at
      from public.needs n where n.id = v_case.entity_id;
  elsif v_case.entity_type = 'recognition' then
    return query
      select 'recognition'::public.entity_type, r.id, r.author_id,
             null::text, r.message, r.visibility, r.status::text, r.created_at
      from public.recognitions r where r.id = v_case.entity_id;
  elsif v_case.entity_type = 'profile' then
    return query
      select 'profile'::public.entity_type, p.id, p.id, p.display_name,
             p.mission, p.visibility, p.status::text, p.created_at
      from public.profiles p where p.id = v_case.entity_id;
  end if;
end;
$$;

revoke execute on function public.moderation_case_subject(uuid) from public;
grant execute on function public.moderation_case_subject(uuid) to authenticated;

comment on function public.moderation_case_subject is
  'The content a moderation case is about, readable only while the case is '
  'open and only by staff. Anonymity in the underlying entity is preserved: a '
  'moderator reviewing an anonymous Need reviews the text, not the person.';

/**
 * Dispose of a case.
 *
 * `p_action` says what happens to the content, and the only options are the
 * ones the product can actually honour: leave it, or remove it. There is no
 * suspend-and-hope. Removing sets `status = 'removed'`, the same state a
 * deletion produces, so nothing new has to be taught to every read policy.
 */
create or replace function public.resolve_moderation_case(
  p_case_id uuid,
  p_status public.report_status,
  p_action text default 'none',
  p_resolution text default null
)
returns public.moderation_cases
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_case public.moderation_cases;
  v_me uuid := (select auth.uid());
begin
  if not public.is_platform_staff('moderator') then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  if p_status not in ('reviewing', 'resolved', 'dismissed') then
    raise exception 'invalid disposition' using errcode = '22023';
  end if;
  if p_action not in ('none', 'remove_content') then
    raise exception 'invalid action' using errcode = '22023';
  end if;

  select * into v_case from public.moderation_cases c where c.id = p_case_id for update;
  if not found then
    raise exception 'no such case' using errcode = 'P0002';
  end if;

  if p_action = 'remove_content' then
    if v_case.entity_type = 'impact' then
      update public.impacts set status = 'removed' where id = v_case.entity_id;
    elsif v_case.entity_type = 'need' then
      update public.needs set status = 'withdrawn' where id = v_case.entity_id;
    elsif v_case.entity_type = 'recognition' then
      update public.recognitions set status = 'removed' where id = v_case.entity_id;
    else
      raise exception 'content of this type cannot be removed here'
        using errcode = '22023';
    end if;
  end if;

  update public.moderation_cases c
  set status = p_status,
      reviewed_by = v_me,
      resolution = coalesce(p_resolution, c.resolution),
      resolved_at = case when p_status in ('resolved', 'dismissed') then now() end,
      updated_at = now()
  where c.id = p_case_id
  returning * into v_case;

  -- The reports that produced the case are answered with it, so a reporter is
  -- never left looking at an open report against decided content.
  update public.reports r
  set status = p_status,
      updated_at = now()
  where r.entity_type = v_case.entity_type
    and r.entity_id = v_case.entity_id
    and r.status in ('open', 'reviewing');

  insert into public.audit_logs (event_type, actor_id, entity_type, entity_id,
                                 from_state, to_state, context)
  values (
    'moderation.case_resolved', v_me, v_case.entity_type::text, v_case.entity_id,
    null, p_status::text, jsonb_build_object('case_id', p_case_id, 'action', p_action)
  );

  return v_case;
end;
$$;

revoke execute on function public.resolve_moderation_case(
  uuid, public.report_status, text, text
) from public;
grant execute on function public.resolve_moderation_case(
  uuid, public.report_status, text, text
) to authenticated;

comment on function public.resolve_moderation_case is
  'Close a moderation case, optionally removing the content. Answers the '
  'reports that produced it and writes an audit entry naming the moderator.';

-- ---------------------------------------------------------------------------
-- 3. The closed beta
-- ---------------------------------------------------------------------------

create table public.beta_invitations (
  id uuid primary key default gen_random_uuid(),
  /**
   * The only address the table holds. Constrained to lowercase rather than
   * folded with citext, so a mixed-case invitation fails loudly at load time
   * instead of silently never matching anybody.
   */
  email text not null unique,
  invited_by uuid references public.profiles (id) on delete set null,
  cohort text not null default 'beta-1',
  claimed_by uuid references public.profiles (id) on delete set null,
  claimed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint beta_invitations_cohort_format check (cohort ~ '^[a-z0-9][a-z0-9-]{1,40}$'),
  constraint beta_invitations_email_lowercase check (email = lower(email)),
  constraint beta_invitations_email_format check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')
);

comment on table public.beta_invitations is
  'The guest list for a closed beta. Holds an address and nothing else: not a '
  'name, not who suggested them, not why. Invitations are loaded with the '
  'service role and this table is never readable by a client.';

alter table public.beta_invitations enable row level security;
-- Intentionally no policy. A list of who was invited is a list of who was in a
-- room, and no account needs to read it.

create table public.platform_settings (
  id boolean primary key default true,
  closed_beta boolean not null default true,
  updated_at timestamptz not null default now(),
  constraint platform_settings_singleton check (id)
);

insert into public.platform_settings (id, closed_beta) values (true, true);

alter table public.platform_settings enable row level security;

create policy "platform_settings: anyone may read"
  on public.platform_settings for select
  to anon, authenticated
  using (true);

comment on table public.platform_settings is
  'One row. `closed_beta` is the switch that ends the beta; when it is false '
  'the invitation check passes for everybody and the table below stops '
  'mattering.';

/**
 * May the caller use the product?
 *
 * Called on every authenticated entry, so it is a single indexed lookup and
 * claims the invitation on first use — the claim is what turns "invited 40
 * people" into "38 arrived", which is a beta metric worth having.
 */
create or replace function public.has_beta_access()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_email text;
  v_invitation uuid;
begin
  if v_me is null then
    return false;
  end if;
  if not (select s.closed_beta from public.platform_settings s where s.id) then
    return true;
  end if;
  if public.is_platform_staff() then
    return true;
  end if;

  select lower(u.email) into v_email from auth.users u where u.id = v_me;
  if v_email is null then
    return false;
  end if;

  select i.id into v_invitation
  from public.beta_invitations i
  where i.email = v_email;

  if v_invitation is null then
    return false;
  end if;

  update public.beta_invitations
  set claimed_by = v_me, claimed_at = now()
  where id = v_invitation and claimed_by is null;

  return true;
end;
$$;

revoke execute on function public.has_beta_access() from public;
grant execute on function public.has_beta_access() to authenticated;

comment on function public.has_beta_access is
  'Whether this account is admitted to the closed beta. Gates the product, '
  'not signup: someone who signs up uninvited gets an honest waiting-list '
  'page rather than a login that silently fails.';

-- ---------------------------------------------------------------------------
-- 4. Metrics
--
-- Derived, never stored. There is no metrics table, no rollup job and no
-- counter on any row, for the same reason `trust_signals` is a function: a
-- stored number is a number somebody will eventually sort people by.
-- ---------------------------------------------------------------------------

/**
 * The North Star and the funnel beneath it, over a window.
 *
 * Two headline numbers:
 *
 *   resolved_needs            — somebody asked, somebody helped, it worked.
 *   meaningful_impact_actions — the broader measure: a documented action a
 *                               second person confirmed, a request resolved
 *                               with confirmed help, or an initiative another
 *                               person actually copied. Every one of them
 *                               requires two people, which is what stops it
 *                               being a posting count.
 *
 * Staff only, because a per-window count of a small beta is close enough to
 * individual behaviour to deserve the same door as the moderation queue.
 */
create or replace function public.product_metrics(
  p_from timestamptz default now() - interval '30 days',
  p_to timestamptz default now()
)
returns table (
  metric text,
  value bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  with allowed as (select public.is_platform_staff('admin') as ok)
  select m.metric, m.value
  from allowed,
  lateral (
    -- North Star
    select 'resolved_needs' as metric, count(*)::bigint as value
    from public.needs
    where status = 'resolved' and resolved_at >= p_from and resolved_at < p_to

    union all
    select 'meaningful_impact_actions', (
      (select count(*) from public.impacts
        where status = 'published' and trust_state = 'beneficiary_confirmed'
          and created_at >= p_from and created_at < p_to)
      + (select count(*) from public.needs n
         join public.help_offers h on h.need_id = n.id and h.status = 'completed'
         where n.status = 'resolved' and n.resolved_at >= p_from and n.resolved_at < p_to)
      + (select count(*) from public.impact_replications
         where status = 'completed' and replica_impact_id is not null
           and created_at >= p_from and created_at < p_to)
    )::bigint

    -- The registry in src/lib/analytics/events.ts, one row each.
    union all
    select 'signup_completed', count(*)::bigint from public.profiles
    where created_at >= p_from and created_at < p_to
    union all
    select 'onboarding_completed', count(*)::bigint from public.profiles
    where onboarding_completed_at >= p_from and onboarding_completed_at < p_to
    union all
    select 'impact_created', count(*)::bigint from public.impacts
    where status = 'published' and created_at >= p_from and created_at < p_to
    union all
    select 'impact_confirmed', count(*)::bigint from public.impacts
    where trust_state = 'beneficiary_confirmed' and updated_at >= p_from and updated_at < p_to
    union all
    select 'need_created', count(*)::bigint from public.needs
    where created_at >= p_from and created_at < p_to
    union all
    select 'help_offered', count(*)::bigint from public.help_offers
    where created_at >= p_from and created_at < p_to
    union all
    select 'help_accepted', count(*)::bigint from public.help_offers
    where accepted_at >= p_from and accepted_at < p_to
    union all
    select 'need_resolved', count(*)::bigint from public.needs
    where status = 'resolved' and resolved_at >= p_from and resolved_at < p_to
    union all
    select 'recognition_created', count(*)::bigint from public.recognitions
    where created_at >= p_from and created_at < p_to
    union all
    select 'recognition_consented', count(*)::bigint from public.recognitions
    where consent_state = 'granted' and updated_at >= p_from and updated_at < p_to
    union all
    select 'impact_replicated', count(*)::bigint from public.impact_replications
    where status = 'completed' and replica_impact_id is not null
      and created_at >= p_from and created_at < p_to
    union all
    select 'community_created', count(*)::bigint from public.communities
    where created_at >= p_from and created_at < p_to
    union all
    select 'community_joined', count(*)::bigint from public.community_members
    where state = 'active' and joined_at >= p_from and joined_at < p_to

    -- Beta reach, so "did the invited people arrive" is answerable.
    union all
    select 'beta_invited', count(*)::bigint from public.beta_invitations
    union all
    select 'beta_claimed', count(*)::bigint from public.beta_invitations
    where claimed_at is not null
  ) m
  where allowed.ok;
$$;

revoke execute on function public.product_metrics(timestamptz, timestamptz) from public;
grant execute on function public.product_metrics(timestamptz, timestamptz) to authenticated;

comment on function public.product_metrics is
  'Counts derived from rows the product already holds. Deliberately has no '
  'backing table: nothing here is collected, only counted, so there is no '
  'analytics store to leak or to opt out of.';

/**
 * The growth loop, as a health check rather than a vanity number.
 *
 * A healthy loop means help gets offered on requests, offers turn into
 * resolutions, and resolutions produce stories other people copy. Each of
 * these is a ratio out of something, so a small denominator shows as a small
 * denominator instead of an impressive-looking percentage.
 */
create or replace function public.loop_health(
  p_from timestamptz default now() - interval '30 days',
  p_to timestamptz default now()
)
returns table (
  stage text,
  numerator bigint,
  denominator bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  with allowed as (select public.is_platform_staff('admin') as ok),
  window_needs as (
    select id from public.needs where created_at >= p_from and created_at < p_to
  )
  select s.stage, s.numerator, s.denominator
  from allowed,
  lateral (
    select 'needs_receiving_help' as stage,
      (select count(distinct h.need_id) from public.help_offers h
        join window_needs w on w.id = h.need_id)::bigint as numerator,
      (select count(*) from window_needs)::bigint as denominator
    union all
    select 'helped_needs_resolved',
      (select count(*) from public.needs n join window_needs w on w.id = n.id
        where n.status = 'resolved')::bigint,
      (select count(distinct h.need_id) from public.help_offers h
        join window_needs w on w.id = h.need_id)::bigint
    union all
    select 'stories_replicated',
      (select count(distinct source_impact_id) from public.impact_replications
        where status = 'completed' and replica_impact_id is not null)::bigint,
      (select count(*) from public.impacts
        where status = 'published' and created_at >= p_from and created_at < p_to)::bigint
    union all
    select 'helpers_who_returned',
      (select count(*) from (
        select helper_id from public.help_offers
        where created_at >= p_from and created_at < p_to
        group by helper_id having count(*) > 1) r)::bigint,
      (select count(distinct helper_id) from public.help_offers
        where created_at >= p_from and created_at < p_to)::bigint
  ) s
  where allowed.ok;
$$;

revoke execute on function public.loop_health(timestamptz, timestamptz) from public;
grant execute on function public.loop_health(timestamptz, timestamptz) to authenticated;

comment on function public.loop_health is
  'The growth loop as ratios with their denominators exposed, so a promising '
  'percentage over four requests cannot be mistaken for traction.';

create index beta_invitations_claimed_idx on public.beta_invitations (claimed_at)
  where claimed_at is null;
create index platform_staff_active_idx on public.platform_staff (profile_id)
  where revoked_at is null;
-- The open-queue index the review screen reads by already exists: Phase 9
-- created `moderation_cases_open_idx` when it created the table.
