-- ===========================================================================
-- Background work.
--
-- Two claims are worth checking here and one of them is a privacy claim.
--
-- The privacy claim: **the screening queue must never hold a reference to
-- something that may not be screened.** The queue is what a worker reads with
-- the service role and sends to a third party, so a private story reaching it
-- is a disclosure waiting for a cron job. `src/lib/moderation/scope.ts` argues
-- the rule at length; this is where the trigger that implements half of it is
-- held to it.
--
-- The operational claim: nothing on this path may block a person. Publishing
-- enqueues and returns; a provider that never answers leaves content published
-- and a case opened for a human, never an unpublished story.
-- ===========================================================================

grant usage on schema public, auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
grant execute on function auth.email() to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
grant execute on all functions in schema public to anon, authenticated;
revoke execute on function public.record_audit_event(text, text, uuid, text, text, jsonb)
  from anon, authenticated;
revoke execute on function public.notify(uuid, text, public.entity_type, uuid, jsonb)
  from anon, authenticated;
revoke execute on function public.enqueue_screening(public.entity_type, uuid, text)
  from anon, authenticated;
revoke execute on function public.claim_screening_batch(int) from anon, authenticated;
revoke execute on function public.mark_screening_result(uuid, boolean, text)
  from anon, authenticated;
revoke execute on function public.record_service_incident(text, text, text, jsonb)
  from anon, authenticated;
revoke execute on function public.record_delivery(uuid, uuid, text, text, text, text, text)
  from anon, authenticated;
revoke execute on function public.purge_expired_data() from anon, authenticated;
revoke insert, update, delete on public.activity_events from anon, authenticated;

\set author 'd0000000-0000-4000-8000-000000000001'
\set helper 'd0000000-0000-4000-8000-000000000002'

insert into auth.users (id, email, raw_user_meta_data) values
  (:'author', 'author-b@example.com', '{"display_name":"Anna"}'),
  (:'helper', 'helper-b@example.com', '{"display_name":"Hans"}');

update public.profiles set age_confirmed_at = now() where age_confirmed_at is null;
update public.profiles set city = 'Mainz' where id in (:'author', :'helper');

reset role;
delete from public.screening_queue;

-- ---------------------------------------------------------------------------
-- What reaches the queue
-- ---------------------------------------------------------------------------
set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  'd0000000-0000-4000-8000-000000000001', true); end $$;

-- A draft. Written, not published — nobody has seen it.
insert into public.impacts (id, author_id, title, story, visibility, status)
values ('d1000000-0000-4000-8000-000000000001', :'author',
        'Ein Entwurf', 'Noch nicht fertig und noch nicht veröffentlicht.',
        'public', 'draft');

-- A private story. Published, and to nobody.
insert into public.impacts (id, author_id, title, story, visibility, status)
values ('d1000000-0000-4000-8000-000000000002', :'author',
        'Etwas sehr Privates', 'Über meinen Aufenthaltstitel, und das geht niemanden etwas an.',
        'private', 'published');

-- A community-only story. Published, and to a few people who already know.
-- It needs a community: the schema refuses `visibility = community` without
-- one, which is a good constraint and a small hoop here.
insert into public.communities (id, slug, name, created_by, city)
values ('d3000000-0000-4000-8000-000000000001', 'nachbarn-b', 'Nachbarn', :'author', 'Mainz');

-- The founder is made an admin by a trigger; inserting the row here is both
-- unnecessary and refused by the membership policy.

insert into public.impacts (id, author_id, title, story, visibility, status, community_id)
values ('d1000000-0000-4000-8000-000000000003', :'author',
        'Nur für die Gruppe', 'Etwas, das nur die Gemeinschaft lesen soll.',
        'community', 'published', 'd3000000-0000-4000-8000-000000000001');

-- And one that is about to be visible to strangers.
insert into public.impacts (id, author_id, title, story, visibility, status)
values ('d1000000-0000-4000-8000-000000000004', :'author',
        'Öffentlich', 'Wir haben drei Familien bei der Anmeldung begleitet.',
        'public', 'published');

reset role;

select 'a draft is never queued for screening' as check,
       (select count(*) = 0 from public.screening_queue
        where entity_id = 'd1000000-0000-4000-8000-000000000001') as passed;

select 'a private story is never sent to a third party' as check,
       (select count(*) = 0 from public.screening_queue
        where entity_id = 'd1000000-0000-4000-8000-000000000002') as passed;

select 'nor is a community-only one' as check,
       (select count(*) = 0 from public.screening_queue
        where entity_id = 'd1000000-0000-4000-8000-000000000003') as passed;

select 'a public, published story is' as check,
       (select count(*) = 1 from public.screening_queue
        where entity_id = 'd1000000-0000-4000-8000-000000000004'
          and trigger = 'publication') as passed;

-- The queue holds a reference and never the words. A second copy of somebody's
-- story in a table with no policy would be the disclosure this design exists
-- to avoid.
select 'the queue holds a reference and not the content' as check,
       (select count(*) = 0
        from information_schema.columns
        where table_schema = 'public' and table_name = 'screening_queue'
          and column_name in ('title', 'body', 'story', 'description', 'content')) as passed;

-- Publishing, unpublishing and republishing inside a minute is one job.
set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  'd0000000-0000-4000-8000-000000000001', true); end $$;

update public.impacts set status = 'draft'
where id = 'd1000000-0000-4000-8000-000000000004';
update public.impacts set status = 'published'
where id = 'd1000000-0000-4000-8000-000000000004';

reset role;

select 'republishing does not queue the same paragraph twice' as check,
       (select count(*) = 1 from public.screening_queue
        where entity_id = 'd1000000-0000-4000-8000-000000000004') as passed;

-- A report queues whatever it is about, at any visibility: a moderator is
-- going to read it regardless, and a machine pass first means they read fewer
-- things sooner.
set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  'd0000000-0000-4000-8000-000000000002', true); end $$;

select 'reporting something opens a case' as check,
       public.file_report('impact', 'd1000000-0000-4000-8000-000000000002', 'scam', null)
         is not null as passed;

reset role;

select 'and queues it for screening even though it is private' as check,
       (select count(*) = 1 from public.screening_queue
        where entity_id = 'd1000000-0000-4000-8000-000000000002'
          and trigger = 'report') as passed;

-- ---------------------------------------------------------------------------
-- Nobody but the sender touches the queue
-- ---------------------------------------------------------------------------
set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  'd0000000-0000-4000-8000-000000000001', true); end $$;

select 'the queue is invisible to a client' as check,
       (select count(*) = 0 from public.screening_queue) as passed;

do $$
begin
  begin
    perform public.claim_screening_batch(10);
    raise exception 'FAILED: a client claimed screening work';
  exception
    when insufficient_privilege then
      raise notice 'PASS: only the service role drains the screening queue';
  end;
end
$$;

-- ---------------------------------------------------------------------------
-- Giving up towards a person, never towards silence
-- ---------------------------------------------------------------------------
reset role;

do $$
declare
  v_id uuid;
begin
  select id into v_id from public.screening_queue
  where entity_id = 'd1000000-0000-4000-8000-000000000004';

  -- Five failed attempts.
  for i in 1..5 loop
    update public.screening_queue set attempts = i where id = v_id;
    perform public.mark_screening_result(v_id, false, 'provider 503');
  end loop;
end
$$;

select 'a job that keeps failing is marked failed rather than retried forever' as check,
       (select status = 'failed' from public.screening_queue
        where entity_id = 'd1000000-0000-4000-8000-000000000004') as passed;

-- The important half. "We could not check this" and "this is fine" are
-- different facts, and only one of them may let content through unread.
select 'and a human is asked to look anyway' as check,
       (select count(*) = 1 from public.moderation_cases
        where entity_id = 'd1000000-0000-4000-8000-000000000004'
          and source = 'automated') as passed;

-- ---------------------------------------------------------------------------
-- Delivery records
-- ---------------------------------------------------------------------------
reset role;
delete from public.notification_deliveries;
delete from public.email_outbox;

set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  'd0000000-0000-4000-8000-000000000001', true); end $$;

insert into public.needs (id, author_id, title, description, visibility, city, category_id)
values ('d2000000-0000-4000-8000-000000000001', :'author',
        'Begleitung zu einem Termin',
        'Zwei Seiten Formular und ich möchte nicht alleine hin.',
        'public', 'Mainz',
        (select id from public.impact_categories where slug = 'education'));

do $$ begin perform set_config('request.jwt.claim.sub',
  'd0000000-0000-4000-8000-000000000002', true); end $$;

insert into public.help_offers (need_id, helper_id, message)
values ('d2000000-0000-4000-8000-000000000001', :'helper', 'Ich komme gerne mit.');

reset role;

select 'an in-app notification is recorded as delivered' as check,
       (select count(*) = 1 from public.notification_deliveries
        where recipient_id = :'author' and channel = 'in_app' and outcome = 'sent') as passed;

select 'and the email attempt is recorded when it resolves, not before' as check,
       (select count(*) = 0 from public.notification_deliveries
        where recipient_id = :'author' and channel = 'email') as passed;

do $$
declare
  v_id uuid;
begin
  -- psql does not interpolate :variables inside a dollar-quoted block, so the
  -- id is written out here.
  select id into v_id from public.email_outbox
  where recipient_id = 'd0000000-0000-4000-8000-000000000001' limit 1;
  perform public.mark_email_result(v_id, false, 'provider 503');
  perform public.mark_email_result(v_id, true, null, 'msg_abc123');
end
$$;

select 'a failed attempt and a successful one both leave a line' as check,
       (select count(*) = 2 from public.notification_deliveries
        where recipient_id = :'author' and channel = 'email') as passed;

select 'and the provider reference survives, so a bounce can be traced' as check,
       (select count(*) = 1 from public.notification_deliveries
        where provider_ref = 'msg_abc123') as passed;

select 'a delivery record carries no content' as check,
       (select count(*) = 0
        from information_schema.columns
        where table_schema = 'public' and table_name = 'notification_deliveries'
          and column_name in ('subject', 'body', 'title', 'message')) as passed;

set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  'd0000000-0000-4000-8000-000000000001', true); end $$;

select 'delivery records are not readable by the person they are about' as check,
       (select count(*) = 0 from public.notification_deliveries) as passed;

-- ---------------------------------------------------------------------------
-- Digests
-- ---------------------------------------------------------------------------
reset role;
delete from public.email_outbox;

insert into public.notification_preferences
  (profile_id, notification_type, in_app, email, email_frequency)
values (:'author', 'help.offered', true, true, 'daily')
on conflict (profile_id, notification_type) do update
set email_frequency = 'daily';

set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  'd0000000-0000-4000-8000-000000000001', true); end $$;

insert into public.needs (id, author_id, title, description, visibility, city)
values ('d2000000-0000-4000-8000-000000000002', :'author',
        'Noch eine Anfrage', 'Etwas anderes, an einem anderen Tag.', 'public', 'Mainz');

do $$ begin perform set_config('request.jwt.claim.sub',
  'd0000000-0000-4000-8000-000000000002', true); end $$;

insert into public.help_offers (need_id, helper_id, message)
values ('d2000000-0000-4000-8000-000000000002', :'helper', 'Auch hier gerne.');

reset role;

select 'a daily preference queues the email for later, not now' as check,
       (select digest and deliver_after > now() from public.email_outbox
        where recipient_id = :'author' limit 1) as passed;

select 'and a sender draining now does not pick it up' as check,
       (select count(*) = 0 from public.claim_email_batch(50)) as passed;

-- Turning email off entirely stops the queue and says why, rather than
-- leaving somebody unsure whether anything was attempted.
update public.notification_preferences set email_frequency = 'off'
where profile_id = :'author' and notification_type = 'help.offered';

delete from public.email_outbox;
delete from public.notification_deliveries;

set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  'd0000000-0000-4000-8000-000000000001', true); end $$;

insert into public.needs (id, author_id, title, description, visibility, city)
values ('d2000000-0000-4000-8000-000000000003', :'author',
        'Eine dritte Anfrage', 'Und noch etwas.', 'public', 'Mainz');

do $$ begin perform set_config('request.jwt.claim.sub',
  'd0000000-0000-4000-8000-000000000002', true); end $$;

insert into public.help_offers (need_id, helper_id, message)
values ('d2000000-0000-4000-8000-000000000003', :'helper', 'Ja.');

reset role;

select 'frequency off queues nothing' as check,
       (select count(*) = 0 from public.email_outbox where recipient_id = :'author') as passed;

select 'and records that it was skipped, with the reason' as check,
       (select count(*) = 1 from public.notification_deliveries
        where recipient_id = :'author' and channel = 'email'
          and outcome = 'skipped' and detail = 'frequency_off') as passed;

-- ---------------------------------------------------------------------------
-- Service incidents
-- ---------------------------------------------------------------------------
reset role;

select 'an incident can be recorded' as check,
       public.record_service_incident('openai', 'missing_key', 'screening skipped') is null
         as passed;

select 'and it carries no user id at all' as check,
       (select count(*) = 0
        from information_schema.columns
        where table_schema = 'public' and table_name = 'service_incidents'
          and column_name in ('profile_id', 'actor_id', 'user_id', 'recipient_id')) as passed;

set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  'd0000000-0000-4000-8000-000000000001', true); end $$;

select 'an ordinary account cannot read the incident log' as check,
       (select count(*) = 0 from public.service_incidents) as passed;

do $$
begin
  begin
    perform public.record_service_incident('openai', 'forged');
    raise exception 'FAILED: a client wrote an incident';
  exception
    when insufficient_privilege then
      raise notice 'PASS: incidents are written by the server only';
  end;
end
$$;

-- ---------------------------------------------------------------------------
-- The retention sweep says it ran
-- ---------------------------------------------------------------------------
reset role;

delete from public.audit_logs where event_type = 'retention.swept';

select 'the sweep returns what it deleted' as check,
       (public.purge_expired_data() ? 'deliveries') as passed;

-- The difference between a retention policy and a retention claim: somebody
-- can ask when data was last purged and get an answer.
select 'and leaves an audit record that it happened' as check,
       (select count(*) = 1 from public.audit_logs
        where event_type = 'retention.swept') as passed;

select 'attributed to nobody, because a schedule is not a person' as check,
       (select actor_id is null from public.audit_logs
        where event_type = 'retention.swept' limit 1) as passed;

reset role;
