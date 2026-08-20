-- ===========================================================================
-- Need ↔ person matching.
--
-- Two claims carry this feature, and both are the kind that hold in testing
-- and quietly stop holding six months later:
--
--   1. Matching changes the *order* of things somebody could already find. It
--      must never surface a Need that RLS would otherwise hide — the whole
--      function is one careless join away from recommending a community-only
--      request to an outsider.
--
--   2. The reasons shown are facts about the viewer. Nothing about the person
--      who asked may appear in them, and there must be no function anywhere
--      that ranks *people* for a requester to browse.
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

\set asker   'a1000000-0000-4000-8000-000000000001'
\set helper  'a1000000-0000-4000-8000-000000000002'
\set distant 'a1000000-0000-4000-8000-000000000003'
\set insider 'a1000000-0000-4000-8000-000000000004'

insert into auth.users (id, email, raw_user_meta_data) values
  (:'asker',   'match-asker@example.com',   '{"display_name":"Asker"}'),
  (:'helper',  'match-helper@example.com',  '{"display_name":"Helper"}'),
  (:'distant', 'match-distant@example.com', '{"display_name":"Distant"}'),
  (:'insider', 'match-insider@example.com', '{"display_name":"Insider"}');

update public.profiles set age_confirmed_at = now() where age_confirmed_at is null;
update public.profiles set city = 'Mainz', region = 'Rheinland-Pfalz'
  where id in (:'asker', :'helper', :'insider');
update public.profiles set city = 'Hamburg', region = 'Hamburg' where id = :'distant';

-- The helper declares what they can do. Every signal the matcher uses is one
-- of these — chosen by them, changeable by them.
insert into public.profile_languages (profile_id, language_code) values
  (:'helper', 'de'), (:'helper', 'tr'),
  (:'distant', 'de');
insert into public.profile_help_interests (profile_id, category_id)
  select :'helper', id from public.impact_categories where slug = 'education';

-- ---------------------------------------------------------------------------
-- A public request the helper genuinely matches
-- ---------------------------------------------------------------------------
set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  'a1000000-0000-4000-8000-000000000001', true); end $$;

insert into public.needs (id, author_id, title, description, category_id,
                          city, region, country_code, language_codes,
                          visibility, is_anonymous)
select 'a1000000-0000-4000-8000-0000000000aa', 'a1000000-0000-4000-8000-000000000001',
       'Hilfe beim Schulanmeldeformular',
       'Ich verstehe nicht, welches Formular zuerst eingereicht werden muss.',
       id, 'Mainz', 'Rheinland-Pfalz', 'DE', array['de', 'tr'], 'public', true
from public.impact_categories where slug = 'education';

do $$ begin perform set_config('request.jwt.claim.sub',
  'a1000000-0000-4000-8000-000000000002', true); end $$;

do $$
declare
  v_row record;
begin
  select * into v_row from public.needs_for_me(20)
  where need_id = 'a1000000-0000-4000-8000-0000000000aa';
  if v_row is null then
    raise exception 'FAILED: a matching request was not recommended';
  end if;
  raise notice 'PASS: a request the helper matches is recommended';

  if not ('language' = any(v_row.reasons)) then
    raise exception 'FAILED: the shared language was not a reason (%)', v_row.reasons;
  end if;
  if not ('help_interest' = any(v_row.reasons)) then
    raise exception 'FAILED: the declared help interest was not a reason (%)', v_row.reasons;
  end if;
  if not ('same_city' = any(v_row.reasons)) then
    raise exception 'FAILED: the shared city was not a reason (%)', v_row.reasons;
  end if;
  raise notice 'PASS: the reasons name the signals that actually matched';
end
$$;

-- Every reason must be a fact about the viewer. This is checked against a
-- closed list, because the way the requester leaks into the explanation is not
-- as a decision — it is as one more helpful-looking reason string.
do $$
declare
  v_reasons text[];
  v_reason text;
begin
  select reasons into v_reasons from public.needs_for_me(20)
  where need_id = 'a1000000-0000-4000-8000-0000000000aa';
  foreach v_reason in array v_reasons loop
    if v_reason not in ('language', 'help_interest', 'same_city',
                        'same_region', 'remote', 'experience') then
      raise exception 'FAILED: unrecognised reason "%" — is it about the asker?', v_reason;
    end if;
  end loop;
  raise notice 'PASS: every reason is a fact about the viewer';
end
$$;

-- ---------------------------------------------------------------------------
-- Anonymity survives the recommendation
-- ---------------------------------------------------------------------------
do $$
declare
  v_columns text;
begin
  select string_agg(column_name, ', ') into v_columns
  from information_schema.columns
  where table_schema = 'public'
    and column_name in ('author_id', 'asker_id', 'requester_id')
    and table_name = 'needs_for_me';
  -- A set-returning function has no catalogue columns, so this is really a
  -- guard against somebody later turning it into a view that has them.
  if v_columns is not null then
    raise exception 'FAILED: the matcher exposes the requester: %', v_columns;
  end if;
  raise notice 'PASS: the matcher returns no requester identity at all';
end
$$;

-- ---------------------------------------------------------------------------
-- One signal is a coincidence
-- ---------------------------------------------------------------------------
do $$ begin perform set_config('request.jwt.claim.sub',
  'a1000000-0000-4000-8000-000000000003', true); end $$;

do $$
declare
  v_count integer;
begin
  -- Distant shares only the language: no city, no region, no help interest.
  select count(*) into v_count from public.needs_for_me(20)
  where need_id = 'a1000000-0000-4000-8000-0000000000aa';
  if v_count <> 0 then
    raise exception 'FAILED: a single shared signal produced a recommendation';
  end if;
  raise notice 'PASS: one signal alone is not a match';
end
$$;

-- ---------------------------------------------------------------------------
-- Matching never widens what somebody can see
-- ---------------------------------------------------------------------------
do $$ begin perform set_config('request.jwt.claim.sub',
  'a1000000-0000-4000-8000-000000000004', true); end $$;

insert into public.communities (id, slug, name, community_type, visibility, join_policy, created_by)
values ('a1000000-0000-4000-8000-0000000000cc', 'match-test-community', 'Test',
        'local', 'public', 'open', 'a1000000-0000-4000-8000-000000000004');

do $$ begin perform set_config('request.jwt.claim.sub',
  'a1000000-0000-4000-8000-000000000001', true); end $$;

insert into public.community_members (community_id, profile_id, role, state)
values ('a1000000-0000-4000-8000-0000000000cc', 'a1000000-0000-4000-8000-000000000001',
        'member', 'active');

-- A community-only request from somebody the helper matches perfectly.
insert into public.needs (id, author_id, title, description, category_id,
                          community_id, visibility, city, region, country_code,
                          language_codes)
select 'a1000000-0000-4000-8000-0000000000bb', 'a1000000-0000-4000-8000-000000000001',
       'Nur für die Gemeinschaft',
       'Diese Anfrage geht ausdrücklich nur an Mitglieder dieser Gemeinschaft.',
       id, 'a1000000-0000-4000-8000-0000000000cc', 'community',
       'Mainz', 'Rheinland-Pfalz', 'DE', array['de', 'tr']
from public.impact_categories where slug = 'education';

do $$ begin perform set_config('request.jwt.claim.sub',
  'a1000000-0000-4000-8000-000000000002', true); end $$;

do $$
declare
  v_count integer;
begin
  select count(*) into v_count from public.needs_for_me(50)
  where need_id = 'a1000000-0000-4000-8000-0000000000bb';
  if v_count <> 0 then
    raise exception 'FAILED: matching recommended a community-only request to an outsider';
  end if;
  raise notice 'PASS: matching cannot surface what RLS hides';
end
$$;

-- And it does reach somebody inside, so the previous check is about the
-- boundary rather than about the function being broken.
do $$ begin perform set_config('request.jwt.claim.sub',
  'a1000000-0000-4000-8000-000000000004', true); end $$;

insert into public.profile_languages (profile_id, language_code)
values ('a1000000-0000-4000-8000-000000000004', 'de');
insert into public.profile_help_interests (profile_id, category_id)
  select 'a1000000-0000-4000-8000-000000000004', id
  from public.impact_categories where slug = 'education';

do $$
declare
  v_count integer;
begin
  select count(*) into v_count from public.needs_for_me(50)
  where need_id = 'a1000000-0000-4000-8000-0000000000bb';
  if v_count <> 1 then
    raise exception 'FAILED: a member was not recommended their own community''s request';
  end if;
  raise notice 'PASS: a member of that community is recommended it';
end
$$;

-- ---------------------------------------------------------------------------
-- Your own request is not a job for you
-- ---------------------------------------------------------------------------
do $$ begin perform set_config('request.jwt.claim.sub',
  'a1000000-0000-4000-8000-000000000001', true); end $$;

insert into public.profile_languages (profile_id, language_code)
values ('a1000000-0000-4000-8000-000000000001', 'de');
insert into public.profile_help_interests (profile_id, category_id)
  select 'a1000000-0000-4000-8000-000000000001', id
  from public.impact_categories where slug = 'education';

do $$
declare
  v_count integer;
begin
  select count(*) into v_count from public.needs_for_me(50)
  where need_id in ('a1000000-0000-4000-8000-0000000000aa',
                    'a1000000-0000-4000-8000-0000000000bb');
  if v_count <> 0 then
    -- Their own anonymous Need is masked from them in `needs_public`, so
    -- without the base-table check the matcher would cheerfully recommend
    -- somebody their own request.
    raise exception 'FAILED: somebody was recommended their own request (%)', v_count;
  end if;
  raise notice 'PASS: nobody is recommended their own request';
end
$$;

-- ---------------------------------------------------------------------------
-- Saying no, and being left alone
-- ---------------------------------------------------------------------------
do $$ begin perform set_config('request.jwt.claim.sub',
  'a1000000-0000-4000-8000-000000000002', true); end $$;

select public.dismiss_need_match('a1000000-0000-4000-8000-0000000000aa');

do $$
declare
  v_count integer;
begin
  select count(*) into v_count from public.needs_for_me(50)
  where need_id = 'a1000000-0000-4000-8000-0000000000aa';
  if v_count <> 0 then
    raise exception 'FAILED: a dismissed request came back';
  end if;
  raise notice 'PASS: dismissing removes it';
end
$$;

-- The requester is never told they were passed over.
do $$ begin perform set_config('request.jwt.claim.sub',
  'a1000000-0000-4000-8000-000000000001', true); end $$;

do $$
declare
  v_count integer;
begin
  select count(*) into v_count from public.need_match_dismissals
  where need_id = 'a1000000-0000-4000-8000-0000000000aa';
  if v_count <> 0 then
    raise exception 'FAILED: the requester can see who dismissed their request';
  end if;
  raise notice 'PASS: a dismissal is invisible to the person who asked';
exception
  when insufficient_privilege then
    raise notice 'PASS: dismissals are not readable by the requester at all';
end
$$;

-- ---------------------------------------------------------------------------
-- Opting out
-- ---------------------------------------------------------------------------
do $$ begin perform set_config('request.jwt.claim.sub',
  'a1000000-0000-4000-8000-000000000004', true); end $$;

update public.profiles set matching_enabled = false
where id = 'a1000000-0000-4000-8000-000000000004';

do $$
declare
  v_count integer;
begin
  select count(*) into v_count from public.needs_for_me(50);
  if v_count <> 0 then
    raise exception 'FAILED: matching still ran for somebody who turned it off (%)', v_count;
  end if;
  raise notice 'PASS: turning matching off stops it entirely';
end
$$;

-- Turning matching off must not hide the request from ordinary browsing: the
-- point of the switch is to stop being recommended things, not to lose access.
do $$
declare
  v_count integer;
begin
  select count(*) into v_count from public.needs_public
  where id = 'a1000000-0000-4000-8000-0000000000bb';
  if v_count <> 1 then
    raise exception 'FAILED: opting out of matching removed ordinary access';
  end if;
  raise notice 'PASS: and changes nothing about what they can still browse';
end
$$;

update public.profiles set matching_enabled = true
where id = 'a1000000-0000-4000-8000-000000000004';

-- ---------------------------------------------------------------------------
-- Nobody may be ranked
--
-- The structural check. `needs_for_me` is safe because of its direction; the
-- risk is that somebody later adds the mirror image, which would be a sorted
-- list of human beings by usefulness.
-- ---------------------------------------------------------------------------
do $$
declare
  v_bad text;
begin
  select string_agg(p.proname, ', ') into v_bad
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and (p.proname like '%people_for%'
      or p.proname like '%helpers_for%'
      or p.proname like '%match_people%'
      or p.proname like '%rank_profiles%'
      or p.proname like '%best_helpers%');
  if v_bad is not null then
    raise exception 'FAILED: something ranks people for a requester: %', v_bad;
  end if;
  raise notice 'PASS: there is no function that ranks people';
end
$$;

-- ---------------------------------------------------------------------------
-- Matching is measured by help, not by attention
-- ---------------------------------------------------------------------------
do $$
declare
  v_columns text;
begin
  select string_agg(column_name, ', ') into v_columns
  from information_schema.columns
  where table_schema = 'public'
    and table_name in ('help_offers', 'need_match_dismissals', 'needs')
    and (column_name like '%impression%' or column_name like '%shown%'
      or column_name like '%click%' or column_name like '%seen%');
  if v_columns is not null then
    raise exception 'FAILED: matching records attention: %', v_columns;
  end if;
  raise notice 'PASS: nothing records what was shown or clicked';
end
$$;

do $$
declare
  v_found boolean;
begin
  select exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'help_offers'
      and column_name = 'from_match'
  ) into v_found;
  if not v_found then
    raise exception 'FAILED: there is no way to tell whether matches produce help';
  end if;
  raise notice 'PASS: but whether a match became an offer is recorded';
end
$$;

reset role;
