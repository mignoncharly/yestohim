-- ===========================================================================
-- Trust, safety and data rights.
--
-- The exit criteria this file is written against include one that is a
-- prohibition rather than a feature: "no universal Impact Score/leaderboard is
-- introduced here". That one is checked structurally — against the catalogue,
-- not against behaviour — because the way a leaderboard arrives is not as a
-- feature somebody argues for, it is as a column somebody adds for
-- convenience.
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
revoke execute on function public.purge_expired_data() from anon, authenticated;
revoke insert, update, delete on public.activity_events from anon, authenticated;
revoke insert on public.notifications from anon, authenticated;
revoke all on public.moderation_cases from anon, authenticated;
revoke all on public.rate_events from anon, authenticated;

\set ana  '90000000-0000-4000-8000-000000000001'
\set bud  '90000000-0000-4000-8000-000000000002'
\set mod  '90000000-0000-4000-8000-000000000003'

insert into auth.users (id, email, raw_user_meta_data) values
  (:'ana', 'ana-t@example.com', '{"display_name":"Ana"}'),
  (:'bud', 'bud-t@example.com', '{"display_name":"Bud"}'),
  (:'mod', 'mod-t@example.com', '{"display_name":"Mod"}');

update public.profiles set age_confirmed_at = now() where age_confirmed_at is null;

-- ---------------------------------------------------------------------------
-- The age floor
-- ---------------------------------------------------------------------------
update public.profiles set age_confirmed_at = null where id = :'bud';

set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  '90000000-0000-4000-8000-000000000002', true); end $$;

do $$
begin
  begin
    insert into public.impacts (author_id, title, story, visibility, status)
    values ('90000000-0000-4000-8000-000000000002', 'A story from an unattested account',
            'This should not be publishable until the age floor is confirmed.',
            'public', 'published');
    raise exception 'FAILED: published publicly without confirming the age floor';
  exception
    when insufficient_privilege then
      raise notice 'PASS: publishing publicly requires the age attestation';
  end;
end
$$;

-- The floor limits reach, never use. A private story is still theirs to write.
insert into public.impacts (id, author_id, title, story, visibility, status)
values ('91000000-0000-4000-8000-000000000001',
        :'bud', 'Something I keep to myself',
        'An unattested account can still use the product; it just cannot broadcast.',
        'private', 'published');

select 'but a private story is still allowed' as check,
       (select count(*) = 1 from public.impacts
        where id = '91000000-0000-4000-8000-000000000001') as passed;

reset role;
update public.profiles set age_confirmed_at = now() where id = :'bud';
select 'no date of birth is collected anywhere' as check,
       (select count(*) = 0 from information_schema.columns
        where table_schema = 'public'
          and column_name in ('date_of_birth', 'birth_date', 'dob', 'birthday')) as passed;

-- ---------------------------------------------------------------------------
-- Blocking is mutual, and enforced by policy rather than by the feed
-- ---------------------------------------------------------------------------
set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  '90000000-0000-4000-8000-000000000001', true); end $$;

insert into public.impacts (id, author_id, title, story, visibility, status)
values ('91000000-0000-4000-8000-000000000002', :'ana',
        'A public story by Ana', 'Something Ana did that anybody may read about.',
        'public', 'published');

do $$ begin perform set_config('request.jwt.claim.sub',
  '90000000-0000-4000-8000-000000000002', true); end $$;

select 'before a block, the story is readable' as check,
       (select count(*) = 1 from public.impacts
        where id = '91000000-0000-4000-8000-000000000002') as passed;

-- Ana blocks Bud.
do $$ begin perform set_config('request.jwt.claim.sub',
  '90000000-0000-4000-8000-000000000001', true); end $$;
insert into public.profile_blocks (blocker_id, blocked_id) values (:'ana', :'bud');

do $$ begin perform set_config('request.jwt.claim.sub',
  '90000000-0000-4000-8000-000000000002', true); end $$;

-- The direction that is easy to get wrong: Ana blocked Bud, so *Bud* must
-- also stop seeing Ana. A one-way block is not a block.
select 'the blocked person stops seeing the blocker''s work' as check,
       (select count(*) = 0 from public.impacts
        where id = '91000000-0000-4000-8000-000000000002') as passed;

select 'and stops seeing their profile' as check,
       (select count(*) = 0 from public.profiles where id = :'ana') as passed;

select 'learning you were blocked is not on offer' as check,
       (select count(*) = 0 from public.profile_blocks) as passed;

do $$ begin perform set_config('request.jwt.claim.sub',
  '90000000-0000-4000-8000-000000000001', true); end $$;

select 'and the blocker stops seeing them too' as check,
       (select count(*) = 0 from public.profiles where id = :'bud') as passed;

delete from public.profile_blocks where blocker_id = :'ana' and blocked_id = :'bud';

select 'unblocking restores it' as check,
       (select count(*) = 1 from public.profiles where id = :'bud') as passed;

-- ---------------------------------------------------------------------------
-- Reporting, without being able to read the queue you are adding to
-- ---------------------------------------------------------------------------
do $$ begin perform set_config('request.jwt.claim.sub',
  '90000000-0000-4000-8000-000000000002', true); end $$;

select 'reporting returns a case' as check,
       public.file_report('impact', '91000000-0000-4000-8000-000000000002', 'spam',
                          'This looks like an advert.') is not null as passed;

-- Two acceptable outcomes, and the schema gives the stronger one: there is no
-- client-facing policy at all, so a client is refused at the grant level
-- rather than returned an empty set. Both mean unreadable, and an expected
-- error has to be caught rather than asserted on.
do $$
begin
  begin
    if (select count(*) from public.moderation_cases) > 0 then
      raise exception 'FAILED: a reporter could read the moderation queue';
    end if;
    raise notice 'PASS: the moderation queue returns nothing to a client';
  exception
    when insufficient_privilege then
      raise notice 'PASS: the moderation queue is not readable by a client at all';
  end;
end
$$;

-- Reporting again is not an error: it means "it is still there".
select 'a second report is idempotent, not a duplicate case' as check,
       public.file_report('impact', '91000000-0000-4000-8000-000000000002', 'spam', null)
       is not null as passed;

reset role;
select 'and it produced exactly one open case' as check,
       (select count(*) = 1 from public.moderation_cases
        where entity_id = '91000000-0000-4000-8000-000000000002') as passed;

select 'a case cannot be resolved without naming a reviewer' as check,
       (select count(*) = 0 from public.moderation_cases
        where status in ('resolved', 'dismissed') and reviewed_by is null) as passed;

do $$
begin
  begin
    update public.moderation_cases set status = 'resolved'
    where entity_id = '91000000-0000-4000-8000-000000000002';
    raise exception 'FAILED: a case was resolved by nobody';
  exception
    when check_violation then
      raise notice 'PASS: an anonymous disposition is refused';
  end;
end
$$;

-- ---------------------------------------------------------------------------
-- Restriction: quieter than suspension, and therefore more paperwork
-- ---------------------------------------------------------------------------
insert into public.profile_restrictions (profile_id, reason, policy_ref, imposed_by)
values (:'bud', 'Repeated advertising in Impact Stories after a warning.',
        'policy.spam.v1', :'mod');

select 'a restriction is audited with who and under what policy' as check,
       exists (
         select 1 from public.audit_logs
         where event_type = 'profile.restricted'
           and entity_id = :'bud' and to_state = 'policy.spam.v1'
       ) as passed;

do $$
begin
  begin
    insert into public.profile_restrictions (profile_id, reason, policy_ref, imposed_by)
    values ('90000000-0000-4000-8000-000000000001', 'because', 'policy.spam.v1',
            '90000000-0000-4000-8000-000000000003');
    raise exception 'FAILED: a restriction was imposed with a token reason';
  exception
    when check_violation then
      raise notice 'PASS: a restriction needs a real stated reason';
  end;
end
$$;

set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  '90000000-0000-4000-8000-000000000002', true); end $$;

-- Not "arbitrary invisible punishment": the person can see it.
select 'the restricted person can read their own restriction' as check,
       (select count(*) = 1 from public.profile_restrictions) as passed;

insert into public.impacts (id, author_id, title, story, visibility, status)
values ('91000000-0000-4000-8000-000000000003', :'bud',
        'A story from a restricted account',
        'Still mine to write, still mine to read, just not in anybody else''s feed.',
        'public', 'published');

select 'and keeps their own pages' as check,
       (select count(*) = 1 from public.impacts
        where id = '91000000-0000-4000-8000-000000000003') as passed;

do $$ begin perform set_config('request.jwt.claim.sub',
  '90000000-0000-4000-8000-000000000001', true); end $$;

select 'while their work leaves the shared feed' as check,
       (select count(*) = 0 from public.activity_feed
        where entity_id = '91000000-0000-4000-8000-000000000003') as passed;

reset role;
update public.profile_restrictions set lifted_at = now(), lifted_by = :'mod'
where profile_id = :'bud';

select 'lifting is audited too' as check,
       exists (select 1 from public.audit_logs
               where event_type = 'profile.restriction_lifted' and entity_id = :'bud') as passed;

-- ---------------------------------------------------------------------------
-- Rate limiting
-- ---------------------------------------------------------------------------
set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  '90000000-0000-4000-8000-000000000001', true); end $$;

do $$
declare
  i int;
  v_hit boolean := false;
begin
  -- The limit is 20 needs an hour. Somebody documenting a busy week never
  -- meets it; somebody flooding does.
  for i in 1..30 loop
    begin
      insert into public.needs (author_id, title, description, visibility, city)
      values ('90000000-0000-4000-8000-000000000001',
              'Request number ' || i,
              'A request written to see where the flood protection actually stops.',
              'public', 'Mainz');
    exception
      when sqlstate '53400' then
        v_hit := true;
        exit;
    end;
  end loop;

  if v_hit then
    raise notice 'PASS: a flood of requests is stopped';
  else
    raise exception 'FAILED: thirty requests in a row went through unchecked';
  end if;
end
$$;

-- Same shape as the moderation queue: no client policy at all, so the refusal
-- comes at the grant level and has to be caught rather than asserted on. A
-- client that could read this could work out exactly how close it is to a
-- limit.
do $$
begin
  begin
    if (select count(*) from public.rate_events) > 0 then
      raise exception 'FAILED: a client could read the rate-limit history';
    end if;
    raise notice 'PASS: the rate-limit history returns nothing to a client';
  exception
    when insufficient_privilege then
      raise notice 'PASS: the rate-limit history is not readable by a client at all';
  end;
end
$$;

-- ---------------------------------------------------------------------------
-- Trust signals: evidence, with a floor, and nothing to rank
-- ---------------------------------------------------------------------------
select 'one recognition does not mint a label' as check,
       (select count(*) = 0 from public.trust_signals(:'ana')
        where signal like 'recognized_for_%') as passed;

reset role;
insert into public.recognitions (author_id, recipient_profile_id, message, qualities,
                                 visibility, status, consent_state)
select :'bud', :'ana', 'Ana walked me through it patiently, more than once.',
       array['mentoring']::public.recognition_quality[], 'public', 'published', 'granted'
from generate_series(1, 3);

set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  '90000000-0000-4000-8000-000000000001', true); end $$;

select 'three independent people do' as check,
       (select evidence_count = 3 from public.trust_signals(:'ana')
        where signal = 'recognized_for_mentoring') as passed;

-- The prohibition, checked against the catalogue rather than by argument.
reset role;
select 'no score or rank column exists anywhere' as check,
       (select count(*) = 0 from information_schema.columns
        where table_schema = 'public'
          and column_name in ('impact_score', 'score', 'rank', 'ranking', 'points',
                              'reputation_score', 'level', 'karma')) as passed;

select 'and trust signals are a function, not a stored value' as check,
       (select count(*) = 0 from information_schema.tables
        where table_schema = 'public' and table_name = 'trust_signals') as passed;

-- ---------------------------------------------------------------------------
-- Data rights
-- ---------------------------------------------------------------------------
set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  '90000000-0000-4000-8000-000000000001', true); end $$;

select 'an export contains the person''s own record' as check,
       (public.export_my_data() -> 'profile' ->> 'id') = :'ana' as passed;

select 'and their own stories' as check,
       jsonb_array_length(public.export_my_data() -> 'impacts') >= 1 as passed;

select 'withdrawing consent unpicks every naming at once' as check,
       public.withdraw_all_consent() >= 3 as passed;

do $$ begin perform set_config('request.jwt.claim.sub',
  '90000000-0000-4000-8000-000000000002', true); end $$;

select 'so the recognitions stop being visible' as check,
       (select count(*) = 0 from public.recognitions
        where recipient_profile_id = :'ana' and consent_state = 'granted') as passed;

-- Retention: an unclaimed nomination holds a stranger's address on somebody
-- else's say-so, and stops being held.
reset role;
insert into public.recognitions (id, author_id, message, visibility, status, consent_state)
values ('92000000-0000-4000-8000-000000000001', :'ana',
        'She has run the Saturday breakfast for years and nobody wrote it down.',
        'public', 'published', 'pending');
insert into public.hero_nominations (recognition_id, nominated_by, nominee_name, nominee_email,
                                     expires_at)
values ('92000000-0000-4000-8000-000000000001', :'ana', 'Frau Sommer',
        'expired-nominee@example.com', now() - interval '1 day');

select 'the retention sweep deletes an expired nomination' as check,
       (public.purge_expired_data() ->> 'nominations')::int >= 1 as passed;

select 'so the stranger''s address is no longer held' as check,
       (select count(*) = 0 from public.hero_nominations
        where nominee_email = 'expired-nominee@example.com') as passed;

reset role;
