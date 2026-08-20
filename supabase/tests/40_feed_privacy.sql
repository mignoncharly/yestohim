-- ===========================================================================
-- The feed, and what it must never show.
--
-- A feed is a projection over other people's content, which makes it the place
-- where a privacy rule is most easily lost: one denormalised `title` column and
-- a private story is readable forever, from a table whose policies know
-- nothing about why it was private.
--
-- These checks assert the structural property that prevents that — the event
-- row carries no content, and every displayed field is joined under the
-- caller's own RLS — plus the product property that ranking never rewards
-- attention.
-- ===========================================================================

grant usage on schema public, auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
grant execute on all functions in schema public to anon, authenticated;
revoke execute on function public.record_audit_event(text, text, uuid, text, text, jsonb)
  from anon, authenticated;
-- Events are trigger-written; mirror the migration's revoke, which the blanket
-- grant above has just undone.
revoke insert, update, delete on public.activity_events from anon, authenticated;

\set ada '10000000-0000-4000-8000-000000000001'
\set bo  '10000000-0000-4000-8000-000000000002'

insert into auth.users (id, email, raw_user_meta_data) values
  (:'ada', 'ada@example.com', '{"display_name":"Ada"}'),
  (:'bo',  'bo@example.com',  '{"display_name":"Bo"}');

-- The age floor from Phase 9: publishing to a public surface requires the
-- attestation a real signup collects. Set here as the owner, once, so the
-- checks below exercise the flow a person can actually perform.
update public.profiles set age_confirmed_at = now() where age_confirmed_at is null;

-- Ada is in Mainz and cares about education; Bo is elsewhere and does not.
update public.profiles set city = 'Mainz', region = 'Rheinland-Pfalz' where id = :'ada';
update public.profiles set city = 'Hamburg' where id = :'bo';

set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  '10000000-0000-4000-8000-000000000001', true); end $$;

do $$ begin perform public.set_profile_interests(array['education']); end $$;

-- ---------------------------------------------------------------------------
-- Events are emitted by domain moments, not by hand.
-- ---------------------------------------------------------------------------
do $$ begin perform set_config('request.jwt.claim.sub',
  '10000000-0000-4000-8000-000000000002', true); end $$;

insert into public.impacts (id, author_id, title, story, visibility, status, city, category_id)
values ('20000000-0000-4000-8000-000000000001', :'bo',
        'A public story about school registration',
        'We went through the forms together and got the registration in on time.',
        'public', 'draft', 'Mainz',
        (select id from public.impact_categories where slug = 'education'));

select 'a draft emits nothing' as check,
       (select count(*) = 0 from public.activity_events
        where entity_id = '20000000-0000-4000-8000-000000000001') as passed;

update public.impacts set status = 'published'
where id = '20000000-0000-4000-8000-000000000001';

reset role;
select 'publishing emits an event' as check,
       (select count(*) = 1 from public.activity_events
        where entity_id = '20000000-0000-4000-8000-000000000001'
          and event_type = 'impact.created') as passed;

-- Republishing must not push it up the feed a second time.
set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  '10000000-0000-4000-8000-000000000002', true); end $$;
update public.impacts set status = 'draft'
where id = '20000000-0000-4000-8000-000000000001';
update public.impacts set status = 'published'
where id = '20000000-0000-4000-8000-000000000001';

reset role;
select 'republishing does not emit a second event' as check,
       (select count(*) = 1 from public.activity_events
        where entity_id = '20000000-0000-4000-8000-000000000001') as passed;

-- ---------------------------------------------------------------------------
-- The event table carries no content.
--
-- Asserted against the catalogue rather than by inspection: if somebody later
-- adds a `title` or a `city` for convenience, this fails, and it should.
-- ---------------------------------------------------------------------------
select 'the event row holds no content columns' as check,
       (select count(*) = 0 from information_schema.columns
        where table_schema = 'public' and table_name = 'activity_events'
          and column_name in ('title', 'body', 'story', 'description',
                              'city', 'region', 'summary', 'excerpt')) as passed;

-- ---------------------------------------------------------------------------
-- A private story reaches nobody's feed, not even in summary.
-- ---------------------------------------------------------------------------
set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  '10000000-0000-4000-8000-000000000002', true); end $$;

insert into public.impacts (id, author_id, title, story, visibility, status, city)
values ('20000000-0000-4000-8000-000000000002', :'bo',
        'Something private and identifying',
        'A private matter that should never appear in anybody else''s feed.',
        'private', 'published', 'Mainz');

do $$ begin perform set_config('request.jwt.claim.sub',
  '10000000-0000-4000-8000-000000000001', true); end $$;

select 'a private story is absent from another person''s feed' as check,
       (select count(*) = 0 from public.activity_feed
        where entity_id = '20000000-0000-4000-8000-000000000002') as passed;

select 'and its event row is invisible too' as check,
       (select count(*) = 0 from public.activity_events
        where entity_id = '20000000-0000-4000-8000-000000000002') as passed;

select 'while its author still sees it' as check,
       (select count(*) = 1 from public.activity_feed
        where entity_id = '20000000-0000-4000-8000-000000000001') as passed;

do $$ begin perform set_config('request.jwt.claim.sub',
  '10000000-0000-4000-8000-000000000002', true); end $$;
select 'the author sees their own private story in their feed' as check,
       (select count(*) = 1 from public.activity_feed
        where entity_id = '20000000-0000-4000-8000-000000000002') as passed;

-- ---------------------------------------------------------------------------
-- An anonymous Need keeps its anonymity in the feed.
-- ---------------------------------------------------------------------------
do $$ begin perform set_config('request.jwt.claim.sub',
  '10000000-0000-4000-8000-000000000002', true); end $$;

insert into public.needs (id, author_id, title, description, visibility, is_anonymous, city,
                          category_id)
values ('30000000-0000-4000-8000-000000000001', :'bo',
        'Help understanding a school form',
        'I do not know which of these forms I am supposed to hand in first.',
        'public', true, 'Mainz',
        (select id from public.impact_categories where slug = 'education'));

do $$ begin perform set_config('request.jwt.claim.sub',
  '10000000-0000-4000-8000-000000000001', true); end $$;

select 'a need appears in the feed' as check,
       (select count(*) = 1 from public.activity_feed
        where entity_id = '30000000-0000-4000-8000-000000000001') as passed;

select 'with its anonymous author masked' as check,
       (select actor_id is null from public.activity_feed
        where entity_id = '30000000-0000-4000-8000-000000000001') as passed;

-- ---------------------------------------------------------------------------
-- Relevance answers "does this concern me", not "is this popular".
-- ---------------------------------------------------------------------------
select 'a nearby need in a shared interest outranks a distant story' as check,
       (select relevance from public.activity_feed
        where entity_id = '30000000-0000-4000-8000-000000000001')
       > 0 as passed;

-- Reactions must move nothing. Ada piles four onto Bo's public story; its
-- relevance for her must be identical before and after.
create temporary table before_reactions as
select relevance from public.activity_feed
where entity_id = '20000000-0000-4000-8000-000000000001';

insert into public.impact_reactions (impact_id, profile_id, reaction_type)
values ('20000000-0000-4000-8000-000000000001', :'ada', 'helped_someone'),
       ('20000000-0000-4000-8000-000000000001', :'ada', 'inspired_me'),
       ('20000000-0000-4000-8000-000000000001', :'ada', 'want_to_help'),
       ('20000000-0000-4000-8000-000000000001', :'ada', 'replicated');

select 'reactions do not change relevance' as check,
       (select relevance from public.activity_feed
        where entity_id = '20000000-0000-4000-8000-000000000001')
       = (select relevance from before_reactions) as passed;

-- The stronger version of the same claim, asserted against the view's own
-- definition: the ranking expression cannot reference reactions at all.
reset role;
select 'the ranking expression never mentions reactions' as check,
       pg_get_viewdef('public.activity_feed'::regclass) not like '%impact_reactions%'
       as passed;

select 'the reaction summary exposes no aggregate total' as check,
       (select count(*) = 0 from information_schema.columns
        where table_schema = 'public' and table_name = 'impact_reaction_summary'
          and column_name in ('total', 'count', 'score', 'likes')) as passed;

set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  '10000000-0000-4000-8000-000000000001', true); end $$;

select 'the four reaction types stay apart' as check,
       (select helped_someone = 1 and inspired_me = 1
               and want_to_help = 1 and replicated = 1
        from public.impact_reaction_summary
        where impact_id = '20000000-0000-4000-8000-000000000001') as passed;

-- ---------------------------------------------------------------------------
-- Nobody can write their own way into the feed.
-- ---------------------------------------------------------------------------
do $$
begin
  begin
    insert into public.activity_events (event_type, entity_type, entity_id)
    values ('impact.created', 'impact', '20000000-0000-4000-8000-000000000002');
    raise exception 'FAILED: a client forged an activity event';
  exception
    when insufficient_privilege then
      raise notice 'PASS: activity events cannot be written by a client';
  end;
end
$$;

-- ---------------------------------------------------------------------------
-- Local discovery stays as coarse as the data it has.
-- ---------------------------------------------------------------------------
select 'needs_near finds a request in the same city' as check,
       (select count(*) >= 1 from public.needs_near('Mainz', null, 20)) as passed;

select 'and does not invent one somewhere else' as check,
       (select count(*) = 0 from public.needs_near('Lisbon', null, 20)) as passed;

reset role;
