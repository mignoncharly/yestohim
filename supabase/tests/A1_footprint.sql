-- ===========================================================================
-- Impact Graph, Footprint and Year of Impact.
--
-- This is the phase that accumulates, so it is the phase that could produce
-- the score every earlier phase refused. Most of what follows is structural:
-- checking that no total exists, that the units differ, that nothing is
-- comparative, and that the arithmetic does not double-count.
--
-- The other half is the sharing artifact, where the failure mode is not a
-- score but a leak: a private story reaching a card that a stranger opens.
-- ===========================================================================

grant usage on schema public, auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
grant execute on function auth.email() to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
grant execute on all functions in schema public to anon, authenticated;
revoke execute on function public.record_audit_event(text, text, uuid, text, text, jsonb)
  from anon, authenticated;
revoke execute on function public.purge_expired_data() from anon, authenticated;
revoke all on public.moderation_cases from anon, authenticated;
revoke all on public.rate_events from anon, authenticated;
revoke all on public.beta_invitations from anon, authenticated;

\set karl  'a2000000-0000-4000-8000-000000000001'
\set bea   'a2000000-0000-4000-8000-000000000002'
\set cem   'a2000000-0000-4000-8000-000000000003'
\set nosy  'a2000000-0000-4000-8000-000000000004'

insert into auth.users (id, email, raw_user_meta_data) values
  (:'karl', 'fp-karl@example.com', '{"display_name":"Karl"}'),
  (:'bea',  'fp-bea@example.com',  '{"display_name":"Bea"}'),
  (:'cem',  'fp-cem@example.com',  '{"display_name":"Cem"}'),
  (:'nosy', 'fp-nosy@example.com', '{"display_name":"Nosy"}');

update public.profiles set age_confirmed_at = now() where age_confirmed_at is null;

-- ---------------------------------------------------------------------------
-- The Herzberg → Hamburg → Berlin chain, again, because it is the shape the
-- arithmetic has to get right.
-- ---------------------------------------------------------------------------
set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  'a2000000-0000-4000-8000-000000000001', true); end $$;

insert into public.impacts (id, author_id, title, story, city, visibility, status, happened_on)
values ('a2000000-0000-4000-8000-0000000000a1', :'karl',
        'Ein Hausaufgabentisch im Gemeindezentrum',
        'Vier Abende die Woche gibt es jetzt einen ruhigen Ort für Hausaufgaben.',
        'Herzberg', 'public', 'published', make_date(2027, 3, 4));
insert into public.impact_beneficiaries (impact_id, beneficiary_type, people_count, is_anonymous)
values ('a2000000-0000-4000-8000-0000000000a1', 'group', 7, true);

-- A second story by Karl, in a different month, so `consistency` has something
-- to count and the month arithmetic is exercised.
insert into public.impacts (id, author_id, title, story, city, visibility, status, happened_on)
values ('a2000000-0000-4000-8000-0000000000a2', :'karl',
        'Ein zweiter Abend pro Woche',
        'Wir haben den Tisch auf einen weiteren Abend ausgeweitet.',
        'Herzberg', 'public', 'published', make_date(2027, 7, 2));
insert into public.impact_beneficiaries (impact_id, beneficiary_type, people_count, is_anonymous)
values ('a2000000-0000-4000-8000-0000000000a2', 'group', 5, true);

do $$ begin perform set_config('request.jwt.claim.sub',
  'a2000000-0000-4000-8000-000000000002', true); end $$;

insert into public.impacts (id, author_id, title, story, city, visibility, status, happened_on)
values ('a2000000-0000-4000-8000-0000000000b1', :'bea',
        'Ein Hausaufgabentisch in Hamburg',
        'Wir haben die Idee aus Herzberg übernommen und bei uns einen eröffnet.',
        'Hamburg', 'public', 'published', make_date(2027, 5, 10));
insert into public.impact_beneficiaries (impact_id, beneficiary_type, people_count, is_anonymous)
values ('a2000000-0000-4000-8000-0000000000b1', 'group', 20, true);

insert into public.impact_replications (source_impact_id, replica_impact_id, declared_by, status)
values ('a2000000-0000-4000-8000-0000000000a1', 'a2000000-0000-4000-8000-0000000000b1',
        :'bea', 'completed');

do $$ begin perform set_config('request.jwt.claim.sub',
  'a2000000-0000-4000-8000-000000000003', true); end $$;

insert into public.impacts (id, author_id, title, story, city, visibility, status, happened_on)
values ('a2000000-0000-4000-8000-0000000000c1', :'cem',
        'Ein Hausaufgabentisch in Berlin',
        'Wir haben von Hamburg gehört und bei uns einen gestartet.',
        'Berlin', 'public', 'published', make_date(2027, 9, 1));
insert into public.impact_beneficiaries (impact_id, beneficiary_type, people_count, is_anonymous)
values ('a2000000-0000-4000-8000-0000000000c1', 'group', 11, true);

insert into public.impact_replications (source_impact_id, replica_impact_id, declared_by, status)
values ('a2000000-0000-4000-8000-0000000000b1', 'a2000000-0000-4000-8000-0000000000c1',
        :'cem', 'completed');

-- ---------------------------------------------------------------------------
-- Nothing is double-counted
-- ---------------------------------------------------------------------------
do $$ begin perform set_config('request.jwt.claim.sub',
  'a2000000-0000-4000-8000-000000000001', true); end $$;

do $$
declare
  v record;
begin
  select * into v from public.person_ripple('a2000000-0000-4000-8000-000000000001');
  if v.direct_people <> 12 then
    raise exception 'FAILED: direct reach is wrong (% instead of 12)', v.direct_people;
  end if;
  raise notice 'PASS: direct reach adds up their own beneficiaries';

  if v.indirect_people <> 31 then
    raise exception 'FAILED: indirect reach is wrong (% instead of 31)', v.indirect_people;
  end if;
  raise notice 'PASS: indirect reach is everything downstream, counted once';

  if v.replicated_initiatives <> 2 then
    raise exception 'FAILED: initiatives wrong (% instead of 2)', v.replicated_initiatives;
  end if;
  raise notice 'PASS: the initiatives their work produced are counted';
end
$$;

-- A second route to Berlin must change nothing. This is the exit criterion
-- "direct/indirect impact is not double-counted", tested where it breaks.
--
-- Declared by Cem, who wrote the Berlin story: Phase 7 only lets you point at
-- what inspired *your own* work, so Karl cannot draw this edge himself.
do $$ begin perform set_config('request.jwt.claim.sub',
  'a2000000-0000-4000-8000-000000000003', true); end $$;

insert into public.impact_relations (parent_impact_id, child_impact_id, relation_type, created_by)
values ('a2000000-0000-4000-8000-0000000000a1', 'a2000000-0000-4000-8000-0000000000c1',
        'inspiration', 'a2000000-0000-4000-8000-000000000003');

do $$
declare
  v record;
begin
  select * into v from public.person_ripple('a2000000-0000-4000-8000-000000000001');
  if v.indirect_people <> 31 then
    raise exception 'FAILED: a second route double-counted (% instead of 31)', v.indirect_people;
  end if;
  raise notice 'PASS: a story reachable two ways is still one story';
  if v.replicated_initiatives <> 2 then
    raise exception 'FAILED: initiatives double-counted (%)', v.replicated_initiatives;
  end if;
  raise notice 'PASS: and so are the initiatives';
end
$$;

-- Their own second story descends from nothing of theirs, but if it did it
-- must not appear as their own indirect reach.
do $$ begin perform set_config('request.jwt.claim.sub',
  'a2000000-0000-4000-8000-000000000001', true); end $$;

insert into public.impact_relations (parent_impact_id, child_impact_id, relation_type, created_by)
values ('a2000000-0000-4000-8000-0000000000a1', 'a2000000-0000-4000-8000-0000000000a2',
        'continuation', 'a2000000-0000-4000-8000-000000000001');

do $$
declare
  v record;
begin
  select * into v from public.person_ripple('a2000000-0000-4000-8000-000000000001');
  if v.indirect_people <> 31 then
    raise exception
      'FAILED: their own work counted as its own indirect reach (%)', v.indirect_people;
  end if;
  raise notice 'PASS: your own work is not your own ripple';
end
$$;

-- ---------------------------------------------------------------------------
-- The Footprint has no total, and cannot be given one
-- ---------------------------------------------------------------------------
do $$
declare
  v_rows integer;
  v_units integer;
begin
  select count(*), count(distinct unit) into v_rows, v_units
  from public.impact_footprint('a2000000-0000-4000-8000-000000000001');

  if v_rows <> 5 then
    raise exception 'FAILED: the footprint is not five dimensions (%)', v_rows;
  end if;
  raise notice 'PASS: the footprint is five dimensions';

  if v_units < 4 then
    raise exception 'FAILED: the dimensions share units, so they can be summed (%)', v_units;
  end if;
  raise notice 'PASS: in units that cannot meaningfully be added together';
end
$$;

do $$
declare
  v_bad text;
begin
  select string_agg(dimension, ', ') into v_bad
  from public.impact_footprint('a2000000-0000-4000-8000-000000000001')
  where dimension in ('total', 'score', 'overall', 'rank', 'points', 'level');
  if v_bad is not null then
    raise exception 'FAILED: the footprint contains a score: %', v_bad;
  end if;
  raise notice 'PASS: there is no total, score or level among them';
end
$$;

do $$
declare
  v_consistency integer;
begin
  select value into v_consistency
  from public.impact_footprint('a2000000-0000-4000-8000-000000000001')
  where dimension = 'consistency';
  -- Two stories, two different months. Not a streak: a gap between March and
  -- July must not reduce it, because the gap is usually somebody's bad year.
  if v_consistency <> 2 then
    raise exception 'FAILED: consistency is wrong (% instead of 2)', v_consistency;
  end if;
  raise notice 'PASS: consistency counts months that happened, not an unbroken run';
end
$$;

-- ---------------------------------------------------------------------------
-- A footprint is not comparable, because it depends on who is asking
-- ---------------------------------------------------------------------------
do $$ begin perform set_config('request.jwt.claim.sub',
  'a2000000-0000-4000-8000-000000000002', true); end $$;

update public.impacts set visibility = 'private'
where id = 'a2000000-0000-4000-8000-0000000000b1';

do $$ begin perform set_config('request.jwt.claim.sub',
  'a2000000-0000-4000-8000-000000000004', true); end $$;

do $$
declare
  v_stranger integer;
begin
  select value into v_stranger
  from public.impact_footprint('a2000000-0000-4000-8000-000000000001')
  where dimension = 'direct_impact';
  -- Karl's own stories are public, so his direct figure is the same for
  -- everyone; the *replication* dimension is the one that moves.
  if v_stranger <> 12 then
    raise exception 'FAILED: a public direct figure changed for a stranger (%)', v_stranger;
  end if;
  raise notice 'PASS: what is public reads the same to everybody';
end
$$;

do $$
declare
  v_stranger integer;
begin
  select replicated_initiatives into v_stranger
  from public.person_ripple('a2000000-0000-4000-8000-000000000001');
  -- Hamburg is private now, so a stranger reaches Berlin only through the
  -- second route and sees one initiative rather than two.
  if v_stranger <> 1 then
    raise exception 'FAILED: a stranger counted a private story (% instead of 1)', v_stranger;
  end if;
  raise notice 'PASS: a stranger''s figures include only what they can see';
end
$$;

do $$ begin perform set_config('request.jwt.claim.sub',
  'a2000000-0000-4000-8000-000000000001', true); end $$;
do $$
declare
  v_mine integer;
begin
  select replicated_initiatives into v_mine
  from public.person_ripple('a2000000-0000-4000-8000-000000000001');
  if v_mine <> 1 then
    raise exception 'FAILED: expected the author to see the same one (%)', v_mine;
  end if;
  raise notice 'PASS: and the same figure differs by reader, so it is not a rank';
end
$$;

-- Restore, so the rest of the file works with the full chain.
do $$ begin perform set_config('request.jwt.claim.sub',
  'a2000000-0000-4000-8000-000000000002', true); end $$;
update public.impacts set visibility = 'public'
where id = 'a2000000-0000-4000-8000-0000000000b1';

-- ---------------------------------------------------------------------------
-- The graph stops at the reader's boundary rather than hinting past it
-- ---------------------------------------------------------------------------
do $$ begin perform set_config('request.jwt.claim.sub',
  'a2000000-0000-4000-8000-000000000002', true); end $$;
update public.impacts set visibility = 'private'
where id = 'a2000000-0000-4000-8000-0000000000b1';

do $$ begin perform set_config('request.jwt.claim.sub',
  'a2000000-0000-4000-8000-000000000004', true); end $$;

do $$
declare
  v_titles text;
begin
  select string_agg(title, ', ') into v_titles
  from public.impact_graph('a2000000-0000-4000-8000-0000000000a1', 4);
  if v_titles like '%Hamburg%' then
    raise exception 'FAILED: the graph drew a private node: %', v_titles;
  end if;
  raise notice 'PASS: a private node leaves the graph rather than appearing empty';
end
$$;

do $$
declare
  v_nulls integer;
begin
  select count(*) into v_nulls
  from public.impact_graph('a2000000-0000-4000-8000-0000000000a1', 4)
  where title is null;
  if v_nulls > 0 then
    raise exception 'FAILED: the graph contains % placeholder nodes', v_nulls;
  end if;
  raise notice 'PASS: and there is no placeholder box saying something is there';
end
$$;

do $$ begin perform set_config('request.jwt.claim.sub',
  'a2000000-0000-4000-8000-000000000002', true); end $$;
update public.impacts set visibility = 'public'
where id = 'a2000000-0000-4000-8000-0000000000b1';

-- ---------------------------------------------------------------------------
-- Your Year of Impact is yours
-- ---------------------------------------------------------------------------
do $$ begin perform set_config('request.jwt.claim.sub',
  'a2000000-0000-4000-8000-000000000001', true); end $$;

do $$
declare
  v_direct integer;
  v_indirect integer;
  v_stories integer;
begin
  select value into v_direct from public.year_of_impact(2027)
  where metric = 'people_directly_helped';
  select value into v_indirect from public.year_of_impact(2027)
  where metric = 'people_reached_indirectly';
  select value into v_stories from public.year_of_impact(2027)
  where metric = 'stories_documented';

  if v_direct <> 12 then
    raise exception 'FAILED: the year got direct reach wrong (%)', v_direct;
  end if;
  if v_indirect <> 31 then
    raise exception 'FAILED: the year double-counted indirect reach (%)', v_indirect;
  end if;
  if v_stories <> 2 then
    raise exception 'FAILED: the year counted the wrong stories (%)', v_stories;
  end if;
  raise notice 'PASS: the year adds up their own work without double-counting';
end
$$;

do $$
declare
  v_direct integer;
begin
  select value into v_direct from public.year_of_impact(2026)
  where metric = 'people_directly_helped';
  if v_direct <> 0 then
    raise exception 'FAILED: a different year reported this year''s work (%)', v_direct;
  end if;
  raise notice 'PASS: the year bounds what it counts';
end
$$;

-- Somebody else's year cannot be requested, because there is no argument for
-- whose year it is.
do $$ begin perform set_config('request.jwt.claim.sub',
  'a2000000-0000-4000-8000-000000000004', true); end $$;
do $$
declare
  v_direct integer;
begin
  select value into v_direct from public.year_of_impact(2027)
  where metric = 'people_directly_helped';
  if v_direct <> 0 then
    raise exception 'FAILED: somebody read another person''s year (%)', v_direct;
  end if;
  raise notice 'PASS: a year of impact is only ever your own';
end
$$;

-- ---------------------------------------------------------------------------
-- Meaningful stories are the ones somebody else engaged with
-- ---------------------------------------------------------------------------
do $$ begin perform set_config('request.jwt.claim.sub',
  'a2000000-0000-4000-8000-000000000001', true); end $$;

do $$
declare
  v_count integer;
begin
  select count(*) into v_count from public.meaningful_stories(2027, 5);
  -- The Herzberg story was replicated; the second one has nothing yet.
  if v_count <> 1 then
    raise exception 'FAILED: expected one meaningful story, got %', v_count;
  end if;
  raise notice 'PASS: a story somebody copied is meaningful';
end
$$;

-- Reactions do not make a story meaningful. This is the exact place the
-- engagement feed would arrive.
do $$ begin perform set_config('request.jwt.claim.sub',
  'a2000000-0000-4000-8000-000000000004', true); end $$;
insert into public.impact_reactions (impact_id, profile_id, reaction_type)
values ('a2000000-0000-4000-8000-0000000000a2', :'nosy', 'inspired_me'),
       ('a2000000-0000-4000-8000-0000000000a2', :'nosy', 'want_to_help');
do $$ begin perform set_config('request.jwt.claim.sub',
  'a2000000-0000-4000-8000-000000000002', true); end $$;
insert into public.impact_reactions (impact_id, profile_id, reaction_type)
values ('a2000000-0000-4000-8000-0000000000a2', :'bea', 'inspired_me');

do $$ begin perform set_config('request.jwt.claim.sub',
  'a2000000-0000-4000-8000-000000000001', true); end $$;
do $$
declare
  v_count integer;
begin
  select count(*) into v_count from public.meaningful_stories(2027, 5);
  if v_count <> 1 then
    raise exception 'FAILED: taps made a story meaningful (% stories)', v_count;
  end if;
  raise notice 'PASS: three reactions do not make a story meaningful';
end
$$;

-- A recognition does, because somebody wrote something.
do $$ begin perform set_config('request.jwt.claim.sub',
  'a2000000-0000-4000-8000-000000000002', true); end $$;
insert into public.recognitions (author_id, recipient_profile_id, impact_id, message,
                                 qualities, visibility, status, consent_state)
values (:'bea', :'karl', 'a2000000-0000-4000-8000-0000000000a2',
        'Karl hat den zweiten Abend allein auf die Beine gestellt.',
        array['reliability']::public.recognition_quality[], 'public', 'published', 'pending');

do $$ begin perform set_config('request.jwt.claim.sub',
  'a2000000-0000-4000-8000-000000000001', true); end $$;
do $$
declare
  v_count integer;
begin
  select count(*) into v_count from public.meaningful_stories(2027, 5);
  -- Still one: consent has not been given, so the recognition does not exist
  -- for this purpose either.
  if v_count <> 1 then
    raise exception 'FAILED: an unconsented recognition counted (%)', v_count;
  end if;
  raise notice 'PASS: a recognition awaiting consent counts for nothing';
end
$$;

update public.recognitions set consent_state = 'granted'
where recipient_profile_id = 'a2000000-0000-4000-8000-000000000001';

do $$
declare
  v_count integer;
begin
  select count(*) into v_count from public.meaningful_stories(2027, 5);
  if v_count <> 2 then
    raise exception 'FAILED: a consented recognition did not count (%)', v_count;
  end if;
  raise notice 'PASS: once they agree, it does';
end
$$;

-- ---------------------------------------------------------------------------
-- Sharing a year
-- ---------------------------------------------------------------------------
do $$
declare
  v_rows integer;
begin
  -- Nothing is shared until somebody shares it.
  select count(*) into v_rows from public.shared_year('nonexistent-token');
  if v_rows <> 0 then
    raise exception 'FAILED: an unknown token returned data';
  end if;
  raise notice 'PASS: an unknown token returns nothing';
end
$$;

insert into public.year_shares (profile_id, year)
values ('a2000000-0000-4000-8000-000000000001', 2027);

-- A private story must not reach the card.
insert into public.impacts (id, author_id, title, story, city, visibility, status, happened_on)
values ('a2000000-0000-4000-8000-0000000000a3', :'karl',
        'Etwas Privates',
        'Eine private Geschichte, die auf keiner geteilten Karte auftauchen darf.',
        'Herzberg', 'private', 'published', make_date(2027, 4, 4));
insert into public.impact_beneficiaries (impact_id, beneficiary_type, people_count, is_anonymous)
values ('a2000000-0000-4000-8000-0000000000a3', 'group', 500, true);

reset role;
do $$
declare
  v_token text;
  v_helped integer;
  v_stories integer;
begin
  select token into v_token from public.year_shares
  where profile_id = 'a2000000-0000-4000-8000-000000000001' and year = 2027;

  select value into v_helped from public.shared_year(v_token)
  where metric = 'people_directly_helped';
  select value into v_stories from public.shared_year(v_token)
  where metric = 'stories_documented';

  -- 12, not 512. The private story's 500 people must be absent.
  if v_helped <> 12 then
    raise exception 'FAILED: a private story reached the shared card (%)', v_helped;
  end if;
  if v_stories <> 2 then
    raise exception 'FAILED: the shared card counted a private story (%)', v_stories;
  end if;
  raise notice 'PASS: a private story is excluded from the shared artifact';
end
$$;

-- The card carries figures and nothing that identifies anybody.
do $$
declare
  v_columns text;
begin
  select string_agg(a.attname, ', ') into v_columns
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  join unnest(p.proargnames) with ordinality as a(attname, ord) on true
  where n.nspname = 'public' and p.proname = 'shared_year'
    and a.attname in ('title', 'story', 'author_id', 'profile_id', 'display_name', 'impact_id');
  if v_columns is not null then
    raise exception 'FAILED: the shared card can carry identifying data: %', v_columns;
  end if;
  raise notice 'PASS: a shared year returns figures and nothing else';
end
$$;

-- Revoking works, and works immediately.
set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  'a2000000-0000-4000-8000-000000000001', true); end $$;

update public.year_shares set revoked_at = now()
where profile_id = 'a2000000-0000-4000-8000-000000000001' and year = 2027;

reset role;
do $$
declare
  v_token text;
  v_rows integer;
begin
  select token into v_token from public.year_shares
  where profile_id = 'a2000000-0000-4000-8000-000000000001' and year = 2027;
  select count(*) into v_rows from public.shared_year(v_token);
  if v_rows <> 0 then
    raise exception 'FAILED: a revoked link still works';
  end if;
  raise notice 'PASS: revoking a link stops it at once';
end
$$;

-- Nobody shares somebody else's year.
set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  'a2000000-0000-4000-8000-000000000004', true); end $$;

do $$
begin
  begin
    insert into public.year_shares (profile_id, year)
    values ('a2000000-0000-4000-8000-000000000001', 2026);
    raise exception 'FAILED: somebody published another person''s year';
  exception
    when insufficient_privilege then
      raise notice 'PASS: a year can only be shared by the person it is about';
  end;
end
$$;

do $$
declare
  v_count integer;
begin
  select count(*) into v_count from public.year_shares
  where profile_id = 'a2000000-0000-4000-8000-000000000001';
  if v_count <> 0 then
    raise exception 'FAILED: somebody can read another person''s share links';
  end if;
  raise notice 'PASS: nor read theirs';
end
$$;

-- ---------------------------------------------------------------------------
-- Still no leaderboard, checked again in the phase most likely to add one
-- ---------------------------------------------------------------------------
do $$
declare
  v_bad text;
begin
  select string_agg(format('%s.%s', table_name, column_name), ', ') into v_bad
  from information_schema.columns
  where table_schema = 'public'
    and (column_name like '%score%' or column_name like '%rank%'
      or column_name like '%points%' or column_name like '%streak%'
      or column_name like '%level%' or column_name like '%badge%'
      or column_name like '%percentile%');
  if v_bad is not null then
    raise exception 'FAILED: a sortable per-person number appeared: %', v_bad;
  end if;
  raise notice 'PASS: nothing in the schema ranks people';
end
$$;

do $$
declare
  v_bad text;
begin
  select string_agg(p.proname, ', ') into v_bad
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and (p.proname like '%leaderboard%' or p.proname like '%top_%'
      or p.proname like '%rank%' or p.proname like '%_score%');
  if v_bad is not null then
    raise exception 'FAILED: something ranks people: %', v_bad;
  end if;
  raise notice 'PASS: and no function does either';
end
$$;

reset role;
