-- ===========================================================================
-- Phase 19 — Background work.
--
-- The first phase that adds infrastructure rather than screens. Four things
-- were happening on the request that should not have been, and one thing was
-- not happening at all.
--
--   * `screenAndQueue()` was awaited inside the publish action: two OpenAI
--     round trips between pressing Publish and the page returning, with no
--     queue and no retry. A slow provider was a slow product; an unreachable
--     one was a person staring at a spinner while their story sat unsaved in a
--     form.
--
--   * Nothing recorded that an email had been attempted. "We sent it" was an
--     assumption, and a bounce was invisible.
--
--   * Email preferences meant "one message per event", which for anybody the
--     product works for is the reason they turn email off.
--
--   * `purge_expired_data()` described itself as "intended to run on a
--     schedule". Nothing scheduled it.
--
--   * And when the model provider was absent or erroring, the AI paths
--     returned empty suggestions that looked exactly like "nothing to
--     suggest". A deployment that had forgotten the key was indistinguishable
--     from one that had chosen not to have one.
-- ===========================================================================

-- ===========================================================================
-- 1. Screening comes off the publish path
--
-- The queue is written by triggers rather than by the application, which is
-- the whole point: a second publish path — an import, a migration, a fix
-- applied by hand — cannot forget to screen. The application's job shrinks to
-- draining the queue.
--
-- What may be screened is unchanged and still the most consequential decision
-- in this pipeline: content about to be visible to strangers, and content
-- somebody reported. Never a private story, never a draft, never a
-- conversation. `src/lib/moderation/scope.ts` argues it at length; the trigger
-- below implements the publication half, and `supabase/tests` asserts that a
-- private story never enqueues.
-- ===========================================================================
create table public.screening_queue (
  id uuid primary key default gen_random_uuid(),
  entity_type public.entity_type not null,
  entity_id uuid not null,
  -- 'publication' or 'report'. Mirrors `ScreeningTrigger`.
  trigger text not null check (trigger in ('publication', 'report')),
  status text not null default 'pending'
    check (status in ('pending', 'screening', 'done', 'failed')),
  attempts smallint not null default 0,
  last_error text,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

-- One outstanding job per thing. Publishing, unpublishing and republishing
-- inside a minute must not produce three screenings of the same paragraph.
create unique index screening_queue_outstanding_idx
  on public.screening_queue (entity_type, entity_id)
  where status in ('pending', 'screening');

create index screening_queue_pending_idx
  on public.screening_queue (created_at)
  where status = 'pending';

alter table public.screening_queue enable row level security;

-- No policy at all. Written by triggers, drained by the service role. A client
-- that could read this could enumerate what is about to be looked at.
comment on table public.screening_queue is
  'Content awaiting a screening pass. Trigger-written, service-role-drained, '
  'client-unreadable. Holds a reference and never the content: the text is '
  'read at screening time under the service role and never stored twice.';

/**
 * Enqueue, or leave the existing job alone.
 *
 * `on conflict do nothing` against the partial unique index is what makes this
 * idempotent. It is called from triggers that fire on every relevant update,
 * so it will be called far more often than it does anything.
 */
create or replace function public.enqueue_screening(
  p_entity_type public.entity_type,
  p_entity_id uuid,
  p_trigger text
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.screening_queue (entity_type, entity_id, trigger)
  values (p_entity_type, p_entity_id, p_trigger)
  on conflict do nothing;
$$;

revoke execute on function public.enqueue_screening(public.entity_type, uuid, text)
  from public, anon, authenticated;

create or replace function public.enqueue_impact_screening()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- The publication rule, and only it: public *and* published. A draft that
  -- says `visibility = 'public'` has not been published to anybody yet.
  if new.visibility = 'public'
     and new.status = 'published'
     and new.deleted_at is null
  then
    perform public.enqueue_screening('impact', new.id, 'publication');
  end if;

  return new;
end;
$$;

create trigger impacts_enqueue_screening
  after insert or update of status, visibility on public.impacts
  for each row execute function public.enqueue_impact_screening();

create or replace function public.enqueue_need_screening()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- A Need has no draft state — it is live the moment it is written — so
  -- visibility alone decides.
  if new.visibility = 'public' and new.status in ('open', 'in_progress') then
    perform public.enqueue_screening('need', new.id, 'publication');
  end if;

  return new;
end;
$$;

create trigger needs_enqueue_screening
  after insert or update of visibility, status on public.needs
  for each row execute function public.enqueue_need_screening();

/**
 * Filing a report enqueues a screening pass too, whatever the visibility.
 *
 * A report means a moderator is going to read the content regardless; a
 * machine pass first means they read fewer things, sooner. This replaces the
 * `screenAndQueue()` call that used to sit in `reportAction` after the RPC —
 * best-effort, awaited, and lost entirely if the request was abandoned.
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

/**
 * Claiming a batch of screening work.
 *
 * Same shape as `claim_email_batch`, for the same reasons: `for update skip
 * locked` so two drains cannot take the same row, and a move to 'screening'
 * inside the reading statement so a worker that dies leaves evidence.
 */
create or replace function public.claim_screening_batch(p_limit int default 20)
returns table (
  id uuid,
  entity_type public.entity_type,
  entity_id uuid,
  trigger text,
  attempts smallint
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  with claimed as (
    select q.id
    from public.screening_queue q
    where q.status = 'pending'
    order by
      -- Reports first. Somebody has already said this needs attention.
      case when q.trigger = 'report' then 0 else 1 end,
      q.created_at
    limit greatest(1, least(p_limit, 100))
    for update skip locked
  )
  update public.screening_queue q
  set status = 'screening', attempts = q.attempts + 1
  from claimed c
  where q.id = c.id
  returning q.id, q.entity_type, q.entity_id, q.trigger, q.attempts;
end;
$$;

revoke execute on function public.claim_screening_batch(int) from public, anon, authenticated;

/**
 * The result of one screening attempt.
 *
 * A failure returns the job to 'pending' for the first few tries. After that
 * it is marked failed and — this is the important half — **a moderation case
 * is opened anyway**. "We could not check this" and "this is fine" are
 * different facts, and only one of them may let content through unread. The
 * asymmetry was already in `screenAndQueue()`; this keeps it when the failure
 * is the queue's rather than the request's.
 */
create or replace function public.mark_screening_result(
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
  v_job public.screening_queue;
begin
  select * into v_job from public.screening_queue where id = p_id;
  if not found then
    return;
  end if;

  if p_ok then
    update public.screening_queue
    set status = 'done', completed_at = now(), last_error = null
    where id = p_id;
    return;
  end if;

  if v_job.attempts >= 5 then
    update public.screening_queue
    set status = 'failed', completed_at = now(), last_error = left(coalesce(p_error, 'unknown'), 500)
    where id = p_id;

    -- Give up towards a person, not towards silence.
    insert into public.moderation_cases (entity_type, entity_id, reported_by, source, reason, signals)
    select v_job.entity_type, v_job.entity_id, null, 'automated', 'other',
           jsonb_build_object('unavailable', 1)
    where not exists (
      select 1 from public.moderation_cases c
      where c.entity_type = v_job.entity_type
        and c.entity_id = v_job.entity_id
        and c.status in ('open', 'reviewing')
    );
  else
    update public.screening_queue
    set status = 'pending', last_error = left(coalesce(p_error, 'unknown'), 500)
    where id = p_id;
  end if;
end;
$$;

revoke execute on function public.mark_screening_result(uuid, boolean, text)
  from public, anon, authenticated;

/** Jobs a worker claimed and never resolved. */
create or replace function public.requeue_stale_screenings()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count int;
begin
  update public.screening_queue
  set status = 'pending'
  where status = 'screening'
    and created_at < now() - interval '10 minutes'
    and attempts < 5;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke execute on function public.requeue_stale_screenings() from public, anon, authenticated;

-- ===========================================================================
-- 2. Delivery records
--
-- `email_outbox` is a queue: it says what is owed and disappears once it is
-- paid. That is the wrong shape for the question "did we actually tell this
-- person, and when" — which somebody will ask, either because a bounce is
-- suspected or because a person says they were never told.
--
-- So the queue keeps its job and an append-only log keeps the other one. One
-- row per attempt, per channel. It carries a notification type and never a
-- word of content, exactly like everything else on this path.
-- ===========================================================================
create table public.notification_deliveries (
  id bigint generated always as identity primary key,
  recipient_id uuid references public.profiles (id) on delete set null,
  notification_id uuid references public.notifications (id) on delete set null,
  notification_type text not null,
  channel text not null check (channel in ('in_app', 'email', 'push')),
  outcome text not null check (outcome in ('sent', 'failed', 'skipped')),
  /** Provider's message id where there is one, so a bounce can be traced. */
  provider_ref text,
  detail text,
  attempted_at timestamptz not null default now()
);

create index notification_deliveries_recipient_idx
  on public.notification_deliveries (recipient_id, attempted_at desc);
create index notification_deliveries_outcome_idx
  on public.notification_deliveries (outcome, attempted_at desc)
  where outcome <> 'sent';

alter table public.notification_deliveries enable row level security;

comment on table public.notification_deliveries is
  'One row per delivery attempt per channel. Append-only. Ids and a type, '
  'never content — the same rule as the notification and the outbox. No RLS '
  'policy: this is an operational record, and who was told what about whom is '
  'not something a client may enumerate.';

create or replace function public.record_delivery(
  p_recipient_id uuid,
  p_notification_id uuid,
  p_notification_type text,
  p_channel text,
  p_outcome text,
  p_provider_ref text default null,
  p_detail text default null
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.notification_deliveries (
    recipient_id, notification_id, notification_type, channel, outcome,
    provider_ref, detail
  )
  values (
    p_recipient_id, p_notification_id, p_notification_type, p_channel, p_outcome,
    p_provider_ref, left(p_detail, 500)
  );
$$;

revoke execute on function public.record_delivery(uuid, uuid, text, text, text, text, text)
  from public, anon, authenticated;

-- ===========================================================================
-- 3. Digests
--
-- "Granular" preferences from Phase 8 meant a channel per type. What they did
-- not mean was a *rate*, so email meant one message per event — which, for
-- anybody the product is actually working for, is the reason they turn email
-- off and then miss the one that mattered.
--
-- Three frequencies, not a slider. 'immediate' for the two things worth
-- interrupting somebody about, 'daily' for everything else, 'off' as a way to
-- keep in-app notifications while stopping mail entirely without hunting
-- through a grid.
-- ===========================================================================
create type public.email_frequency as enum ('immediate', 'daily', 'off');

alter table public.notification_preferences
  add column email_frequency public.email_frequency not null default 'immediate';

comment on column public.notification_preferences.email_frequency is
  'How often, not whether. `email` stays the on/off switch per type; this is '
  'the rate at which the ones that are on are actually sent.';

alter table public.email_outbox
  add column deliver_after timestamptz not null default now(),
  add column digest boolean not null default false;

drop index if exists email_outbox_pending_idx;
create index email_outbox_pending_idx
  on public.email_outbox (deliver_after)
  where status = 'pending';

/**
 * The next digest slot.
 *
 * 08:00 in Europe/Berlin, which is where this product's first community is.
 * Deliberately a fixed hour rather than "24 hours after the first event": a
 * predictable arrival is one somebody can decide to read at breakfast, and an
 * unpredictable one is another interruption with a longer delay attached.
 */
create or replace function public.next_digest_at()
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select (
    case
      when (now() at time zone 'Europe/Berlin')::time < time '08:00'
        then date_trunc('day', now() at time zone 'Europe/Berlin') + interval '8 hours'
      else date_trunc('day', now() at time zone 'Europe/Berlin') + interval '1 day 8 hours'
    end
  ) at time zone 'Europe/Berlin';
$$;

/**
 * Notification writing, now aware of rate and of delivery records.
 *
 * The in-app row is written as before. The email row is queued with a time
 * attached: now for 'immediate', the next slot for 'daily', and not at all for
 * 'off'. Either way an attempt is logged for the in-app channel, so the
 * question "was this person told" has an answer that does not depend on
 * reading their notification list.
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
  v_frequency public.email_frequency;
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

    perform public.record_delivery(
      p_recipient_id, v_notification, p_type, 'in_app', 'sent'
    );
  else
    perform public.record_delivery(
      p_recipient_id, null, p_type, 'in_app', 'skipped', null, 'preference'
    );
  end if;

  if public.wants_notification(p_recipient_id, p_type, 'email') then
    select preferred_locale into v_locale
    from public.profiles where id = p_recipient_id;

    select coalesce(p.email_frequency, 'immediate') into v_frequency
    from public.notification_preferences p
    where p.profile_id = p_recipient_id and p.notification_type = p_type;

    v_frequency := coalesce(v_frequency, 'immediate');

    if v_frequency = 'off' then
      perform public.record_delivery(
        p_recipient_id, v_notification, p_type, 'email', 'skipped', null, 'frequency_off'
      );
    else
      insert into public.email_outbox (
        recipient_id, notification_id, notification_type,
        entity_type, entity_id, locale, payload, deliver_after, digest
      )
      values (
        p_recipient_id, v_notification, p_type,
        p_entity_type, p_entity_id, coalesce(v_locale, 'de'), p_payload,
        case when v_frequency = 'daily' then public.next_digest_at() else now() end,
        v_frequency = 'daily'
      );
    end if;
  else
    perform public.record_delivery(
      p_recipient_id, v_notification, p_type, 'email', 'skipped', null, 'preference'
    );
  end if;
end;
$$;

revoke execute on function public.notify(uuid, text, public.entity_type, uuid, jsonb)
  from public, anon, authenticated;

/**
 * Claiming a batch, now respecting the clock.
 *
 * Digest rows sit until their slot arrives; immediate rows are due when they
 * are written. Ordering by recipient after the due time is what lets a sender
 * group one person's digest into one message without a second query.
 */
-- Dropped rather than replaced: the result shape gains two columns, and
-- PostgreSQL refuses to change the return type of an existing function.
drop function if exists public.claim_email_batch(int);

create or replace function public.claim_email_batch(p_limit int default 50)
returns table (
  id uuid,
  recipient_id uuid,
  notification_type text,
  entity_type public.entity_type,
  entity_id uuid,
  locale public.app_locale,
  payload jsonb,
  attempts smallint,
  digest boolean,
  notification_id uuid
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
      and o.deliver_after <= now()
    order by o.recipient_id, o.created_at
    limit greatest(1, least(p_limit, 200))
    for update skip locked
  )
  update public.email_outbox o
  set status = 'sending', attempts = o.attempts + 1
  from claimed c
  where o.id = c.id
  returning o.id, o.recipient_id, o.notification_type,
            o.entity_type, o.entity_id, o.locale, o.payload, o.attempts,
            o.digest, o.notification_id;
end;
$$;

revoke execute on function public.claim_email_batch(int) from public, anon, authenticated;

/**
 * The result of one attempt, now logged as well as recorded.
 *
 * The outbox row still moves; the difference is that the attempt survives the
 * row. A message that eventually succeeded on the third try leaves three lines
 * here, which is what makes a flaky provider visible before people start
 * saying they never heard from us.
 */
create or replace function public.mark_email_result(
  p_id uuid,
  p_ok boolean,
  p_error text default null,
  p_provider_ref text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.email_outbox;
begin
  select * into v_row from public.email_outbox where id = p_id;
  if not found then
    return;
  end if;

  if p_ok then
    update public.email_outbox
    set status = 'sent', sent_at = now(), last_error = null
    where id = p_id;
  else
    update public.email_outbox
    set status = case when coalesce(v_row.attempts, 0) >= 5 then 'failed' else 'pending' end,
        last_error = left(coalesce(p_error, 'unknown'), 500)
    where id = p_id;
  end if;

  perform public.record_delivery(
    v_row.recipient_id,
    v_row.notification_id,
    v_row.notification_type,
    'email',
    case when p_ok then 'sent' else 'failed' end,
    p_provider_ref,
    p_error
  );
end;
$$;

revoke execute on function public.mark_email_result(uuid, boolean, text, text)
  from public, anon, authenticated;

-- The three-argument form the Phase 16 sender calls. Dropped rather than left
-- to be resolved by overload rules, which is how two subtly different senders
-- end up in production at once.
drop function if exists public.mark_email_result(uuid, boolean, text);

-- ===========================================================================
-- 4. Operational instrumentation
--
-- Every AI path in this product is optional by design: no key means no
-- suggestions and an unscreened-but-queued case. That is the right behaviour
-- and it has one bad property — a deployment that *forgot* the key looks
-- exactly like one that chose not to have one, and nobody finds out until a
-- moderator notices the queue is full of "unavailable".
--
-- This is not `audit_logs`. That table is for trust-sensitive state
-- transitions about people, and filling it with provider timeouts would bury
-- the thing it exists to preserve.
-- ===========================================================================
create table public.service_incidents (
  id bigint generated always as identity primary key,
  service text not null,
  kind text not null,
  detail text,
  context jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now(),
  constraint service_incidents_service_length check (char_length(service) between 2 and 40),
  constraint service_incidents_kind_length check (char_length(kind) between 2 and 40)
);

create index service_incidents_recent_idx
  on public.service_incidents (service, occurred_at desc);

alter table public.service_incidents enable row level security;

create policy "service_incidents: staff read"
  on public.service_incidents for select
  to authenticated
  using (public.is_platform_staff('admin'));

comment on table public.service_incidents is
  'Operational events about third parties: a missing key, a timeout, a refused '
  'request. Never user content and never a user id — an incident is about the '
  'service, not about whoever happened to trigger it.';

create or replace function public.record_service_incident(
  p_service text,
  p_kind text,
  p_detail text default null,
  p_context jsonb default '{}'::jsonb
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.service_incidents (service, kind, detail, context)
  values (p_service, p_kind, left(p_detail, 500), coalesce(p_context, '{}'::jsonb));
$$;

revoke execute on function public.record_service_incident(text, text, text, jsonb)
  from public, anon, authenticated;

/** A rolled-up view for the staff metrics page. Counts, never detail. */
create or replace function public.service_health(p_days int default 7)
returns table (service text, kind text, incidents bigint, last_seen timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select i.service, i.kind, count(*), max(i.occurred_at)
  from public.service_incidents i
  where public.is_platform_staff('admin')
    and i.occurred_at > now() - make_interval(days => greatest(1, least(p_days, 90)))
  group by i.service, i.kind
  order by max(i.occurred_at) desc;
$$;

revoke execute on function public.service_health(int) from public, anon;
grant execute on function public.service_health(int) to authenticated;

-- ===========================================================================
-- 5. The retention sweep runs, and says so
--
-- `purge_expired_data()` has described itself as "intended to run on a
-- schedule" since Phase 9. Nothing scheduled it, so the retention promise in
-- the privacy notice was a promise about a function nobody called.
--
-- The sweep now writes an audit row, which is the difference between a
-- retention policy and a retention claim: somebody can ask when data was last
-- purged and get an answer.
-- ===========================================================================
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
  v_screenings integer;
  v_incidents integer;
  v_deliveries integer;
  v_result jsonb;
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

  with deleted as (
    delete from public.screening_queue
    where status in ('done', 'failed')
      and completed_at < now() - interval '30 days'
    returning 1
  )
  select count(*)::integer into v_screenings from deleted;

  with deleted as (
    delete from public.service_incidents
    where occurred_at < now() - interval '90 days'
    returning 1
  )
  select count(*)::integer into v_incidents from deleted;

  -- A delivery record answers "were we told, and when". A year is long enough
  -- for anybody to ask and short enough that it is not a second history of
  -- somebody's life on the platform.
  with deleted as (
    delete from public.notification_deliveries
    where attempted_at < now() - interval '365 days'
    returning 1
  )
  select count(*)::integer into v_deliveries from deleted;

  v_result := jsonb_build_object(
    'nominations', v_nominations,
    'rate_events', v_rate_events,
    'emails', v_emails,
    'screenings', v_screenings,
    'incidents', v_incidents,
    'deliveries', v_deliveries
  );

  -- The record that turns a retention policy into a retention fact. No actor:
  -- this is the system acting on a schedule, and attributing it to whichever
  -- role happened to invoke it would be a small lie in the one table that
  -- exists so nobody has to take a claim on trust.
  insert into public.audit_logs (event_type, actor_id, entity_type, entity_id, context)
  values ('retention.swept', null, 'system', null, v_result);

  return v_result;
end;
$$;

revoke execute on function public.purge_expired_data() from public, anon, authenticated;

comment on function public.purge_expired_data() is
  'Retention sweep. Service-role only, scheduled with pg_cron where it is '
  'available. Deletes unclaimed hero nominations past their expiry, stale '
  'rate-limit history, resolved outbox and screening rows, old service '
  'incidents and delivery records older than a year — and writes one '
  'audit_logs row saying what it did.';

/**
 * The schedule itself.
 *
 * `pg_cron` is present on Supabase and absent on a bare PostgreSQL, which is
 * what `npm run db:test` runs against. A hard dependency here would mean the
 * policy suites could not run at all, so this is conditional and says so — the
 * behaviour being tested is `purge_expired_data()`, not cron's ability to call
 * it.
 */
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;

    perform cron.unschedule('purge-expired-data')
    where exists (select 1 from cron.job where jobname = 'purge-expired-data');

    -- 03:15 daily. Off-peak, and not on the hour, where every scheduled job in
    -- the world already is.
    perform cron.schedule(
      'purge-expired-data', '15 3 * * *', 'select public.purge_expired_data();'
    );

    raise notice 'purge_expired_data() scheduled daily at 03:15 UTC';
  else
    raise notice 'pg_cron unavailable; purge_expired_data() must be invoked another way';
  end if;
end
$$;
