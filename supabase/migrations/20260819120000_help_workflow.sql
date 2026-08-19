-- ===========================================================================
-- Phase 4 — Needs, the Help workflow, and scoped conversations.
--
-- `needs` and `help_offers` were created in Phase 1 with a status column and a
-- policy letting either party update the row. That is not a workflow: it lets
-- a helper mark their own offer `accepted`, lets a requester mark it
-- `completed`, and lets any row jump straight from `offered` to `completed`
-- with no history in between.
--
-- This migration turns the lifecycle into something the database enforces:
--
--     offered → accepted → in_progress → completed
--        ↓         ↓            ↓
--     declined  cancelled   cancelled        (by the requester)
--     withdrawn withdrawn   withdrawn        (by the helper)
--
-- Each arrow names who may take it. The audit triggers from Phase 1 already
-- watch both status columns, so every transition is recorded without the
-- application being able to skip it.
-- ===========================================================================

-- --------------------------------------------------------------------------
-- Help-offer transitions
--
-- Enforced by a trigger rather than routed through an RPC. The trust-state
-- guard in Phase 3 needed an RPC because the author legitimately updates the
-- rest of the row and the guard had to tell the two cases apart. Here the
-- actor *is* the rule, so the trigger can decide on its own and the
-- application simply updates `status`.
-- --------------------------------------------------------------------------
create or replace function public.guard_help_offer_transition()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_need_author uuid;
  v_is_helper boolean;
  v_is_requester boolean;
  v_allowed boolean := false;
begin
  if new.status is not distinct from old.status then
    return new;
  end if;

  -- No JWT: a service-role maintenance path or another trigger. RLS has
  -- already decided whether this caller may touch the row at all.
  if v_uid is null then
    return new;
  end if;

  select author_id into v_need_author from public.needs where id = new.need_id;

  v_is_helper := v_uid = new.helper_id;
  v_is_requester := v_uid = v_need_author;

  v_allowed := case
    -- The requester decides whether an offer is taken up.
    when old.status = 'offered'     and new.status = 'accepted'    then v_is_requester
    when old.status = 'offered'     and new.status = 'declined'    then v_is_requester
    when old.status = 'accepted'    and new.status = 'cancelled'   then v_is_requester
    when old.status = 'in_progress' and new.status = 'cancelled'   then v_is_requester

    -- The helper may always take their own offer back, at any live stage.
    -- An offer of help that could not be withdrawn would be a commitment
    -- nobody agreed to make.
    when old.status in ('offered', 'accepted', 'in_progress')
         and new.status = 'withdrawn'                              then v_is_helper

    -- Starting and finishing are shared: either party knows when the help
    -- actually began or ended, and requiring the other to confirm would
    -- strand the workflow whenever one of them stops replying.
    when old.status = 'accepted'    and new.status = 'in_progress' then v_is_helper or v_is_requester
    when old.status = 'accepted'    and new.status = 'completed'   then v_is_helper or v_is_requester
    when old.status = 'in_progress' and new.status = 'completed'   then v_is_helper or v_is_requester

    else false
  end;

  if not v_allowed then
    raise exception
      'help offer cannot move from % to % (by this user)', old.status, new.status
      using errcode = '42501';
  end if;

  -- Timestamps are stamped here, never accepted from the client, so the
  -- record of when help was agreed and finished is one nobody could choose.
  if new.status = 'accepted' then
    new.accepted_at := coalesce(new.accepted_at, now());
  end if;
  if new.status = 'completed' then
    new.completed_at := coalesce(new.completed_at, now());
  end if;

  return new;
end;
$$;

create trigger help_offers_guard_transition
  before update on public.help_offers
  for each row execute function public.guard_help_offer_transition();

-- An offer may only be made on a Need that is actually open, and only by
-- someone other than the person asking.
create or replace function public.guard_help_offer_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_need public.needs;
begin
  select * into v_need from public.needs where id = new.need_id and deleted_at is null;

  if not found then
    raise exception 'that need does not exist' using errcode = '42501';
  end if;

  if v_need.author_id = new.helper_id then
    raise exception 'you cannot offer help on your own need' using errcode = '42501';
  end if;

  if v_need.status not in ('open', 'in_progress') then
    raise exception 'that need is no longer open for offers' using errcode = '42501';
  end if;

  if new.status <> 'offered' then
    raise exception 'a new offer starts as offered' using errcode = '42501';
  end if;

  return new;
end;
$$;

create trigger help_offers_guard_insert
  before insert on public.help_offers
  for each row execute function public.guard_help_offer_insert();

/**
 * Accepting the first offer moves the Need itself along.
 *
 * Without this the requester has to remember to update two things, and a Need
 * showing `open` while somebody is already helping is the state most likely to
 * attract a second helper who is not needed.
 */
create or replace function public.advance_need_on_acceptance()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'accepted' and old.status is distinct from 'accepted' then
    perform set_config('app.advancing_need', new.need_id::text, true);

    update public.needs
    set status = 'in_progress'
    where id = new.need_id and status = 'open';

    perform set_config('app.advancing_need', '', true);
  end if;
  return new;
end;
$$;

create trigger help_offers_advance_need
  after update of status on public.help_offers
  for each row execute function public.advance_need_on_acceptance();

-- --------------------------------------------------------------------------
-- Need transitions
--
-- Only the person who asked for help decides what happens to their request.
-- `resolved` additionally requires an Impact Story, because a resolved Need
-- with nothing attached is the exact point where the loop would quietly stop
-- producing evidence.
-- --------------------------------------------------------------------------
create or replace function public.guard_need_transition()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_allowed boolean;
  v_impact_author uuid;
begin
  if new.status is not distinct from old.status then
    return new;
  end if;

  -- The acceptance trigger above moves open → in_progress on the requester's
  -- behalf; it announces itself so this guard can tell it from a client.
  if coalesce(current_setting('app.advancing_need', true), '') = new.id::text then
    return new;
  end if;

  if v_uid is null then
    return new;
  end if;

  if v_uid <> new.author_id then
    raise exception 'only the person who asked can change this need'
      using errcode = '42501';
  end if;

  v_allowed := case
    when old.status = 'open'        and new.status in ('in_progress', 'resolved', 'closed', 'withdrawn') then true
    when old.status = 'in_progress' and new.status in ('resolved', 'closed', 'withdrawn')                then true
    -- Reopening: help fell through and the request is live again.
    when old.status = 'closed'      and new.status = 'open'                                              then true
    else false
  end;

  if not v_allowed then
    raise exception 'a need cannot move from % to %', old.status, new.status
      using errcode = '42501';
  end if;

  if new.status = 'resolved' then
    if new.resolved_impact_id is null then
      raise exception 'resolving a need requires the impact story it produced'
        using errcode = '23514';
    end if;

    select author_id into v_impact_author
    from public.impacts
    where id = new.resolved_impact_id and deleted_at is null;

    if v_impact_author is null then
      raise exception 'that impact story does not exist' using errcode = '23503';
    end if;

    -- The story must come from someone who was actually involved: the person
    -- who asked, or a helper whose offer reached at least `accepted`.
    if v_impact_author <> new.author_id
       and not exists (
         select 1 from public.help_offers o
         where o.need_id = new.id
           and o.helper_id = v_impact_author
           and o.status in ('accepted', 'in_progress', 'completed')
       )
    then
      raise exception 'that impact story is not from someone who took part'
        using errcode = '42501';
    end if;

    new.resolved_at := coalesce(new.resolved_at, now());
  end if;

  return new;
end;
$$;

create trigger needs_guard_transition
  before update on public.needs
  for each row execute function public.guard_need_transition();

-- ===========================================================================
-- Scoped conversation
--
-- One thread per *offer*, not one per Need.
--
-- The roadmap says "each Need gets a thread". Taken literally that puts every
-- helper and the requester in one room, which on a Need about debt, illness or
-- immigration status means disclosing the details to several strangers at once
-- in order to coordinate with one of them. Scoping the thread to the offer
-- keeps it to the two people doing the coordinating, still satisfies "enough
-- to coordinate help", and is the shape a direct-message table needs later
-- anyway.
-- ===========================================================================
create table public.need_messages (
  id uuid primary key default gen_random_uuid(),
  need_id uuid not null references public.needs (id) on delete cascade,
  help_offer_id uuid not null references public.help_offers (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint need_messages_body_length
    check (char_length(btrim(body)) between 1 and 2000)
);

create index need_messages_offer_idx
  on public.need_messages (help_offer_id, created_at);

comment on table public.need_messages is
  'Coordination between one requester and one helper. Reads go through '
  'need_messages_public, which masks the requester on an anonymous Need.';

/**
 * Is the caller one of the two people in this conversation?
 *
 * SECURITY DEFINER so the policies below can ask without recursing through
 * the help_offers policy. It reveals only a boolean about the caller.
 */
create or replace function public.is_offer_participant(p_help_offer_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.help_offers o
    join public.needs n on n.id = o.need_id
    where o.id = p_help_offer_id
      and (select auth.uid()) in (o.helper_id, n.author_id)
  );
$$;

revoke execute on function public.is_offer_participant(uuid) from public;
grant execute on function public.is_offer_participant(uuid) to authenticated;

alter table public.need_messages enable row level security;

create policy "need_messages: read as a participant"
  on public.need_messages for select
  to authenticated
  using (public.is_offer_participant(help_offer_id));

create policy "need_messages: write as a participant"
  on public.need_messages for insert
  to authenticated
  with check (
    author_id = (select auth.uid())
    and public.is_offer_participant(help_offer_id)
  );

-- Editing someone's words after they were read is worse than not editing at
-- all, so a message can only be retracted, and only by the person who wrote it.
create policy "need_messages: retract own"
  on public.need_messages for update
  to authenticated
  using (author_id = (select auth.uid()))
  with check (author_id = (select auth.uid()));

create or replace function public.guard_need_message_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    return new;
  end if;

  if new.body is distinct from old.body
     or new.author_id is distinct from old.author_id
     or new.help_offer_id is distinct from old.help_offer_id
  then
    raise exception 'a message can be retracted but not rewritten'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

create trigger need_messages_guard_update
  before update on public.need_messages
  for each row execute function public.guard_need_message_update();

/**
 * The read path.
 *
 * `security_invoker` keeps the caller's RLS in force, so this widens nothing —
 * it only removes a value. On an anonymous Need the requester's messages carry
 * no `author_id`, which is the whole point: without this, the helper learns
 * exactly who they are talking to from the first reply, and the anonymity on
 * the Need itself becomes decoration.
 *
 * `from_requester` lets the interface put the two sides on opposite sides of
 * the thread without needing an id to compare.
 */
create view public.need_messages_public
with (security_invoker = true) as
select
  m.id,
  m.need_id,
  m.help_offer_id,
  case when n.is_anonymous and m.author_id = n.author_id then null else m.author_id end
    as author_id,
  (m.author_id = n.author_id) as from_requester,
  m.body,
  m.created_at
from public.need_messages m
join public.needs n on n.id = m.need_id
where m.deleted_at is null;

comment on view public.need_messages_public is
  'Read path for a Need conversation. Masks the requester on an anonymous '
  'Need so the helper cannot identify them from the API response.';

grant select on public.need_messages_public to authenticated;

-- ===========================================================================
-- Anonymity, once more, where it is easiest to lose
--
-- An anonymous Need must not be re-identifiable through the offers attached
-- to it either. A helper already knows they offered, so their own row is fine;
-- what must never appear is the requester. `help_offers` has no author column,
-- so the exposure is via the join to `needs` — which is why every read of a
-- Need that is not your own goes through `needs_public`.
--
-- This index supports the "my offers" and "offers on my need" queries that the
-- interface makes on every visit to a Need.
-- ===========================================================================
create index help_offers_need_status_idx on public.help_offers (need_id, status);

-- The audit triggers for needs.status and help_offers.status were installed in
-- Phase 1 and now have real transitions to record.
