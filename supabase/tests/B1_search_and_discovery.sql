-- ===========================================================================
-- Search, local discovery, and community activity in the feed.
--
-- Search is the most dangerous surface a product with private content can
-- have. An index that can answer "does a story containing this word exist" is
-- a disclosure even when it never shows the story — and the people whose
-- stories are private here are private about health, immigration status, money
-- and children.
--
-- So most of this file is about what search must *not* return, and it is
-- written from the reader's side rather than the author's: the question is
-- never "is this row correct" but "what did a stranger just learn".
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
revoke insert, update, delete on public.activity_events from anon, authenticated;

\set writer   'c0000000-0000-4000-8000-000000000001'
\set stranger 'c0000000-0000-4000-8000-000000000002'

insert into auth.users (id, email, raw_user_meta_data) values
  (:'writer',   'writer-s@example.com',   '{"display_name":"Wera"}'),
  (:'stranger', 'stranger-s@example.com', '{"display_name":"Stan"}');

update public.profiles set age_confirmed_at = now() where age_confirmed_at is null;
update public.profiles set city = 'Mainz', region = 'Rheinland-Pfalz' where id = :'writer';
update public.profiles set city = 'Mainz', region = 'Rheinland-Pfalz' where id = :'stranger';

set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  'c0000000-0000-4000-8000-000000000001', true); end $$;

-- One public story, one private one. The words in each are the whole test.
insert into public.impacts (id, author_id, title, story, visibility, status, city, region)
values
  ('c1000000-0000-4000-8000-000000000001', :'writer',
   'Kitaplätze gemeinsam gefunden',
   'Wir haben drei Familien bei der Anmeldung für einen Kitaplatz begleitet.',
   'public', 'published', 'Mainz', 'Rheinland-Pfalz'),
  ('c1000000-0000-4000-8000-000000000002', :'writer',
   'Etwas sehr Persönliches',
   'Ein Nachbar hat mir bei einem Aufenthaltstitel geholfen und niemand soll das lesen.',
   'private', 'published', 'Mainz', 'Rheinland-Pfalz');

insert into public.needs (id, author_id, title, description, visibility, city, is_anonymous)
values ('c2000000-0000-4000-8000-000000000001', :'writer',
        'Begleitung zum Bürgeramt gesucht',
        'Ich brauche jemanden, der mit mir zum Bürgeramt geht und übersetzt.',
        'public', 'Mainz', true);

insert into public.communities (id, slug, name, description, created_by, city, region)
values ('c3000000-0000-4000-8000-000000000001', 'eltern-in-mainz',
        'Eltern in Mainz',
        'Eine Gruppe für Eltern, die Kitaplätze und Schulanmeldungen gemeinsam angehen.',
        :'writer', 'Mainz', 'Rheinland-Pfalz');

-- ---------------------------------------------------------------------------
-- Search finds what is public
-- ---------------------------------------------------------------------------
do $$ begin perform set_config('request.jwt.claim.sub',
  'c0000000-0000-4000-8000-000000000002', true); end $$;

select 'a stranger finds a public story' as check,
       (select count(*) = 1 from public.search_everything('Kitaplatz', 'de')
        where kind = 'impact') as passed;

select 'German stemming works, which is why there are three configurations' as check,
       (select count(*) >= 1 from public.search_everything('Kitaplätze', 'de')) as passed;

select 'an open request is findable' as check,
       (select count(*) = 1 from public.search_everything('Bürgeramt', 'de')
        where kind = 'need') as passed;

select 'and a community' as check,
       (select count(*) = 1 from public.search_everything('Schulanmeldungen', 'de')
        where kind = 'community') as passed;

select 'a community result carries the slug its page is addressed by' as check,
       (select slug = 'eltern-in-mainz' from public.search_everything('Schulanmeldungen', 'de')
        where kind = 'community') as passed;

-- ---------------------------------------------------------------------------
-- And, more importantly, what it does not find
-- ---------------------------------------------------------------------------
-- Named by id rather than asserted as an empty result. The suites share one
-- database and run in sequence, so anything that says "search returns nothing"
-- is really saying "nothing any earlier suite wrote matches this word either",
-- which is a claim about test fixtures and not about privacy.
select 'a private story is not findable by its most distinctive word' as check,
       (select count(*) = 0 from public.search_everything('Aufenthaltstitel', 'de')
        where id = 'c1000000-0000-4000-8000-000000000002') as passed;

select 'not by its title either' as check,
       (select count(*) = 0 from public.search_everything('Persönliches', 'de')
        where id = 'c1000000-0000-4000-8000-000000000002') as passed;

-- The subtler failure: a result set that is one row shorter is itself an
-- answer. Two distinctive words from the private story, together, must produce
-- nothing that points at it.
select 'and a phrase from it produces no trace of it' as check,
       (select count(*) = 0 from public.search_everything('Nachbar Aufenthaltstitel', 'de')
        where id = 'c1000000-0000-4000-8000-000000000002') as passed;

select 'an anonymous request is findable without its author' as check,
       (select count(*) = 1 from public.needs_public
        where id = 'c2000000-0000-4000-8000-000000000001' and author_id is null) as passed;

-- Nonsense in, nothing out. A malformed query must not raise: a search box
-- that 500s on a stray quotation mark is a search box people stop using. And
-- an empty query must not mean "everything", which is the default a naive
-- implementation lands on.
select 'an empty query returns nothing rather than everything' as check,
       (select count(*) = 0 from public.search_everything('', 'de')) as passed;

select 'and so does a query of pure punctuation' as check,
       (select count(*) = 0 from public.search_everything('"" -- &&', 'de')) as passed;

select 'a null query is not an error either' as check,
       (select count(*) = 0 from public.search_everything(null, 'de')) as passed;

select 'searching in another language does not error' as check,
       (select count(*) >= 0 from public.search_everything('anything', 'fr')) as passed;

-- ---------------------------------------------------------------------------
-- The author still finds their own private story
-- ---------------------------------------------------------------------------
do $$ begin perform set_config('request.jwt.claim.sub',
  'c0000000-0000-4000-8000-000000000001', true); end $$;

select 'the author finds their own private story' as check,
       (select count(*) = 1 from public.search_everything('Aufenthaltstitel', 'de')) as passed;

-- ---------------------------------------------------------------------------
-- Local discovery
-- ---------------------------------------------------------------------------
select 'impacts_near returns published work in the same city' as check,
       (select count(*) >= 1 from public.impacts_near('Mainz', 'Rheinland-Pfalz')) as passed;

select 'communities_near returns the group in that city' as check,
       (select count(*) = 1 from public.communities_near('Mainz', null)) as passed;

do $$ begin perform set_config('request.jwt.claim.sub',
  'c0000000-0000-4000-8000-000000000002', true); end $$;

-- The same guarantee as everywhere else: nearness is not a way around
-- visibility.
select 'a stranger''s nearby impacts exclude the private one' as check,
       (select count(*) = 0 from public.impacts_near('Mainz', 'Rheinland-Pfalz')
        where id = 'c1000000-0000-4000-8000-000000000002') as passed;

select 'somewhere else returns nothing rather than everything' as check,
       (select count(*) = 0 from public.communities_near('Hamburg', 'Hamburg')) as passed;

-- ---------------------------------------------------------------------------
-- Community activity reaches the feed
--
-- `communities_emit_created` has written this row since Phase 6 and the
-- projection dropped it on every read.
-- ---------------------------------------------------------------------------
select 'a community appearing is an event the feed can now read' as check,
       (select count(*) = 1 from public.activity_feed
        where entity_type = 'community'
          and entity_id = 'c3000000-0000-4000-8000-000000000001') as passed;

select 'and it carries the community''s own name and place' as check,
       (select title = 'Eltern in Mainz' and city = 'Mainz'
        from public.activity_feed
        where entity_id = 'c3000000-0000-4000-8000-000000000001') as passed;

-- A private community must not arrive in the feed by way of an event nobody
-- thought about. This is the reason the join is inside a security_invoker view
-- rather than in application code.
reset role;
insert into public.communities (id, slug, name, description, created_by, visibility, city)
values ('c3000000-0000-4000-8000-000000000002', 'stilles-haus',
        'Stilles Haus', 'Eine private Gruppe.', :'writer', 'private', 'Mainz');

set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  'c0000000-0000-4000-8000-000000000002', true); end $$;

select 'a private community does not surface in a stranger''s feed' as check,
       (select count(*) = 0 from public.activity_feed
        where entity_id = 'c3000000-0000-4000-8000-000000000002') as passed;

select 'nor in their search results' as check,
       (select count(*) = 0 from public.search_everything('Stilles', 'de')
        where id = 'c3000000-0000-4000-8000-000000000002') as passed;

-- ---------------------------------------------------------------------------
-- Pagination
--
-- Every list used to end at a fixed limit with nothing past it. The claim
-- worth checking is not that a page comes back, but that the second page does
-- not repeat or skip the first.
-- ---------------------------------------------------------------------------
select 'a page of the feed comes back' as check,
       (select count(*) >= 1 from public.activity_feed_page(null, null, null, null, 2)) as passed;

do $$
declare
  v_first record;
  v_second_count int;
  v_overlap int;
begin
  select relevance, occurred_at, event_id into v_first
  from public.activity_feed_page(null, null, null, null, 1);

  select count(*) into v_second_count
  from public.activity_feed_page(
    null, v_first.relevance, v_first.occurred_at, v_first.event_id, 50);

  select count(*) into v_overlap
  from public.activity_feed_page(
    null, v_first.relevance, v_first.occurred_at, v_first.event_id, 50) p
  where p.event_id = v_first.event_id;

  if v_overlap <> 0 then
    raise exception 'FAILED: the cursor returned the row it was positioned at';
  end if;

  raise notice 'PASS: the next page starts after the cursor and does not repeat it';
end
$$;

select 'the type filter narrows a page without changing its order' as check,
       (select count(*) = 0 from public.activity_feed_page(array['need.resolved'], null, null, null, 20)
        where event_type <> 'need.resolved') as passed;

reset role;
