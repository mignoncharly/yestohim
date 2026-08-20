-- ===========================================================================
-- Phase 16 — Correctness.
--
-- No new capability. Everything here is something a beta participant would
-- hit: a mute that was stored and then ignored, and an email channel that was
-- offered and never delivered.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- Muting, enforced
--
-- `has_muted(uuid)` has existed since Phase 9 and was called from nowhere. The
-- reason it could not be called from everywhere is that it derives the muter
-- from `auth.uid()`, which is right inside a view the reader is querying and
-- wrong inside a trigger, where `auth.uid()` is the *actor* and the person
-- whose preference matters is the recipient.
--
-- So: a two-argument form that names both sides. The one-argument version
-- stays and now delegates, because the feed genuinely does mean "did the
-- reader mute this actor".
--
-- Mutes are not enforced in policy, unlike blocks, and that asymmetry is
-- deliberate. A block is mutual and absolute; a mute is a display preference
-- that must not change what the muter can reach if they go looking. Hiding a
-- muted person's Need behind a policy would mean a request for help vanished
-- because somebody found the requester tiresome last month.
-- ---------------------------------------------------------------------------
create or replace function public.has_muted(p_muter_id uuid, p_muted_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profile_mutes m
    where m.muter_id = p_muter_id and m.muted_id = p_muted_id
  );
$$;

revoke execute on function public.has_muted(uuid, uuid) from public;
grant execute on function public.has_muted(uuid, uuid) to authenticated;

comment on function public.has_muted(uuid, uuid) is
  'Has the first person muted the second? Named on both sides so a trigger can '
  'ask about the recipient rather than about whoever happens to be acting.';

create or replace function public.has_muted(p_other_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.has_muted((select auth.uid()), p_other_id);
$$;

revoke execute on function public.has_muted(uuid) from public;
grant execute on function public.has_muted(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- The feed honours mutes
--
-- One added conjunct. The column list is unchanged, so `create or replace` is
-- enough and nothing downstream needs re-granting.
--
-- The filter reads `e.actor_id` — the real actor — rather than the masked one
-- selected above it. A muted person posting anonymously is still muted, and
-- since a mute is invisible to everybody but its owner, acting on the true
-- actor here leaks nothing to anyone.
-- ---------------------------------------------------------------------------
create or replace view public.activity_feed
with (security_invoker = true) as
select
  e.id                                            as event_id,
  e.event_type,
  e.entity_type,
  e.entity_id,
  e.occurred_at,
  case when e.entity_type = 'need' and n.is_anonymous then null else e.actor_id end
                                                  as actor_id,
  coalesce(i.title, n.title)                      as title,
  coalesce(i.story, n.description, rec.message)   as body,
  coalesce(i.category_id, n.category_id)          as category_id,
  coalesce(i.community_id, n.community_id)        as community_id,
  coalesce(i.city, n.city)                        as city,
  coalesce(i.region, n.region)                    as region,
  coalesce(i.country_code, n.country_code)        as country_code,
  n.urgency                                       as need_urgency,
  n.status                                        as need_status,
  i.trust_state                                   as impact_trust_state,
  rec.recipient_profile_id                        as recognition_recipient_id,
  (
    case when exists (
      select 1 from public.profile_interests pi
      where pi.profile_id = (select auth.uid())
        and pi.category_id = coalesce(i.category_id, n.category_id)
    ) then 3 else 0 end
    + case when lower(coalesce(i.city, n.city)) = lower(p.city) and p.city is not null
           then 2 else 0 end
    + case when lower(coalesce(i.region, n.region)) = lower(p.region) and p.region is not null
           then 1 else 0 end
    + case when coalesce(i.community_id, n.community_id) is not null
             and public.is_community_member(coalesce(i.community_id, n.community_id))
           then 3 else 0 end
    + case when e.entity_type = 'need' and n.status in ('open', 'in_progress')
           then 2 else 0 end
    + case when e.event_type = 'need.resolved' then 2 else 0 end
    + case when e.event_type = 'impact.replicated' then 2 else 0 end
  )                                               as relevance
from public.activity_events e
left join public.impacts i
  on e.entity_type = 'impact' and i.id = e.entity_id and i.deleted_at is null
left join public.needs_public n
  on e.entity_type = 'need' and n.id = e.entity_id
left join public.recognitions rec
  on e.entity_type = 'recognition' and rec.id = e.entity_id and rec.deleted_at is null
left join public.profiles p
  on p.id = (select auth.uid())
where coalesce(i.id, n.id, rec.id) is not null
  and not public.has_muted((select auth.uid()), e.actor_id);

comment on view public.activity_feed is
  'Feed projection. Every displayed and ranked field is joined from the source '
  'under the caller''s RLS, so private content cannot appear even in summary. '
  'Relevance is computed from place, interests and community only — it never '
  'references reactions, views or any other measure of attention. Actors the '
  'reader has muted are dropped, silently and one-way.';

-- ===========================================================================
-- Email delivery
--
-- The preferences screen has offered an email switch since Phase 8, on by
-- default, wired to nothing. This is the missing half.
--
-- An outbox rather than a direct send, for three reasons:
--
--   * `notify()` runs inside the trigger of somebody else's write. A person
--     offering help must not wait on an SMTP round trip, and must certainly
--     not have their offer fail because a mail provider is down.
--   * A row is a record. "We sent it" becomes checkable rather than assumed —
--     Phase 19 turns this into a full per-channel delivery log, and this is
--     the shape it grows from.
--   * Retry is then just "the row is still pending".
--
-- What the outbox does **not** hold is words. Same rule as the notification
-- payload it mirrors, enforced by the same trigger function: ids and a type,
-- never a title, never a name, never a sentence. The subject line is chosen
-- from the type by whatever sends it, so an email arriving on a shared laptop
-- says "Someone offered to help with your request" and nothing more.
-- ===========================================================================
create table public.email_outbox (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  notification_id uuid references public.notifications (id) on delete set null,
  notification_type text not null,
  entity_type public.entity_type,
  entity_id uuid,
  -- Copied at enqueue time. The person's language when the thing happened is
  -- the right one, and reading it later would mean another join inside a Deno
  -- function holding a service-role key — the less that function can reach,
  -- the better.
  locale public.app_locale not null default 'de',
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending'
    check (status in ('pending', 'sending', 'sent', 'failed')),
  attempts smallint not null default 0,
  last_error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

create index email_outbox_pending_idx
  on public.email_outbox (created_at)
  where status = 'pending';

alter table public.email_outbox enable row level security;

-- No policy at all, deliberately. Written by `notify()` (security definer),
-- read by the sender through the service role. A client that could read this
-- could read who is being told what about whom.
comment on table public.email_outbox is
  'Queued emails. Ids and a type, never content — the subject is derived from '
  'notification_type by the sender. No RLS policy: trigger-written, '
  'service-role-read, client-unreadable.';

-- The same payload rule as notifications, on the same grounds.
create trigger email_outbox_guard_payload
  before insert or update on public.email_outbox
  for each row execute function public.guard_notification_payload();

/**
 * Notification writing, with two additions.
 *
 *   1. A muted actor produces nothing. This is the missing enforcement: the
 *      table, the policy and the helper all existed, and no path called them.
 *      `auth.uid()` inside a trigger is the person who acted, so the question
 *      is "has the recipient muted whoever is doing this".
 *   2. When the recipient wants email for this type, a row is queued. The
 *      in-app preference and the email preference are independent — somebody
 *      may want the email and not the badge, or the reverse — so the email is
 *      queued whether or not the in-app row was written.
 */
create or replace function public.notify(
  p_recipient_id uuid,
  p_type text,
  p_entity_type public.entity_type,
  p_entity_id uuid,
  p_payload jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_notification uuid;
  v_locale public.app_locale;
begin
  if p_recipient_id is null then
    return;
  end if;

  -- Muting is one-way and silent: nothing is written, and the actor is never
  -- told that their action landed nowhere.
  if v_actor is not null and public.has_muted(p_recipient_id, v_actor) then
    return;
  end if;

  if public.wants_notification(p_recipient_id, p_type, 'in_app') then
    insert into public.notifications (recipient_id, type, entity_type, entity_id, payload)
    values (p_recipient_id, p_type, p_entity_type, p_entity_id, p_payload)
    returning id into v_notification;
  end if;

  if public.wants_notification(p_recipient_id, p_type, 'email') then
    select preferred_locale into v_locale
    from public.profiles where id = p_recipient_id;

    insert into public.email_outbox (
      recipient_id, notification_id, notification_type,
      entity_type, entity_id, locale, payload
    )
    values (
      p_recipient_id, v_notification, p_type,
      p_entity_type, p_entity_id, coalesce(v_locale, 'de'), p_payload
    );
  end if;
end;
$$;

revoke execute on function public.notify(uuid, text, public.entity_type, uuid, jsonb)
  from public, anon, authenticated;

/**
 * Claiming a batch to send.
 *
 * `for update skip locked` so two senders running at once cannot both take the
 * same row — the failure mode of a naive queue is a duplicate email, which is
 * exactly the thing that makes people turn the channel off.
 *
 * Rows move to 'sending' in the same statement that reads them, so a sender
 * that dies mid-flight leaves evidence rather than a row that looks untouched.
 * `requeue_stale_emails()` is what brings those back.
 */
create or replace function public.claim_email_batch(p_limit int default 50)
returns table (
  id uuid,
  recipient_id uuid,
  notification_type text,
  entity_type public.entity_type,
  entity_id uuid,
  locale public.app_locale,
  payload jsonb,
  attempts smallint
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  with claimed as (
    select o.id
    from public.email_outbox o
    where o.status = 'pending'
    order by o.created_at
    limit greatest(1, least(p_limit, 200))
    for update skip locked
  )
  update public.email_outbox o
  set status = 'sending', attempts = o.attempts + 1
  from claimed c
  where o.id = c.id
  returning o.id, o.recipient_id, o.notification_type,
            o.entity_type, o.entity_id, o.locale, o.payload, o.attempts;
end;
$$;

revoke execute on function public.claim_email_batch(int) from public, anon, authenticated;

/**
 * The result of one attempt.
 *
 * A failure goes back to 'pending' for the first few tries and then stops.
 * Five attempts at a mailbox that does not exist is a bounce; five hundred is
 * a reputation problem for every other email this product sends.
 */
create or replace function public.mark_email_result(
  p_id uuid,
  p_ok boolean,
  p_error text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_attempts smallint;
begin
  select attempts into v_attempts from public.email_outbox where id = p_id;

  if p_ok then
    update public.email_outbox
    set status = 'sent', sent_at = now(), last_error = null
    where id = p_id;
  else
    update public.email_outbox
    set status = case when coalesce(v_attempts, 0) >= 5 then 'failed' else 'pending' end,
        last_error = left(coalesce(p_error, 'unknown'), 500)
    where id = p_id;
  end if;
end;
$$;

revoke execute on function public.mark_email_result(uuid, boolean, text)
  from public, anon, authenticated;

/**
 * Rows a sender claimed and never resolved. Ten minutes is long enough that a
 * slow provider is not mistaken for a crash.
 */
create or replace function public.requeue_stale_emails()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count int;
begin
  update public.email_outbox
  set status = 'pending'
  where status = 'sending'
    and created_at < now() - interval '10 minutes'
    and attempts < 5;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke execute on function public.requeue_stale_emails() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Retention
--
-- A resolved outbox row records that a delivery happened, not what it said,
-- and it stops being useful once nobody could still be asking about it.
--
-- Folded into the existing sweep rather than given its own function: one
-- retention entry point is one thing to schedule and one thing to describe in
-- the privacy notice. Phase 19 is what finally puts it on a timer.
-- ---------------------------------------------------------------------------
create or replace function public.purge_expired_data()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nominations integer;
  v_rate_events integer;
  v_emails integer;
begin
  with deleted as (
    delete from public.hero_nominations
    where claimed_by is null and expires_at < now()
    returning 1
  )
  select count(*)::integer into v_nominations from deleted;

  -- Rate-limit history is operational data with no reason to outlive its
  -- window by more than a wide margin.
  with deleted as (
    delete from public.rate_events where occurred_at < now() - interval '7 days'
    returning 1
  )
  select count(*)::integer into v_rate_events from deleted;

  with deleted as (
    delete from public.email_outbox
    where status in ('sent', 'failed')
      and created_at < now() - interval '90 days'
    returning 1
  )
  select count(*)::integer into v_emails from deleted;

  return jsonb_build_object(
    'nominations', v_nominations,
    'rate_events', v_rate_events,
    'emails', v_emails
  );
end;
$$;

revoke execute on function public.purge_expired_data() from public, anon, authenticated;

comment on function public.purge_expired_data() is
  'Retention sweep. Service-role only, intended to run on a schedule. Deletes '
  'unclaimed hero nominations past their expiry — a stranger''s name and email '
  'held on a third party''s say-so — stale rate-limit history, and resolved '
  'outbox rows older than ninety days.';
