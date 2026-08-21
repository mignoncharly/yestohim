-- ===========================================================================
-- The screening scope, extended.
--
-- Phase 20 added three public free-text surfaces that nothing had ever read:
-- community names and descriptions, profile bios, and recognitions.
--
-- The reason each of these needs a test rather than a code review is that the
-- rule they implement is the most consequential decision in the moderation
-- pipeline, and it is a rule about **what leaves this system**. Getting it
-- wrong in the permissive direction is not a bug — it is sending somebody's
-- private sentence about their immigration status to a third party.
--
-- So most of what follows is about what must *not* be queued.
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
revoke insert, update, delete on public.activity_events from anon, authenticated;

\set writer  'e0000000-0000-4000-8000-000000000001'
\set subject 'e0000000-0000-4000-8000-000000000002'
\set quiet   'e0000000-0000-4000-8000-000000000003'

insert into auth.users (id, email, raw_user_meta_data) values
  (:'writer',  'writer-sc@example.com',  '{"display_name":"Wera"}'),
  (:'subject', 'subject-sc@example.com', '{"display_name":"Sami"}'),
  (:'quiet',   'quiet-sc@example.com',   '{"display_name":"Quinn"}');

update public.profiles set age_confirmed_at = now() where age_confirmed_at is null;

reset role;
delete from public.screening_queue;

-- ---------------------------------------------------------------------------
-- Communities
-- ---------------------------------------------------------------------------
set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  'e0000000-0000-4000-8000-000000000001', true); end $$;

insert into public.communities (id, slug, name, description, created_by, visibility, city)
values ('e1000000-0000-4000-8000-000000000001', 'offene-gruppe',
        'Offene Gruppe', 'Eine Beschreibung, die jeder lesen kann.',
        :'writer', 'public', 'Mainz');

insert into public.communities (id, slug, name, description, created_by, visibility, city)
values ('e1000000-0000-4000-8000-000000000002', 'stille-gruppe',
        'Stille Gruppe', 'Eine Beschreibung, die nur Mitglieder lesen.',
        :'writer', 'private', 'Mainz');

reset role;

select 'a public community is queued for screening' as check,
       (select count(*) = 1 from public.screening_queue
        where entity_type = 'community'
          and entity_id = 'e1000000-0000-4000-8000-000000000001') as passed;

select 'a private one is not sent to a third party' as check,
       (select count(*) = 0 from public.screening_queue
        where entity_id = 'e1000000-0000-4000-8000-000000000002') as passed;

-- Editing the description re-queues it. A community renamed after it was
-- approved is a community nobody has read.
reset role;
update public.screening_queue set status = 'done', completed_at = now()
where entity_id = 'e1000000-0000-4000-8000-000000000001';

set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  'e0000000-0000-4000-8000-000000000001', true); end $$;

update public.communities
set description = 'Eine völlig andere Beschreibung, nach der Freigabe geändert.'
where id = 'e1000000-0000-4000-8000-000000000001';

reset role;

select 'editing the description queues it again' as check,
       (select count(*) = 1 from public.screening_queue
        where entity_id = 'e1000000-0000-4000-8000-000000000001'
          and status = 'pending') as passed;

-- ---------------------------------------------------------------------------
-- Profile bios
-- ---------------------------------------------------------------------------
set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  'e0000000-0000-4000-8000-000000000001', true); end $$;

update public.profiles
set mission = 'Ich helfe Familien bei der Anmeldung in der Kita.',
    visibility = 'public',
    is_discoverable = true
where id = :'writer';

do $$ begin perform set_config('request.jwt.claim.sub',
  'e0000000-0000-4000-8000-000000000003', true); end $$;

-- A profile that has opted out of being found is not a public surface, and its
-- owner's own sentence about themselves is not something to hand to a third
-- party because they once wrote it.
update public.profiles
set mission = 'Etwas, das ich lieber für mich behalte.',
    visibility = 'public',
    is_discoverable = false
where id = :'quiet';

reset role;

select 'a public, discoverable bio is queued' as check,
       (select count(*) = 1 from public.screening_queue
        where entity_type = 'profile' and entity_id = :'writer') as passed;

select 'a bio on a profile nobody can find is not' as check,
       (select count(*) = 0 from public.screening_queue
        where entity_id = :'quiet') as passed;

-- The display name is not content. A classifier asked to judge a name produces
-- exactly the false positives that make a moderation queue unreadable, and
-- there is no rule this product could act on if it flagged one.
reset role;
update public.screening_queue set status = 'done', completed_at = now()
where entity_type = 'profile';

set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  'e0000000-0000-4000-8000-000000000001', true); end $$;

update public.profiles set display_name = 'Wera M.' where id = :'writer';

reset role;

select 'changing only a display name queues nothing' as check,
       (select count(*) = 0 from public.screening_queue
        where entity_type = 'profile' and status = 'pending') as passed;

-- ---------------------------------------------------------------------------
-- Recognitions
--
-- The surface with the strongest case for being read, because a recognition is
-- the one thing here that one person publishes *about another*.
-- ---------------------------------------------------------------------------
reset role;
delete from public.screening_queue;

set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  'e0000000-0000-4000-8000-000000000001', true); end $$;

insert into public.recognitions
  (id, author_id, recipient_profile_id, message, visibility, status, consent_state)
values ('e2000000-0000-4000-8000-000000000001', :'writer', :'subject',
        'Sami hat mir bei jedem Formular geholfen und nie darüber gesprochen.',
        'public', 'published', 'pending');

reset role;

-- The important one. A pending recognition is invisible to everybody
-- *including the person it names*; sending it to a third party before they
-- agreed would be worse than not screening it at all.
select 'a recognition awaiting consent is never sent anywhere' as check,
       (select count(*) = 0 from public.screening_queue
        where entity_id = 'e2000000-0000-4000-8000-000000000001') as passed;

-- Consent is the named person's to give; a trigger refuses it from anybody
-- else, including the author. That guard is the whole reason this surface is
-- safe to screen only after the fact.
set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  'e0000000-0000-4000-8000-000000000002', true); end $$;

update public.recognitions set consent_state = 'granted'
where id = 'e2000000-0000-4000-8000-000000000001';

reset role;

select 'once they agree, it is queued' as check,
       (select count(*) = 1 from public.screening_queue
        where entity_type = 'recognition'
          and entity_id = 'e2000000-0000-4000-8000-000000000001') as passed;

-- ---------------------------------------------------------------------------
-- What is still never read
--
-- Conversations. The reasoning is unchanged from Phase 9 and worth restating:
-- a two-person thread is the most private surface in this product, and a scam
-- conducted entirely inside one is caught by the person on the other end
-- reporting it — the same way it would be caught in a café.
-- ---------------------------------------------------------------------------
reset role;
delete from public.screening_queue;

set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  'e0000000-0000-4000-8000-000000000001', true); end $$;

insert into public.needs (id, author_id, title, description, visibility, city)
values ('e3000000-0000-4000-8000-000000000001', :'writer',
        'Begleitung gesucht', 'Nur eine ganz normale Anfrage.', 'public', 'Mainz');

do $$ begin perform set_config('request.jwt.claim.sub',
  'e0000000-0000-4000-8000-000000000002', true); end $$;

insert into public.help_offers (id, need_id, helper_id, message)
values ('e4000000-0000-4000-8000-000000000001',
        'e3000000-0000-4000-8000-000000000001', :'subject', 'Ich komme mit.');

insert into public.need_messages (need_id, help_offer_id, author_id, body)
values ('e3000000-0000-4000-8000-000000000001',
        'e4000000-0000-4000-8000-000000000001', :'subject',
        'Ein Satz, der niemals eine externe API erreichen darf.');

reset role;

select 'a private message is never queued' as check,
       (select count(*) = 0 from public.screening_queue
        where entity_type = 'comment') as passed;

select 'and neither is the offer that scopes it, unless reported' as check,
       (select count(*) = 0 from public.screening_queue
        where entity_id = 'e4000000-0000-4000-8000-000000000001') as passed;

-- Reporting it does queue it, because a moderator is going to read it anyway.
set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  'e0000000-0000-4000-8000-000000000001', true); end $$;

select 'reporting an offer queues it' as check,
       public.file_report('help_offer', 'e4000000-0000-4000-8000-000000000001',
                          'scam', null) is not null as passed;

reset role;

select 'as a report rather than a publication' as check,
       (select trigger = 'report' from public.screening_queue
        where entity_id = 'e4000000-0000-4000-8000-000000000001') as passed;

reset role;
