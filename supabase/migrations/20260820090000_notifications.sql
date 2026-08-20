-- ===========================================================================
-- Phase 8 — Notifications.
--
-- A notification is the one piece of this product that appears somewhere the
-- product does not control: a lock screen, a notification shade, an email
-- subject line read over somebody's shoulder. Everything here follows from
-- that.
--
--   * **The payload carries ids and counters, never words.** Phase 1 wrote
--     that rule as a comment on the column. This migration makes it a trigger,
--     because a rule that lives only in a comment is a rule that gets broken by
--     the first person in a hurry.
--
--   * **An anonymous requester stays anonymous.** "Somebody offered to help
--     with your request" is the whole message. Not who asked, and — on the
--     notification that goes *to* a helper — not who they are helping.
--
--   * **Preferences are checked before the row is written**, not before it is
--     displayed. An unwanted notification that exists is still a row somebody
--     did not ask for, and still something a later feature might surface.
-- ===========================================================================

-- --------------------------------------------------------------------------
-- The vocabulary
--
-- Text rather than an enum: notification types are presentation, and adding
-- one should not require a migration in lockstep with a deployment. The
-- constraint keeps them well-formed, and `src/lib/validation/notification.ts`
-- mirrors the list for the preferences UI.
-- --------------------------------------------------------------------------
create table public.notification_preferences (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  notification_type text not null,
  in_app boolean not null default true,
  email boolean not null default true,
  -- Off until there is a service worker subscription to send to, and even then
  -- it is the channel most likely to appear on a locked phone.
  push boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (profile_id, notification_type),
  constraint notification_preferences_type_format
    check (notification_type ~ '^[a-z_]+\.[a-z_]+$')
);

alter table public.notification_preferences enable row level security;

create policy "notification_preferences: manage own"
  on public.notification_preferences for all
  to authenticated
  using (profile_id = (select auth.uid()))
  with check (profile_id = (select auth.uid()));

/**
 * Does this person want this, on this channel?
 *
 * Absent preferences mean the defaults, so a new account is not silent and a
 * new notification type does not need a backfill before it can be delivered.
 */
create or replace function public.wants_notification(
  p_profile_id uuid,
  p_type text,
  p_channel text default 'in_app'
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (
      select case p_channel
        when 'in_app' then p.in_app
        when 'email' then p.email
        when 'push' then p.push
        else false
      end
      from public.notification_preferences p
      where p.profile_id = p_profile_id and p.notification_type = p_type
    ),
    -- Defaults, matching the column defaults above.
    case p_channel when 'push' then false else true end
  );
$$;

revoke execute on function public.wants_notification(uuid, text, text) from public;
grant execute on function public.wants_notification(uuid, text, text) to authenticated;

-- ===========================================================================
-- The payload guard
--
-- Phase 1's comment said "ids and non-sensitive counters only". This enforces
-- it: no string value longer than a short label, and none of the keys somebody
-- would reach for when they wanted to put a name or a sentence in.
--
-- The length limit is the important half. It is not that `title` is a
-- forbidden word; it is that no free text at all should survive into a place
-- the product cannot see.
-- ===========================================================================
create or replace function public.guard_notification_payload()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_key text;
  v_value jsonb;
begin
  for v_key, v_value in select * from jsonb_each(new.payload) loop
    if v_key in ('title', 'body', 'message', 'story', 'description', 'name',
                 'display_name', 'email', 'excerpt', 'text')
    then
      raise exception
        'notification payloads carry ids and counters, not content (got "%")', v_key
        using errcode = '23514';
    end if;

    if jsonb_typeof(v_value) = 'string' and length(v_value #>> '{}') > 64 then
      raise exception
        'notification payload "%" looks like free text; payloads must not carry content', v_key
        using errcode = '23514';
    end if;
  end loop;

  return new;
end;
$$;

create trigger notifications_guard_payload
  before insert or update on public.notifications
  for each row execute function public.guard_notification_payload();

/**
 * The one way a notification gets written.
 *
 * Checks the recipient's preference, refuses to notify somebody about their
 * own action, and is the only path that holds the payload rule. Triggers call
 * this; nothing else can, because `notifications` has no insert policy at all.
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
begin
  if p_recipient_id is null then
    return;
  end if;

  if not public.wants_notification(p_recipient_id, p_type, 'in_app') then
    return;
  end if;

  insert into public.notifications (recipient_id, type, entity_type, entity_id, payload)
  values (p_recipient_id, p_type, p_entity_type, p_entity_id, p_payload);
end;
$$;

revoke execute on function public.notify(uuid, text, public.entity_type, uuid, jsonb)
  from public, anon, authenticated;

-- ===========================================================================
-- The six types
-- ===========================================================================

/**
 * Someone offered help.
 *
 * Goes to the person who asked. The payload names the offer, not the helper's
 * profile — the recipient can open it and see who, in a context where the rest
 * of the request is on screen too.
 */
create or replace function public.notify_help_offered()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_author uuid;
begin
  select author_id into v_author from public.needs where id = new.need_id;
  perform public.notify(v_author, 'help.offered', 'help_offer', new.id,
                        jsonb_build_object('need_id', new.need_id));
  return new;
end;
$$;

create trigger help_offers_notify_offered
  after insert on public.help_offers
  for each row execute function public.notify_help_offered();

/**
 * Your help was accepted.
 *
 * Goes to the helper. Deliberately carries only the offer id: on an anonymous
 * request, the requester's identity is not the helper's to receive in a push
 * payload, and the conversation is where that relationship belongs.
 */
create or replace function public.notify_help_accepted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'accepted' and old.status is distinct from 'accepted' then
    perform public.notify(new.helper_id, 'help.accepted', 'help_offer', new.id,
                          jsonb_build_object('need_id', new.need_id));
  end if;
  return new;
end;
$$;

create trigger help_offers_notify_accepted
  after update of status on public.help_offers
  for each row execute function public.notify_help_accepted();

/**
 * Someone recognised your impact.
 *
 * Sent on creation, before consent, because the recipient is the one who has
 * to decide — a consent request nobody is told about is not a consent request.
 * The payload carries no words; the recognition itself is behind a sign-in.
 */
create or replace function public.notify_recognition()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.recipient_profile_id is not null
     and new.recipient_profile_id is distinct from new.author_id
  then
    perform public.notify(new.recipient_profile_id, 'recognition.received',
                          'recognition', new.id, '{}'::jsonb);
  end if;
  return new;
end;
$$;

create trigger recognitions_notify_created
  after insert on public.recognitions
  for each row execute function public.notify_recognition();

-- Claiming an Invisible Hero nomination fills in the recipient afterwards, so
-- the same notification has to be able to fire on that update.
create or replace function public.notify_recognition_claimed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.recipient_profile_id is null and new.recipient_profile_id is not null then
    perform public.notify(new.recipient_profile_id, 'recognition.received',
                          'recognition', new.id, '{}'::jsonb);
  end if;
  return new;
end;
$$;

create trigger recognitions_notify_claimed
  after update of recipient_profile_id on public.recognitions
  for each row execute function public.notify_recognition_claimed();

/** Your initiative was replicated. Goes to the author of the source story. */
create or replace function public.notify_replication()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_author uuid;
begin
  if new.status = 'completed' and (tg_op = 'INSERT' or old.status is distinct from 'completed')
  then
    select author_id into v_author from public.impacts where id = new.source_impact_id;
    if v_author is distinct from new.declared_by then
      perform public.notify(v_author, 'impact.replicated', 'impact', new.source_impact_id,
                            jsonb_build_object('replica_id', new.replica_impact_id));
    end if;
  end if;
  return new;
end;
$$;

create trigger impact_replications_notify_insert
  after insert on public.impact_replications
  for each row execute function public.notify_replication();

create trigger impact_replications_notify_update
  after update of status on public.impact_replications
  for each row execute function public.notify_replication();

/** Someone joined your community. Goes to its moderators. */
create or replace function public.notify_community_join()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_moderator record;
begin
  if new.state <> 'active' or (tg_op = 'UPDATE' and old.state = 'active') then
    return new;
  end if;

  for v_moderator in
    select m.profile_id from public.community_members m
    where m.community_id = new.community_id
      and m.state = 'active'
      and m.role in ('moderator', 'admin')
      and m.profile_id <> new.profile_id
  loop
    perform public.notify(v_moderator.profile_id, 'community.joined', 'community',
                          new.community_id, '{}'::jsonb);
  end loop;

  return new;
end;
$$;

create trigger community_members_notify_join
  after insert or update of state on public.community_members
  for each row execute function public.notify_community_join();

/**
 * A relevant request appeared near you.
 *
 * The only fan-out notification in the product, and the one most able to
 * become spam, so it is the most tightly bounded:
 *
 *   * same city only, never region-wide;
 *   * only people who declared an interest in that impact area — the point is
 *     relevance, not reach;
 *   * never the person who asked;
 *   * capped, so one request cannot notify a whole city.
 *
 * The payload carries the need id and nothing else. On an anonymous request
 * the requester is not identifiable from the notification, from its payload,
 * or from the page it links to.
 */
create or replace function public.notify_nearby_need()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_person record;
begin
  if new.visibility <> 'public' or new.city is null or new.category_id is null then
    return new;
  end if;

  for v_person in
    select p.id
    from public.profiles p
    join public.profile_interests pi
      on pi.profile_id = p.id and pi.category_id = new.category_id
    where p.id <> new.author_id
      and p.status = 'active'
      and p.deleted_at is null
      and lower(p.city) = lower(new.city)
    limit 200
  loop
    perform public.notify(v_person.id, 'need.nearby', 'need', new.id, '{}'::jsonb);
  end loop;

  return new;
end;
$$;

create trigger needs_notify_nearby
  after insert on public.needs
  for each row execute function public.notify_nearby_need();

-- ===========================================================================
-- Reading them
-- ===========================================================================
create index notifications_unread_idx
  on public.notifications (recipient_id, created_at desc)
  where read_at is null;

/** Marks everything read in one statement rather than one round trip per row. */
create or replace function public.mark_notifications_read()
returns integer
language sql
security invoker
set search_path = ''
as $$
  with updated as (
    update public.notifications
    set read_at = now()
    where recipient_id = (select auth.uid()) and read_at is null
    returning 1
  )
  select count(*)::integer from updated;
$$;

grant execute on function public.mark_notifications_read() to authenticated;
