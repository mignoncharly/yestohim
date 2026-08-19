-- ===========================================================================
-- Phase 6 — Communities, membership permissions, and Invisible Heroes.
--
-- Three gaps in what Phase 1 laid down:
--
--   1. Creating a community left the creator outside it. The moderation
--      policies key off `community_members`, so the founder of a community
--      could not moderate it.
--
--   2. `community_members: update own membership or moderate` lets a person
--      update their own row — including its `role` column. A plain member
--      could therefore make themselves an admin. The policy is right; what was
--      missing is a rule about *which columns* each party owns, exactly as
--      recognitions needed in Phase 3.
--
--   3. Invisible Heroes had nowhere to live. The whole point is recognising
--      somebody who is not here yet, which means holding a stranger's name and
--      email because a third party typed them — the most delicate data this
--      product touches, since the person has not agreed to anything, including
--      to being known to us at all.
-- ===========================================================================

-- --------------------------------------------------------------------------
-- The founder joins their own community
-- --------------------------------------------------------------------------
create or replace function public.add_community_creator_as_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.created_by is not null then
    insert into public.community_members (community_id, profile_id, role, state, joined_at)
    values (new.id, new.created_by, 'admin', 'active', now())
    on conflict (community_id, profile_id) do nothing;
  end if;
  return new;
end;
$$;

create trigger communities_add_creator
  after insert on public.communities
  for each row execute function public.add_community_creator_as_admin();

-- --------------------------------------------------------------------------
-- Who owns which column of a membership
--
-- The member owns their own presence: they may leave. The moderators own the
-- role and the approval. Without this the update policy's "or your own row"
-- branch is a self-promotion route.
-- --------------------------------------------------------------------------
create or replace function public.guard_community_member_columns()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_is_moderator boolean;
begin
  if v_uid is null then
    return new;
  end if;

  v_is_moderator := public.is_community_moderator(new.community_id);

  if v_is_moderator then
    -- A moderator may not quietly reassign a membership to someone else.
    if new.profile_id is distinct from old.profile_id
       or new.community_id is distinct from old.community_id then
      raise exception 'a membership cannot be moved to another person or community'
        using errcode = '42501';
    end if;

    -- The last admin cannot be demoted; a community with no administrator is
    -- one nobody can ever fix.
    if old.role = 'admin' and new.role <> 'admin'
       and (select count(*) from public.community_members m
            where m.community_id = new.community_id
              and m.role = 'admin' and m.state = 'active') <= 1
    then
      raise exception 'a community must keep at least one administrator'
        using errcode = '42501';
    end if;

    return new;
  end if;

  if v_uid = old.profile_id then
    if new.role is distinct from old.role then
      raise exception 'only a moderator can change a role' using errcode = '42501';
    end if;
    -- Leaving is the one state change a member makes for themselves. Moving
    -- yourself from `pending` to `active` would be self-approval.
    if new.state is distinct from old.state and new.state <> 'left' then
      raise exception 'you can leave, but you cannot approve yourself'
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

create trigger community_members_guard_columns
  before update on public.community_members
  for each row execute function public.guard_community_member_columns();

-- An approved membership records when it started, server-side.
create or replace function public.stamp_membership_joined_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.state = 'active' and old.state is distinct from 'active' then
    new.joined_at := coalesce(new.joined_at, now());
  end if;
  return new;
end;
$$;

create trigger community_members_stamp_joined
  before update of state on public.community_members
  for each row execute function public.stamp_membership_joined_at();

/**
 * The generic emitter, taught to read the actor generically.
 *
 * Phase 5's version reached for `new.author_id` inside a CASE. PL/pgSQL
 * prepares the whole expression, so attaching it to a table without that
 * column fails at runtime rather than falling through to the `else` — and
 * communities name their founder `created_by`. Going through `to_jsonb` keeps
 * one function usable for every table, which is the same reason
 * `log_state_transition` does it.
 */
create or replace function public.emit_activity_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event text := tg_argv[0];
  v_entity public.entity_type := tg_argv[1]::public.entity_type;
  v_actor_column text := coalesce(tg_argv[2], 'author_id');
  v_actor uuid;
begin
  v_actor := nullif(to_jsonb(new) ->> v_actor_column, '')::uuid;

  insert into public.activity_events (event_type, entity_type, entity_id, actor_id)
  values (v_event, v_entity, new.id, v_actor)
  on conflict (event_type, entity_id) do nothing;

  return new;
end;
$$;

/**
 * Teaches the feed's read predicate about communities.
 *
 * Phase 5 wrote `can_read_activity` with a deliberate default of "invisible"
 * for entity types it did not know, so that a new kind of thing could not
 * appear in anyone's feed by accident. Communities are that new kind of thing,
 * and this is the deliberate addition the default was waiting for.
 */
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
            n.status <> 'withdrawn'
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
              and r.visibility = 'public')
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

create trigger communities_emit_created
  after insert on public.communities
  for each row
  execute function public.emit_activity_event('community.created', 'community', 'created_by');

-- ===========================================================================
-- Community impact summary
--
-- The roadmap asks for "43 actions / 719 people reached / 18 replicated
-- initiatives", with the warning that these must stay accompanied by human
-- stories rather than becoming a sterile dashboard. Two things keep them on
-- the right side of that line:
--
--   * they count *impact*, not attention. Actions taken, people reached,
--     initiatives copied, requests answered. There is no member-growth chart,
--     no activity streak and no engagement rate;
--   * they are per-community and never comparative. Nothing in this schema
--     orders communities by any of them, and a test asserts that.
--
-- `security_invoker` means the numbers reflect what the reader may actually
-- see: a member counting community-only stories will see a higher figure than
-- a passer-by. That is a little inconsistent and entirely deliberate — the
-- alternative is a public count that quietly reveals how much private activity
-- a community has.
-- ===========================================================================
create view public.community_impact_summary
with (security_invoker = true) as
select
  c.id as community_id,
  (
    select count(*) from public.impacts i
    where i.community_id = c.id and i.status = 'published' and i.deleted_at is null
  ) as actions,
  (
    select coalesce(sum(b.people_count), 0)
    from public.impacts i
    join public.impact_beneficiaries b on b.impact_id = i.id
    where i.community_id = c.id and i.status = 'published' and i.deleted_at is null
  ) as people_reached,
  (
    select count(*) from public.impact_replications r
    join public.impacts i on i.id = r.source_impact_id
    where i.community_id = c.id and r.status = 'completed'
  ) as replicated_initiatives,
  (
    select count(*) from public.needs n
    where n.community_id = c.id and n.status = 'resolved' and n.deleted_at is null
  ) as needs_resolved,
  (
    select count(*) from public.community_members m
    where m.community_id = c.id and m.state = 'active'
  ) as members
from public.communities c
where c.deleted_at is null;

comment on view public.community_impact_summary is
  'Impact-oriented figures for one community: actions, people reached, '
  'initiatives replicated, requests answered. Never used to rank communities '
  'against each other, and containing no measure of attention or growth.';

grant select on public.community_impact_summary to anon, authenticated;

-- ===========================================================================
-- Invisible Heroes
--
-- "Someone deserves recognition" — about a person who may have no account.
--
-- This table holds a name and an email address belonging to somebody who has
-- not agreed to anything, supplied by a third party. That makes it the most
-- sensitive table in the schema, and it is built accordingly:
--
--   * **nobody can read it but the nominator.** Not other members, not the
--     community, not the person's future friends. There is no policy that
--     widens with time;
--   * **nothing about the nominee is published before they claim and
--     consent.** The recognition row exists with a null recipient, which the
--     Phase 1 read policy already hides from everyone except its author;
--   * **it expires.** An unclaimed nomination holds a stranger's email; after
--     ninety days there is no longer a reason to. Phase 9's retention work
--     will do the deleting, and `expires_at` is what it will read.
--
-- The email is stored in the clear because an invitation has to be sent to it.
-- Hashing it alongside a stored plaintext would be theatre, and the protection
-- that matters is that no client can select this table at all.
-- ===========================================================================
create table public.hero_nominations (
  id uuid primary key default gen_random_uuid(),
  recognition_id uuid not null references public.recognitions (id) on delete cascade,
  nominated_by uuid not null references public.profiles (id) on delete cascade,
  /** What the nominator calls them. Never shown to anyone else before consent. */
  nominee_name text not null,
  nominee_email text not null,
  claimed_by uuid references public.profiles (id) on delete set null,
  claimed_at timestamptz,
  expires_at timestamptz not null default (now() + interval '90 days'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint hero_nominations_name_length
    check (char_length(btrim(nominee_name)) between 2 and 120),
  constraint hero_nominations_email_format
    check (nominee_email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  -- One outstanding nomination per person per nominator: a recognition is a
  -- sentence somebody wrote, not something to send repeatedly.
  unique (nominated_by, nominee_email, recognition_id)
);

create index hero_nominations_email_idx
  on public.hero_nominations (lower(btrim(nominee_email)))
  where claimed_by is null;

create trigger hero_nominations_set_updated_at
  before update on public.hero_nominations
  for each row execute function public.set_updated_at();

alter table public.hero_nominations enable row level security;

create policy "hero_nominations: read as nominator or claimant"
  on public.hero_nominations for select
  to authenticated
  using (
    nominated_by = (select auth.uid())
    or claimed_by = (select auth.uid())
  );

create policy "hero_nominations: nominate as self"
  on public.hero_nominations for insert
  to authenticated
  with check (
    nominated_by = (select auth.uid())
    and exists (
      select 1 from public.recognitions r
      where r.id = hero_nominations.recognition_id
        and r.author_id = (select auth.uid())
        and r.recipient_profile_id is null
    )
  );

-- Withdrawing a nomination is the nominator's to make; claiming is done by the
-- RPC below, which runs as definer. There is no client-facing update path.
create policy "hero_nominations: withdraw own"
  on public.hero_nominations for delete
  to authenticated
  using (nominated_by = (select auth.uid()));

/**
 * Links nominations to the person they were about, once that person arrives.
 *
 * Matching is on the address they signed up with. Deliberately a function
 * rather than a trigger on `auth.users`: this runs when the person is present
 * and authenticated, so nothing about them is written on the strength of a
 * stranger's claim about their email alone.
 *
 * Claiming links, it does not publish. The recognition stays `pending` and
 * lands in the same consent queue as every other recognition, where the person
 * decides. Returns how many were found.
 */
create or replace function public.claim_hero_nominations()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text := lower(btrim((select auth.email())));
  v_count integer := 0;
  v_row record;
begin
  if v_uid is null or v_email is null or v_email = '' then
    return 0;
  end if;

  for v_row in
    select n.id, n.recognition_id, r.author_id
    from public.hero_nominations n
    join public.recognitions r on r.id = n.recognition_id
    where n.claimed_by is null
      and n.expires_at > now()
      and lower(btrim(n.nominee_email)) = v_email
  loop
    -- Somebody nominating their own address is not a recognition; the table
    -- constraint on recognitions would reject it anyway, and skipping keeps
    -- the loop from aborting the whole claim.
    if v_row.author_id = v_uid then
      continue;
    end if;

    update public.hero_nominations
    set claimed_by = v_uid, claimed_at = now()
    where id = v_row.id;

    -- Announce the claim so the recognition column guard lets this through:
    -- normally the recipient may change nothing but their consent.
    perform set_config('app.claiming_nomination', v_row.recognition_id::text, true);

    update public.recognitions
    set recipient_profile_id = v_uid
    where id = v_row.recognition_id
      and recipient_profile_id is null;

    perform set_config('app.claiming_nomination', '', true);

    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

revoke execute on function public.claim_hero_nominations() from public;
grant execute on function public.claim_hero_nominations() to authenticated;

/**
 * Teaches the Phase 3 recognition guard about claiming.
 *
 * That guard refuses any change by the recipient other than consent, which is
 * exactly right and would otherwise block the one write that turns a
 * nomination into a recognition addressed to a real person.
 */
create or replace function public.guard_recognition_columns()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    return new;
  end if;

  -- The claim path, announced by claim_hero_nominations() and limited to
  -- filling in a recipient that was previously absent.
  if coalesce(current_setting('app.claiming_nomination', true), '') = new.id::text
     and old.recipient_profile_id is null
     and new.recipient_profile_id = v_uid
  then
    return new;
  end if;

  if v_uid = new.author_id and new.consent_state is distinct from old.consent_state then
    raise exception 'the author of a recognition cannot consent on the recipient''s behalf'
      using errcode = '42501';
  end if;

  if v_uid = new.recipient_profile_id and v_uid <> new.author_id then
    if new.message is distinct from old.message
       or new.qualities is distinct from old.qualities
       or new.visibility is distinct from old.visibility
       or new.impact_id is distinct from old.impact_id
       or new.need_id is distinct from old.need_id
       or new.status is distinct from old.status
       or new.recipient_profile_id is distinct from old.recipient_profile_id
    then
      raise exception 'the recipient of a recognition may only grant or withdraw consent'
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

/**
 * How many nominations are waiting for the caller.
 *
 * Used by the interface to offer "someone recognised something you did" after
 * sign-in. It answers only about the caller, so it cannot be used to ask
 * whether an arbitrary address has been nominated.
 */
create or replace function public.pending_hero_nominations()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer
  from public.hero_nominations n
  where n.claimed_by is null
    and n.expires_at > now()
    and lower(btrim(n.nominee_email)) = lower(btrim((select auth.email())));
$$;

revoke execute on function public.pending_hero_nominations() from public;
grant execute on function public.pending_hero_nominations() to authenticated;
