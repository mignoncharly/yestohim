-- ===========================================================================
-- Phase 9A — Reports, moderation cases, blocks, mutes and rate limits.
--
-- The roadmap asks for "shadow moderation" and immediately qualifies it: it
-- must be "an internal moderation control, not arbitrary invisible punishment
-- without documented policy/auditability". That qualification shapes this
-- whole file.
--
--   * A restriction has a **reason**, a **reviewer** and an **audit event**.
--     The column is not nullable. There is no code path that quietly limits
--     somebody without a record of who decided and why.
--   * A restriction limits *reach*, never *access*. A restricted account keeps
--     every one of its own pages, its own data and its own export. What it
--     loses is the feed and the public surfaces.
--   * Blocks are mutual and enforced in policy. Mutes are one-way and silent —
--     that asymmetry is the point: blocking is a boundary both people live
--     with, muting is a preference nobody else needs to know about.
-- ===========================================================================

-- --------------------------------------------------------------------------
-- Blocks
--
-- Symmetric by construction: one row means neither person sees the other. The
-- alternative — two rows, or a directional check — is one query away from a
-- bug where the blocked person can still see the blocker.
-- --------------------------------------------------------------------------
create table public.profile_blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  reason text,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint profile_blocks_not_self check (blocker_id <> blocked_id),
  constraint profile_blocks_reason_length
    check (reason is null or char_length(reason) <= 500)
);

create index profile_blocks_blocked_idx on public.profile_blocks (blocked_id);

/**
 * Is there a block between these two, in either direction?
 *
 * SECURITY DEFINER because the blocked person must not be able to read the
 * block row — learning you have been blocked is itself information, and on a
 * platform where people ask for help with difficult things it is information
 * that can provoke exactly the behaviour the block was for.
 */
create or replace function public.is_blocked_with(p_other_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profile_blocks b
    where (b.blocker_id = (select auth.uid()) and b.blocked_id = p_other_id)
       or (b.blocked_id = (select auth.uid()) and b.blocker_id = p_other_id)
  );
$$;

revoke execute on function public.is_blocked_with(uuid) from public;
grant execute on function public.is_blocked_with(uuid) to authenticated;

alter table public.profile_blocks enable row level security;

create policy "profile_blocks: read own"
  on public.profile_blocks for select
  to authenticated
  using (blocker_id = (select auth.uid()));

create policy "profile_blocks: block as self"
  on public.profile_blocks for insert
  to authenticated
  with check (blocker_id = (select auth.uid()));

create policy "profile_blocks: unblock own"
  on public.profile_blocks for delete
  to authenticated
  using (blocker_id = (select auth.uid()));

-- --------------------------------------------------------------------------
-- Mutes
--
-- One-way and never disclosed. Muting somebody hides their content from you
-- and changes nothing for them — no notification, no visible difference, no
-- row they can read. It is the low-stakes option that keeps blocking for the
-- cases that deserve it.
-- --------------------------------------------------------------------------
create table public.profile_mutes (
  muter_id uuid not null references public.profiles (id) on delete cascade,
  muted_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (muter_id, muted_id),
  constraint profile_mutes_not_self check (muter_id <> muted_id)
);

alter table public.profile_mutes enable row level security;

create policy "profile_mutes: manage own"
  on public.profile_mutes for all
  to authenticated
  using (muter_id = (select auth.uid()))
  with check (muter_id = (select auth.uid()));

create or replace function public.has_muted(p_other_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profile_mutes m
    where m.muter_id = (select auth.uid()) and m.muted_id = p_other_id
  );
$$;

revoke execute on function public.has_muted(uuid) from public;
grant execute on function public.has_muted(uuid) to authenticated;

-- ===========================================================================
-- Blocks are enforced in policy, not in queries
--
-- Rewritten rather than added to: a block that only the feed honoured would be
-- a block that stops working the moment somebody opens a profile directly.
-- ===========================================================================
drop policy if exists "profiles: read public, shared-community or own" on public.profiles;

create policy "profiles: read public, shared-community or own"
  on public.profiles for select
  to anon, authenticated
  using (
    public.can_read_profile(id)
    and not public.is_blocked_with(id)
  );

/*
 * The impacts read policy, rewritten to call the helper rather than restate it.
 *
 * Phase 1 inlined the same conditions into the policy *and* into
 * `can_read_impact`, which was fine while they agreed. Adding the block check
 * to the helper alone left the policy behind — so a block worked on the feed,
 * on media and on reactions, and did nothing at all when somebody opened the
 * story directly. That is the exact failure mode the helper exists to prevent,
 * and it was two copies of one rule that caused it.
 *
 * There is now one definition. Everything that asks "may this person read this
 * story" asks the same function.
 */
drop policy if exists "impacts: read published-public, community or own" on public.impacts;

create policy "impacts: read published-public, community or own"
  on public.impacts for select
  to anon, authenticated
  using (public.can_read_impact(id));

-- The same for Needs: a block that stops at the feed is not a block.
drop policy if exists "needs: read public, community or own" on public.needs;

create policy "needs: read public, community or own"
  on public.needs for select
  to anon, authenticated
  using (
    deleted_at is null
    and (
      author_id = (select auth.uid())
      or (
        not public.is_blocked_with(author_id)
        and status <> 'withdrawn'
        and (
          visibility = 'public'
          or (
            visibility = 'community'
            and community_id is not null
            and public.is_community_member(community_id)
          )
        )
      )
    )
  );

create or replace function public.can_read_impact(p_impact_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.impacts i
    where i.id = p_impact_id
      and i.deleted_at is null
      and not public.is_blocked_with(i.author_id)
      and (
        i.author_id = (select auth.uid())
        or (
          i.status = 'published'
          and (
            i.visibility = 'public'
            or (
              i.visibility = 'community'
              and i.community_id is not null
              and public.is_community_member(i.community_id)
            )
          )
        )
      )
  );
$$;

-- ===========================================================================
-- Account restriction — "shadow moderation", documented
--
-- `entity_status` already has `suspended`. That is the loud option: the person
-- cannot sign in at all. This is the quieter one, and precisely because it is
-- quieter it carries more paperwork, not less.
-- ===========================================================================
create table public.profile_restrictions (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  /** Not nullable. A restriction without a stated reason is not allowed to exist. */
  reason text not null,
  /** Which documented policy this falls under. */
  policy_ref text not null,
  imposed_by uuid not null references public.profiles (id) on delete restrict,
  expires_at timestamptz,
  lifted_at timestamptz,
  lifted_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint profile_restrictions_reason_length
    check (char_length(btrim(reason)) between 10 and 2000),
  constraint profile_restrictions_policy_format
    check (policy_ref ~ '^[a-z][a-z0-9_.-]{2,60}$')
);

create index profile_restrictions_active_idx
  on public.profile_restrictions (profile_id)
  where lifted_at is null;

comment on table public.profile_restrictions is
  'Reach restrictions. Every row names a reason, a documented policy and the '
  'person who imposed it, and every insert writes an audit event. A restricted '
  'account keeps all of its own data, pages and export — it loses the feed and '
  'the public surfaces, nothing else.';

alter table public.profile_restrictions enable row level security;

-- The person can see their own restriction. Hiding it would make this the
-- "arbitrary invisible punishment" the roadmap rules out.
create policy "profile_restrictions: read own"
  on public.profile_restrictions for select
  to authenticated
  using (profile_id = (select auth.uid()));

create or replace function public.is_restricted(p_profile_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profile_restrictions r
    where r.profile_id = p_profile_id
      and r.lifted_at is null
      and (r.expires_at is null or r.expires_at > now())
  );
$$;

revoke execute on function public.is_restricted(uuid) from public;
grant execute on function public.is_restricted(uuid) to anon, authenticated;

create or replace function public.audit_restriction()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform public.record_audit_event('profile.restricted', 'profile', new.profile_id,
                                      null, new.policy_ref,
                                      jsonb_build_object('imposed_by', new.imposed_by));
  elsif new.lifted_at is not null and old.lifted_at is null then
    perform public.record_audit_event('profile.restriction_lifted', 'profile', new.profile_id,
                                      new.policy_ref, null,
                                      jsonb_build_object('lifted_by', new.lifted_by));
  end if;
  return new;
end;
$$;

create trigger profile_restrictions_audit
  after insert or update on public.profile_restrictions
  for each row execute function public.audit_restriction();

-- A restricted account's activity leaves the shared surfaces. It keeps its own
-- pages, and the person keeps every one of their data rights.
create or replace function public.can_read_activity(
  p_entity_type public.entity_type,
  p_entity_id uuid
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if p_entity_type = 'impact' then
    return public.can_read_impact(p_entity_id)
      and not exists (
        select 1 from public.impacts i
        where i.id = p_entity_id and i.author_id <> v_uid
          and public.is_restricted(i.author_id)
      );
  end if;

  if p_entity_type = 'need' then
    return exists (
      select 1 from public.needs n
      where n.id = p_entity_id
        and n.deleted_at is null
        and (
          n.author_id = v_uid
          or (
            not public.is_restricted(n.author_id)
            and not public.is_blocked_with(n.author_id)
            and n.status <> 'withdrawn'
            and (
              n.visibility = 'public'
              or (n.visibility = 'community' and n.community_id is not null
                  and public.is_community_member(n.community_id))
            )
          )
        )
    );
  end if;

  if p_entity_type = 'recognition' then
    return exists (
      select 1 from public.recognitions r
      where r.id = p_entity_id
        and r.deleted_at is null
        and (
          r.author_id = v_uid
          or r.recipient_profile_id = v_uid
          or (r.status = 'published' and r.consent_state = 'granted'
              and r.visibility = 'public'
              and not public.is_restricted(r.author_id))
        )
    );
  end if;

  if p_entity_type = 'community' then
    return exists (
      select 1 from public.communities c
      where c.id = p_entity_id
        and c.deleted_at is null
        and (c.visibility = 'public' or public.is_community_member(c.id))
    );
  end if;

  if p_entity_type = 'profile' then
    return public.can_read_profile(p_entity_id);
  end if;

  return false;
end;
$$;

-- ===========================================================================
-- Moderation cases
-- ===========================================================================
create type public.moderation_source as enum ('report', 'automated', 'proactive');

create table public.moderation_cases (
  id uuid primary key default gen_random_uuid(),
  entity_type public.entity_type not null,
  entity_id uuid not null,
  /** Null for an automated flag: nobody reported it. */
  reported_by uuid references public.profiles (id) on delete set null,
  source public.moderation_source not null default 'report',
  reason public.report_reason not null,
  /**
   * What the machine thought, if a machine was involved.
   *
   * Categories and scores only. The content that was screened is never copied
   * here — it already lives in the entity, under the policies that govern it,
   * and a moderation table holding a second copy of a private story would put
   * it outside them.
   */
  signals jsonb not null default '{}'::jsonb,
  status public.report_status not null default 'open',
  reviewed_by uuid references public.profiles (id) on delete set null,
  resolution text,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint moderation_cases_resolution_length
    check (resolution is null or char_length(resolution) <= 2000),
  -- A resolved case names who resolved it. An anonymous disposition is not a
  -- disposition.
  constraint moderation_cases_resolved_has_reviewer
    check (status not in ('resolved', 'dismissed') or reviewed_by is not null)
);

create index moderation_cases_open_idx
  on public.moderation_cases (status, created_at desc)
  where status in ('open', 'reviewing');
create index moderation_cases_entity_idx
  on public.moderation_cases (entity_type, entity_id);

create trigger moderation_cases_set_updated_at
  before update on public.moderation_cases
  for each row execute function public.set_updated_at();

create trigger moderation_cases_audit_status
  after update of status on public.moderation_cases
  for each row execute function public.log_state_transition('status', 'moderation_case');

alter table public.moderation_cases enable row level security;

-- No client-facing policy at all. Reviewing is a staff action performed with
-- the service role; a moderation queue readable by the people in it would be
-- worse than no queue.
comment on table public.moderation_cases is
  'Reported and automatically flagged content awaiting a human. Deliberately '
  'has no client-readable policy: review happens through the service role. '
  'Serious enforcement always requires a person — see the AI moderation '
  'pipeline in src/lib/moderation.';

/**
 * Filing a report.
 *
 * SECURITY DEFINER so a person can report something without being able to read
 * the moderation queue they are adding to. Reporting the same thing twice is
 * idempotent rather than an error — somebody who reports again is telling us
 * it is still there, not making a mistake.
 */
create or replace function public.file_report(
  p_entity_type public.entity_type,
  p_entity_id uuid,
  p_reason public.report_reason,
  p_details text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_case uuid;
begin
  if v_uid is null then
    raise exception 'you must be signed in to report something' using errcode = '42501';
  end if;

  if p_details is not null and char_length(p_details) > 2000 then
    raise exception 'that description is too long' using errcode = '23514';
  end if;

  -- Phase 1 made one report per person per thing unique, which is right. What
  -- that means for a second report is not "error" but "it is still there", so
  -- the reason is refreshed and the clock is touched rather than the person
  -- being told off for reporting something twice.
  insert into public.reports (reporter_id, entity_type, entity_id, reason, details)
  values (v_uid, p_entity_type, p_entity_id, p_reason, p_details)
  on conflict (reporter_id, entity_type, entity_id) do update
  set reason = excluded.reason,
      details = coalesce(excluded.details, public.reports.details),
      updated_at = now();

  select id into v_case
  from public.moderation_cases
  where entity_type = p_entity_type and entity_id = p_entity_id
    and status in ('open', 'reviewing')
  limit 1;

  if v_case is null then
    insert into public.moderation_cases (entity_type, entity_id, reported_by, source, reason)
    values (p_entity_type, p_entity_id, v_uid, 'report', p_reason)
    returning id into v_case;
  end if;

  return v_case;
end;
$$;

revoke execute on function public.file_report(public.entity_type, uuid,
                                              public.report_reason, text) from public;
grant execute on function public.file_report(public.entity_type, uuid,
                                             public.report_reason, text) to authenticated;

-- ===========================================================================
-- Rate limiting
--
-- Not a general-purpose limiter: it counts the specific inserts that a hostile
-- account would use to flood the product, and it counts them in the database
-- so that a client which skips the application entirely is still bounded.
--
-- The limits are generous. Somebody documenting a busy week of volunteering
-- should never meet one; somebody posting forty requests in an hour should.
-- ===========================================================================
create table public.rate_events (
  id bigint generated always as identity primary key,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  action text not null,
  occurred_at timestamptz not null default now()
);

create index rate_events_window_idx on public.rate_events (profile_id, action, occurred_at desc);

alter table public.rate_events enable row level security;
-- Written by triggers, read by nobody: a client that could read this could
-- work out exactly how close it is to a limit.
comment on table public.rate_events is
  'Action timestamps for rate limiting. Trigger-written, client-unreadable.';

create or replace function public.enforce_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_action text := tg_argv[0];
  v_limit int := tg_argv[1]::int;
  v_window interval := (tg_argv[2])::interval;
  v_actor uuid;
  v_count int;
begin
  v_actor := nullif(to_jsonb(new) ->> coalesce(tg_argv[3], 'author_id'), '')::uuid;

  if v_actor is null or v_actor is distinct from (select auth.uid()) then
    -- Service-role and trigger-driven writes are not somebody hammering a form.
    return new;
  end if;

  select count(*) into v_count
  from public.rate_events e
  where e.profile_id = v_actor
    and e.action = v_action
    and e.occurred_at > now() - v_window;

  if v_count >= v_limit then
    raise exception 'that is more % than we accept in one go; try again shortly', v_action
      using errcode = '53400';
  end if;

  insert into public.rate_events (profile_id, action) values (v_actor, v_action);
  return new;
end;
$$;

create trigger needs_rate_limit
  before insert on public.needs
  for each row execute function public.enforce_rate_limit('needs', '20', '1 hour', 'author_id');

create trigger impacts_rate_limit
  before insert on public.impacts
  for each row execute function public.enforce_rate_limit('impacts', '30', '1 hour', 'author_id');

create trigger recognitions_rate_limit
  before insert on public.recognitions
  for each row
  execute function public.enforce_rate_limit('recognitions', '30', '1 hour', 'author_id');

create trigger help_offers_rate_limit
  before insert on public.help_offers
  for each row execute function public.enforce_rate_limit('offers', '40', '1 hour', 'helper_id');

create trigger need_messages_rate_limit
  before insert on public.need_messages
  for each row
  execute function public.enforce_rate_limit('messages', '120', '1 hour', 'author_id');

create trigger reports_rate_limit
  before insert on public.reports
  for each row execute function public.enforce_rate_limit('reports', '20', '1 hour', 'reporter_id');
