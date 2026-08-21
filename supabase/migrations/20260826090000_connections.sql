-- ===========================================================================
-- Phase 21 — Connections.
--
-- `visibility_level` has carried a fifth value since the first migration, with
-- a comment saying the graph "does not exist yet" and every policy quietly
-- treating it as owner-only. Four of five modes were usable. This decides it,
-- in the direction the product's own principles argue for.
--
-- ## What a connection is
--
--   **Two people who have actually helped each other, and have both said so.**
--
-- Two conditions, and both are load-bearing:
--
--   1. **Eligibility is earned, never requested.** You may only acknowledge
--      somebody you have already been through something with: help you
--      completed together, a recognition one of you published about the other,
--      or a story where one of you was the named beneficiary of the other's
--      action. The database refuses an acknowledgement of a stranger. There is
--      no way to ask, so there is nothing to ask for and nobody to ask.
--
--   2. **It is mutual or it does not exist.** One acknowledgement is a row
--      nobody else can act on. The connection forms when the second one
--      arrives, and ends the moment either is withdrawn.
--
-- ## What it is not
--
-- It is not following. Following is one-directional, available to anybody
-- about anybody, and produces a count. This is symmetric, gated on a completed
-- interaction, and **counted nowhere** — there is no `connection_count`
-- column, no aggregate in any view, and no ordering anywhere in this schema
-- that could use one. `supabase/tests/B4_connections.sql` asserts that
-- structurally, because the way a follower count arrives is not as a feature
-- somebody argues for; it arrives as a column somebody adds for convenience.
--
-- The product's principle is communities before followers. A connection here
-- is a fact about two people's shared history, and the only thing it grants is
-- an audience for the fifth privacy mode.
--
-- ## When it ends
--
--   * Either person withdraws their acknowledgement.
--   * Either blocks the other — `are_connected()` consults `is_blocked_with`,
--     so a block severs the connection without deleting anything, and
--     unblocking restores it.
--   * Either account is deactivated, suspended or deleted.
--
-- Notably **not**: the underlying help being undone later. Eligibility is
-- checked when the acknowledgement is made, and an offer moved out of
-- `completed` afterwards does not retroactively unmake the fact that two
-- people worked together and both said so.
-- ===========================================================================

create table public.connection_acknowledgements (
  from_profile_id uuid not null references public.profiles (id) on delete cascade,
  to_profile_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (from_profile_id, to_profile_id),
  constraint connection_acknowledgements_not_self
    check (from_profile_id <> to_profile_id)
);

create index connection_acknowledgements_to_idx
  on public.connection_acknowledgements (to_profile_id);

comment on table public.connection_acknowledgements is
  'One direction of a connection. A connection exists when both rows exist. '
  'Not a follow: an insert is refused unless the two people have a completed '
  'interaction behind them, and nothing anywhere counts these rows.';

alter table public.connection_acknowledgements enable row level security;

/**
 * May the caller acknowledge this person?
 *
 * The whole gate. Three kinds of evidence, all of them things that already
 * happened between these two people:
 *
 *   * help that reached `completed` on a request one of them wrote;
 *   * a recognition one published about the other, consented to and live;
 *   * a story where one was the named, consenting beneficiary of the other's
 *     action.
 *
 * Anonymity is respected rather than worked around: an anonymous request still
 * has an `author_id` in the base table, and this function is the one place
 * that reads it — it returns a boolean about two people the caller already
 * knows they dealt with, and never reveals who anybody is. Somebody who helped
 * with an anonymous request can acknowledge the requester only because the
 * requester acknowledged them first, which is itself the disclosure.
 */
create or replace function public.may_acknowledge_connection(p_other_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    p_other_id is not null
    and (select auth.uid()) is not null
    and p_other_id <> (select auth.uid())
    -- A block is a refusal to be in contact, which includes this.
    and not public.is_blocked_with(p_other_id)
    and exists (
      select 1 from public.profiles p
      where p.id = p_other_id and p.deleted_at is null and p.status = 'active'
    )
    and (
      -- Help that finished, in either direction.
      exists (
        select 1
        from public.help_offers o
        join public.needs n on n.id = o.need_id
        where o.status = 'completed'
          and (
            (o.helper_id = (select auth.uid()) and n.author_id = p_other_id)
            or (o.helper_id = p_other_id and n.author_id = (select auth.uid()))
          )
      )
      -- A recognition that is live, in either direction.
      or exists (
        select 1
        from public.recognitions r
        where r.deleted_at is null
          and r.status = 'published'
          and r.consent_state = 'granted'
          and (
            (r.author_id = (select auth.uid()) and r.recipient_profile_id = p_other_id)
            or (r.author_id = p_other_id and r.recipient_profile_id = (select auth.uid()))
          )
      )
      -- A story where one was the other's named beneficiary.
      or exists (
        select 1
        from public.impact_beneficiaries b
        join public.impacts i on i.id = b.impact_id
        where i.deleted_at is null
          and b.is_anonymous = false
          and b.consent_state = 'granted'
          and (
            (i.author_id = (select auth.uid()) and b.beneficiary_profile_id = p_other_id)
            or (i.author_id = p_other_id and b.beneficiary_profile_id = (select auth.uid()))
          )
      )
    );
$$;

revoke execute on function public.may_acknowledge_connection(uuid) from public;
grant execute on function public.may_acknowledge_connection(uuid) to authenticated;

comment on function public.may_acknowledge_connection(uuid) is
  'Eligibility, earned by a completed interaction. Returns a boolean about two '
  'people the caller already dealt with and never reveals anybody''s identity.';

create policy "connection_acknowledgements: read own side"
  on public.connection_acknowledgements for select
  to authenticated
  using (
    from_profile_id = (select auth.uid())
    or to_profile_id = (select auth.uid())
  );

/*
 * Acknowledging is an insert, and the `with check` is the gate.
 *
 * It is expressed here rather than in a trigger so that the refusal is a
 * policy violation — the same shape as every other refusal in this schema, and
 * one a client cannot mistake for a validation error it could argue with.
 */
create policy "connection_acknowledgements: acknowledge somebody you worked with"
  on public.connection_acknowledgements for insert
  to authenticated
  with check (
    from_profile_id = (select auth.uid())
    and public.may_acknowledge_connection(to_profile_id)
  );

create policy "connection_acknowledgements: withdraw your own"
  on public.connection_acknowledgements for delete
  to authenticated
  using (from_profile_id = (select auth.uid()));

-- No update policy. An acknowledgement has no fields to change; withdrawing is
-- a delete, and re-acknowledging is a new row with a new date.

/**
 * Are these two connected?
 *
 * Both acknowledgements, both accounts alive and active, and no block in
 * either direction. `security definer` because policies call it, and it
 * reveals only a boolean.
 */
create or replace function public.are_connected(p_a uuid, p_b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    p_a is not null
    and p_b is not null
    and p_a <> p_b
    and exists (
      select 1 from public.connection_acknowledgements a
      where a.from_profile_id = p_a and a.to_profile_id = p_b
    )
    and exists (
      select 1 from public.connection_acknowledgements b
      where b.from_profile_id = p_b and b.to_profile_id = p_a
    )
    and not exists (
      select 1 from public.profile_blocks x
      where (x.blocker_id = p_a and x.blocked_id = p_b)
         or (x.blocker_id = p_b and x.blocked_id = p_a)
    )
    and not exists (
      select 1 from public.profiles p
      where p.id in (p_a, p_b)
        and (p.deleted_at is not null or p.status <> 'active')
    );
$$;

revoke execute on function public.are_connected(uuid, uuid) from public;
grant execute on function public.are_connected(uuid, uuid) to anon, authenticated;

comment on function public.are_connected(uuid, uuid) is
  'Mutual acknowledgement, both accounts active, neither blocking the other. '
  'The audience for visibility_level = ''connections''.';

/**
 * Where the caller stands with somebody, as one word.
 *
 * Deliberately a function rather than two booleans the interface combines: the
 * five states are mutually exclusive and a screen that reasons about them
 * separately will eventually render "acknowledge" next to "connected".
 *
 *   none          — nothing between you, and no button
 *   eligible      — you worked together; either of you may acknowledge
 *   awaiting_them — you acknowledged; they have not
 *   awaiting_you  — they acknowledged; you have not
 *   connected     — both
 */
create or replace function public.connection_status(p_other_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when (select auth.uid()) is null or p_other_id = (select auth.uid()) then 'none'
    when public.are_connected((select auth.uid()), p_other_id) then 'connected'
    when exists (
      select 1 from public.connection_acknowledgements a
      where a.from_profile_id = (select auth.uid()) and a.to_profile_id = p_other_id
    ) then 'awaiting_them'
    when exists (
      select 1 from public.connection_acknowledgements a
      where a.from_profile_id = p_other_id and a.to_profile_id = (select auth.uid())
    ) then 'awaiting_you'
    when public.may_acknowledge_connection(p_other_id) then 'eligible'
    else 'none'
  end;
$$;

revoke execute on function public.connection_status(uuid) from public;
grant execute on function public.connection_status(uuid) to authenticated;

/**
 * The caller's own connections.
 *
 * Only ever their own — there is no function that lists somebody else's, and
 * that absence is the design. A readable connection list on a profile is a
 * follower list with a different word on it, and it is the shape from which
 * every social graph mechanic this product refuses gets built.
 *
 * No count is returned, and the caller is expected to render a list rather
 * than a number.
 */
create or replace function public.my_connections()
returns table (profile_id uuid, connected_since timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select
    a.to_profile_id,
    -- The connection began when the second acknowledgement arrived.
    greatest(a.created_at, b.created_at)
  from public.connection_acknowledgements a
  join public.connection_acknowledgements b
    on b.from_profile_id = a.to_profile_id
   and b.to_profile_id = a.from_profile_id
  join public.profiles p on p.id = a.to_profile_id
  where a.from_profile_id = (select auth.uid())
    and p.deleted_at is null
    and p.status = 'active'
    and not public.is_blocked_with(a.to_profile_id)
  order by greatest(a.created_at, b.created_at) desc;
$$;

revoke execute on function public.my_connections() from public, anon;
grant execute on function public.my_connections() to authenticated;

/**
 * People who have acknowledged the caller and are waiting.
 *
 * The reason this exists at all: without it, an acknowledgement is a message
 * nobody receives, and a mutual mechanism that depends on both sides guessing
 * is a mechanism that never completes. It is a short list of people you have
 * already worked with, not a stream.
 */
create or replace function public.pending_acknowledgements()
returns table (profile_id uuid, acknowledged_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select a.from_profile_id, a.created_at
  from public.connection_acknowledgements a
  join public.profiles p on p.id = a.from_profile_id
  where a.to_profile_id = (select auth.uid())
    and p.deleted_at is null
    and p.status = 'active'
    and not public.is_blocked_with(a.from_profile_id)
    and not exists (
      select 1 from public.connection_acknowledgements mine
      where mine.from_profile_id = (select auth.uid())
        and mine.to_profile_id = a.from_profile_id
    )
  order by a.created_at desc;
$$;

revoke execute on function public.pending_acknowledgements() from public, anon;
grant execute on function public.pending_acknowledgements() to authenticated;

-- ===========================================================================
-- The fifth privacy mode, made real
--
-- Four functions and two policies enumerate visibility, each of them written
-- with a comment saying `connections` stays owner-only "until the connection
-- graph exists". It exists.
--
-- Every one of them gains the same branch and nothing else changes. The
-- author-only fallback is gone from the *rules*, not from the failure
-- direction: `are_connected` is false for a signed-out reader, for a blocked
-- one, and for anybody who has not been through something with the author.
-- ===========================================================================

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
            or (p.visibility = 'community' and public.shares_community_with(p.id))
            or (p.visibility = 'connections'
                and public.are_connected((select auth.uid()), p.id))
          )
        )
      )
  );
$$;

comment on function public.can_read_profile(uuid) is
  'Authoritative read predicate for a profile and everything attached to it. '
  'Mirrored (not replaced) by canViewProfile() in src/lib/permissions.';

create or replace function public.impact_is_readable(
  p_author_id uuid,
  p_status public.content_status,
  p_visibility public.visibility_level,
  p_community_id uuid,
  p_deleted_at timestamptz
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_deleted_at is null
    and not public.is_blocked_with(p_author_id)
    and (
      p_author_id = (select auth.uid())
      or (
        p_status = 'published'
        and (
          p_visibility = 'public'
          or (
            p_visibility = 'community'
            and p_community_id is not null
            and public.is_community_member(p_community_id)
          )
          or (
            p_visibility = 'connections'
            and public.are_connected((select auth.uid()), p_author_id)
          )
        )
      )
    );
$$;

comment on function public.impact_is_readable is
  'The read rule for an Impact Story, expressed over the row''s own columns so '
  'a policy can evaluate it without a lookup. Never re-query the protected '
  'table from its own policy: the row is invisible to that query during '
  'INSERT … RETURNING.';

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
          or (
            visibility = 'connections'
            and public.are_connected((select auth.uid()), author_id)
          )
        )
      )
    )
  );

-- The name is the one Phase 1 gave it. Dropping a policy by a name nobody
-- used leaves the original in place beside the replacement, and two policies
-- for one rule are OR-ed — which is how a tightening silently does nothing.
drop policy if exists "recognitions: read consented-public, own or addressed to me"
  on public.recognitions;
drop policy if exists "recognitions: read public-granted, own or about you"
  on public.recognitions;

create policy "recognitions: read consented-public, own or addressed to me"
  on public.recognitions for select
  to anon, authenticated
  using (
    deleted_at is null
    and (
      author_id = (select auth.uid())
      or recipient_profile_id = (select auth.uid())
      or (
        status = 'published'
        and consent_state = 'granted'
        and (
          visibility = 'public'
          -- The audience is the *author's* connections, as it is for a story.
          -- The person named consented to it being visible at whatever
          -- visibility the author chose, which is why consent is checked first.
          or (visibility = 'connections'
              and public.are_connected((select auth.uid()), author_id))
        )
      )
    )
  );

/**
 * The moderation queue's own readability check, kept in step.
 *
 * `is_readable_by_reporter` decides whether a reporter could see the thing
 * they are reporting. It restates the rules rather than calling the helpers,
 * because it spans five entity types — so it is the one most likely to drift,
 * and this is the drift.
 */
create or replace function public.is_readable_by_reporter(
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
  if v_uid is null then
    return false;
  end if;

  if p_entity_type = 'impact' then
    return public.can_read_impact(p_entity_id);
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
              or (n.visibility = 'connections'
                  and public.are_connected(v_uid, n.author_id))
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
              and not public.is_restricted(r.author_id)
              and (
                r.visibility = 'public'
                or (r.visibility = 'connections'
                    and public.are_connected(v_uid, r.author_id))
              ))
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

  if p_entity_type = 'help_offer' then
    return exists (
      select 1
      from public.help_offers o
      join public.needs n on n.id = o.need_id
      where o.id = p_entity_id
        and (o.helper_id = v_uid or n.author_id = v_uid)
    );
  end if;

  return false;
end;
$$;

-- ===========================================================================
-- A community is a group, not an audience
--
-- `connections` was offered on the community form with copy saying it "behaves
-- as members-only". That was the same deferral wearing a different sentence.
--
-- The decision: a community cannot be connections-visible. "The people I have
-- worked with" is not a coherent audience for a group that has its own
-- membership — whose connections would it even be, when a community outlives
-- whoever created it? Public or members-only are the two things a community
-- can honestly be, and `private` is the name the schema already has for the
-- second.
--
-- Enforced with a constraint rather than by removing it from a dropdown,
-- because a dropdown is not where invariants live.
-- ===========================================================================
alter table public.communities
  add constraint communities_visibility_not_connections
  check (visibility <> 'connections');

comment on constraint communities_visibility_not_connections on public.communities is
  'A community''s audience is its membership. "My connections" is not a '
  'coherent audience for a group that outlives whoever created it.';

-- ---------------------------------------------------------------------------
-- The type's own comment, corrected
--
-- `20260819090000_enums.sql` says `connections` is "reserved: the connection
-- graph does not exist yet". That migration is history and is not edited — but
-- a schema comment that is now false is a lie told to whoever runs `\dT+`
-- before reading four years of migrations. This supersedes it.
-- ---------------------------------------------------------------------------
comment on type public.visibility_level is
  'Who may read a thing. All five are usable. `connections` means the people '
  'the AUTHOR has a mutual acknowledgement with — earned by a completed '
  'interaction, never requested, and counted nowhere. A community cannot be '
  'connections-visible; see the check constraint on public.communities.';

-- ===========================================================================
-- The two entity types nothing can render
--
-- `entity_type` has eight values. `file_report` accepts all eight and
-- `moderation_case_subject` can render six: a report about a `comment` or a
-- `community_member` opens a case that shows a moderator "this content no
-- longer exists" over content that never existed.
--
-- That is the same defect Phase 16 closed for communities and offers, and it
-- is the last enum value in this schema whose meaning is ambiguous.
--
-- The decision:
--
--   * **`comment` is vestigial.** This product has no comments. Conversations
--     are `need_messages`, scoped to one offer between two people, and
--     deliberately never machine-read. Nothing writes this value and nothing
--     ever will under the current design.
--   * **`community_member` is not a reportable thing.** A membership is not
--     content; a person is. Reporting somebody in a community is reporting the
--     person, which `profile` already covers.
--
-- Neither value is removed. PostgreSQL cannot drop an enum member without
-- rewriting the type and every column using it, and the risk of that on a live
-- database is out of all proportion to two unused labels. What changes is that
-- they can no longer be *submitted*, so nothing accepts something it cannot
-- act on.
-- ===========================================================================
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

  -- Only what a moderator can be shown. Accepting a report the queue cannot
  -- render is a promise that a person will look, made to somebody who will
  -- then be shown nothing.
  if p_entity_type not in ('impact', 'need', 'recognition', 'profile',
                           'community', 'help_offer')
  then
    raise exception 'that kind of thing cannot be reported' using errcode = '22023';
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

  -- After the case exists, never before. A report is a human saying "look at
  -- this", and that must not depend on a third party being reachable.
  perform public.enqueue_screening(p_entity_type, p_entity_id, 'report');

  return v_case;
end;
$$;

revoke execute on function public.file_report(public.entity_type, uuid,
                                              public.report_reason, text) from public;
grant execute on function public.file_report(public.entity_type, uuid,
                                             public.report_reason, text) to authenticated;

comment on type public.entity_type is
  'Domain entities referenced from generic tables. Six are reportable and '
  'renderable in the moderation queue. `comment` is vestigial — this product '
  'has no comments, and conversations are need_messages, deliberately never '
  'machine-read. `community_member` is not a reportable thing: a membership is '
  'not content, and reporting somebody in a community is reporting the person.';
