-- ===========================================================================
-- Communities, membership permissions, and Invisible Heroes.
--
-- The two claims worth proving here are both negative:
--
--   * a member cannot make themselves a moderator. Phase 1's update policy
--     legitimately allows "your own row", and without a column guard that is
--     a self-promotion route into moderating other people's content;
--
--   * nominating somebody who is not here creates nothing public about them.
--     Not a profile, not a visible recognition, not a row anyone else can
--     read — until they arrive, claim it, and say yes.
-- ===========================================================================

grant usage on schema public, auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
grant execute on function auth.email() to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
grant execute on all functions in schema public to anon, authenticated;
revoke execute on function public.record_audit_event(text, text, uuid, text, text, jsonb)
  from anon, authenticated;
revoke insert, update, delete on public.activity_events from anon, authenticated;

\set founder '60000000-0000-4000-8000-000000000001'
\set joiner  '60000000-0000-4000-8000-000000000002'
\set outsider '60000000-0000-4000-8000-000000000003'
\set hero    '60000000-0000-4000-8000-000000000004'
\set comm    '61000000-0000-4000-8000-000000000001'

insert into auth.users (id, email, raw_user_meta_data) values
  (:'founder',  'founder@example.com',  '{"display_name":"Founder"}'),
  (:'joiner',   'joiner@example.com',   '{"display_name":"Joiner"}'),
  (:'outsider', 'outsider@example.com', '{"display_name":"Outsider"}'),
  (:'hero',     'hero@example.com',     '{"display_name":"Hero"}');

-- The age floor from Phase 9: publishing to a public surface requires the
-- attestation a real signup collects. Set here as the owner, once, so the
-- checks below exercise the flow a person can actually perform.
update public.profiles set age_confirmed_at = now() where age_confirmed_at is null;

set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  '60000000-0000-4000-8000-000000000001', true); end $$;

-- ---------------------------------------------------------------------------
-- Founding a community
-- ---------------------------------------------------------------------------
insert into public.communities (id, slug, name, community_type, city, visibility, join_policy,
                                created_by)
values (:'comm', 'parents-in-herzberg', 'Parents in Herzberg', 'parents', 'Herzberg',
        'public', 'request', :'founder');

select 'the founder is an admin of their own community' as check,
       (select role = 'admin' and state = 'active' from public.community_members
        where community_id = :'comm' and profile_id = :'founder') as passed;

select 'founding emits an activity event' as check,
       (select count(*) = 1 from public.activity_events
        where entity_id = :'comm' and event_type = 'community.created') as passed;

-- ---------------------------------------------------------------------------
-- Joining under the community's policy
-- ---------------------------------------------------------------------------
do $$ begin perform set_config('request.jwt.claim.sub',
  '60000000-0000-4000-8000-000000000002', true); end $$;

do $$
begin
  begin
    insert into public.community_members (community_id, profile_id, role, state)
    values ('61000000-0000-4000-8000-000000000001',
            '60000000-0000-4000-8000-000000000002', 'member', 'active');
    raise exception 'FAILED: self-joined a request-only community as active';
  exception
    when insufficient_privilege then
      raise notice 'PASS: a request-only community cannot be self-joined as active';
  end;
end
$$;

insert into public.community_members (community_id, profile_id, role, state)
values (:'comm', :'joiner', 'member', 'pending');

select 'a request-based join lands as pending' as check,
       (select state = 'pending' from public.community_members
        where community_id = :'comm' and profile_id = :'joiner') as passed;

-- The self-approval route.
do $$
begin
  begin
    update public.community_members set state = 'active'
    where community_id = '61000000-0000-4000-8000-000000000001'
      and profile_id = '60000000-0000-4000-8000-000000000002';
    raise exception 'FAILED: a pending member approved themselves';
  exception
    when insufficient_privilege then
      raise notice 'PASS: a pending member cannot approve themselves';
  end;
end
$$;

-- The self-promotion route: this is the hole the column guard closes.
do $$
begin
  begin
    update public.community_members set role = 'admin'
    where community_id = '61000000-0000-4000-8000-000000000001'
      and profile_id = '60000000-0000-4000-8000-000000000002';
    raise exception 'FAILED: a member promoted themselves to admin';
  exception
    when insufficient_privilege then
      raise notice 'PASS: a member cannot promote themselves';
  end;
end
$$;

-- A moderator approves, and the join is stamped server-side.
do $$ begin perform set_config('request.jwt.claim.sub',
  '60000000-0000-4000-8000-000000000001', true); end $$;

update public.community_members set state = 'active'
where community_id = :'comm' and profile_id = :'joiner';

select 'a moderator can approve, and joined_at is stamped' as check,
       (select state = 'active' and joined_at is not null from public.community_members
        where community_id = :'comm' and profile_id = :'joiner') as passed;

-- The community must always keep an administrator.
do $$
begin
  begin
    update public.community_members set role = 'member'
    where community_id = '61000000-0000-4000-8000-000000000001'
      and profile_id = '60000000-0000-4000-8000-000000000001';
    raise exception 'FAILED: the last admin demoted themselves';
  exception
    when insufficient_privilege then
      raise notice 'PASS: a community keeps at least one administrator';
  end;
end
$$;

-- Leaving is always yours to do.
do $$ begin perform set_config('request.jwt.claim.sub',
  '60000000-0000-4000-8000-000000000002', true); end $$;
update public.community_members set state = 'left'
where community_id = :'comm' and profile_id = :'joiner';

select 'a member can always leave' as check,
       (select state = 'left' from public.community_members
        where community_id = :'comm' and profile_id = :'joiner') as passed;

-- ---------------------------------------------------------------------------
-- Community figures are about impact, and are not comparative
-- ---------------------------------------------------------------------------
do $$ begin perform set_config('request.jwt.claim.sub',
  '60000000-0000-4000-8000-000000000001', true); end $$;

insert into public.impacts (id, author_id, title, story, community_id, visibility, status)
values ('62000000-0000-4000-8000-000000000001', :'founder',
        'Set up a homework table at the community centre',
        'Four evenings a week there is now somewhere quiet for children to do homework.',
        :'comm', 'public', 'published');

insert into public.impact_beneficiaries (impact_id, beneficiary_type, people_count, is_anonymous)
values ('62000000-0000-4000-8000-000000000001', 'group', 12, true);

select 'the summary counts actions and people reached' as check,
       (select actions = 1 and people_reached = 12
        from public.community_impact_summary where community_id = :'comm') as passed;

reset role;
select 'the summary holds no measure of attention or growth' as check,
       (select count(*) = 0 from information_schema.columns
        where table_schema = 'public' and table_name = 'community_impact_summary'
          and column_name in ('views', 'followers', 'engagement', 'rank',
                              'score', 'growth', 'streak', 'reactions')) as passed;

-- ---------------------------------------------------------------------------
-- Invisible Heroes: nothing public before consent
-- ---------------------------------------------------------------------------
set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  '60000000-0000-4000-8000-000000000001', true); end $$;

-- Snapshotted rather than compared against a fixed number: the earlier test
-- files share this database, so an absolute count would be measuring them.
-- Taken as the owner, and compared as the owner, so RLS is not silently
-- changing what "all profiles" means between the two readings.
reset role;
create temporary table profiles_before as
select count(*) as n from public.profiles;
set local role authenticated;

-- A recognition about somebody with no account: recipient deliberately null.
insert into public.recognitions (id, author_id, recipient_profile_id, message, qualities,
                                 visibility, status, consent_state)
values ('63000000-0000-4000-8000-000000000001', :'founder', null,
        'She has run the Saturday breakfast for eleven years and nobody has ever written it down.',
        array['community_spirit']::public.recognition_quality[],
        'public', 'published', 'pending');

insert into public.hero_nominations (recognition_id, nominated_by, nominee_name, nominee_email)
values ('63000000-0000-4000-8000-000000000001', :'founder', 'Frau Sommer', 'hero@example.com');

-- Nobody else can see any of it.
do $$ begin perform set_config('request.jwt.claim.sub',
  '60000000-0000-4000-8000-000000000003', true); end $$;

select 'an outsider cannot read the nomination' as check,
       (select count(*) = 0 from public.hero_nominations) as passed;

select 'nor the recognition it belongs to' as check,
       (select count(*) = 0 from public.recognitions
        where id = '63000000-0000-4000-8000-000000000001') as passed;

reset role;
select 'nominating created no profile for the nominated person' as check,
       (select count(*) from public.profiles) = (select n from profiles_before) as passed;

-- The nominee arrives. Before claiming, they see nothing either — the
-- nomination is keyed to their address, not to them.
set local role authenticated;
do $$
begin
  perform set_config('request.jwt.claim.sub', '60000000-0000-4000-8000-000000000004', true);
  perform set_config('request.jwt.claim.email', 'hero@example.com', true);
end
$$;

select 'the nominee is told something is waiting' as check,
       public.pending_hero_nominations() = 1 as passed;

select 'but sees no recognition until they claim it' as check,
       (select count(*) = 0 from public.recognitions
        where id = '63000000-0000-4000-8000-000000000001') as passed;

select 'claiming finds exactly the one nomination' as check,
       public.claim_hero_nominations() = 1 as passed;

select 'the recognition is now addressed to them' as check,
       (select recipient_profile_id = :'hero' and consent_state = 'pending'
        from public.recognitions
        where id = '63000000-0000-4000-8000-000000000001') as passed;

-- Claiming links; it does not publish.
do $$ begin perform set_config('request.jwt.claim.sub',
  '60000000-0000-4000-8000-000000000003', true); end $$;

select 'claiming alone publishes nothing' as check,
       (select count(*) = 0 from public.recognitions
        where id = '63000000-0000-4000-8000-000000000001') as passed;

-- Consent, given by the person it is about, is what makes it visible.
do $$
begin
  perform set_config('request.jwt.claim.sub', '60000000-0000-4000-8000-000000000004', true);
  perform set_config('request.jwt.claim.email', 'hero@example.com', true);
end
$$;

update public.recognitions set consent_state = 'granted'
where id = '63000000-0000-4000-8000-000000000001';

do $$ begin perform set_config('request.jwt.claim.sub',
  '60000000-0000-4000-8000-000000000003', true); end $$;

select 'only consent makes it public' as check,
       (select count(*) = 1 from public.recognitions
        where id = '63000000-0000-4000-8000-000000000001') as passed;

-- The claimed recognition still cannot be rewritten by its subject.
do $$
begin
  perform set_config('request.jwt.claim.sub', '60000000-0000-4000-8000-000000000004', true);
  perform set_config('request.jwt.claim.email', 'hero@example.com', true);
end
$$;

do $$
begin
  begin
    update public.recognitions set message = 'Words I put in somebody else''s mouth.'
    where id = '63000000-0000-4000-8000-000000000001';
    raise exception 'FAILED: the claimant rewrote the recognition';
  exception
    when insufficient_privilege then
      raise notice 'PASS: claiming does not grant editing rights';
  end;
end
$$;

-- A second claim finds nothing: the link is idempotent.
select 'claiming twice changes nothing' as check,
       public.claim_hero_nominations() = 0 as passed;

-- An unrelated person cannot claim somebody else's nomination.
do $$
begin
  perform set_config('request.jwt.claim.sub', '60000000-0000-4000-8000-000000000003', true);
  perform set_config('request.jwt.claim.email', 'outsider@example.com', true);
end
$$;

select 'a different address claims nothing' as check,
       public.claim_hero_nominations() = 0 as passed;

reset role;
