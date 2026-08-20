-- ===========================================================================
-- Impact Stories: privacy modes, trust state and consent.
--
-- The claims this file exists to prove are the ones the product makes to
-- strangers about other people's lives:
--
--   * an author cannot confirm their own story;
--   * "confirmed by the beneficiary" means a named, consenting beneficiary
--     actually pressed the button;
--   * withdrawing consent removes the name AND the confirmation resting on it;
--   * an anonymous beneficiary cannot be identified from the row at all;
--   * a private story is not readable, and neither are its photos.
--
-- Negative cases are written so that a permissive policy fails the run.
-- ===========================================================================

grant usage on schema public, auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
grant execute on all functions in schema public to anon, authenticated;

-- Re-apply the Phase 1 revokes: the blanket grant above is a stand-in for
-- Supabase defaults and must not hand out the privileged helpers.
revoke execute on function public.record_audit_event(text, text, uuid, text, text, jsonb)
  from anon, authenticated;

\set karl '33333333-3333-4333-8333-333333333333'
\set mona '44444444-4444-4444-8444-444444444444'
\set ines '55555555-5555-4555-8555-555555555555'

insert into auth.users (id, email, raw_user_meta_data) values
  (:'karl', 'karl@example.com', '{"display_name":"Karl"}'),
  (:'mona', 'mona@example.com', '{"display_name":"Mona"}'),
  (:'ines', 'ines@example.com', '{"display_name":"Ines"}');

-- The age floor from Phase 9: publishing to a public surface requires the
-- attestation a real signup collects. Set here as the owner, once, so the
-- checks below exercise the flow a person can actually perform.
update public.profiles set age_confirmed_at = now() where age_confirmed_at is null;

set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  '33333333-3333-4333-8333-333333333333', true); end $$;

-- Karl documents helping Mona with a school registration.
insert into public.impacts (id, author_id, title, story, visibility, status)
values (
  '99999999-9999-4999-8999-999999999999',
  :'karl',
  'School registration for a newly arrived family',
  'We sat down together and worked through the registration forms for the local school.',
  'public',
  'published'
);

select 'publishing stamps published_at' as check,
       (select published_at is not null from public.impacts
        where id = '99999999-9999-4999-8999-999999999999') as passed;

-- Mona is named as the beneficiary, with consent still pending.
insert into public.impact_beneficiaries
  (impact_id, beneficiary_type, beneficiary_profile_id, is_anonymous, consent_state)
values
  ('99999999-9999-4999-8999-999999999999', 'family', :'mona', false, 'pending');

-- 1. The author cannot promote their own story, by any route.
do $$
begin
  begin
    perform public.confirm_impact('99999999-9999-4999-8999-999999999999',
                                  'beneficiary_confirmed');
    raise exception 'FAILED: the author confirmed their own story';
  exception
    when insufficient_privilege then
      raise notice 'PASS: author cannot confirm their own story';
  end;
end
$$;

do $$
begin
  begin
    update public.impacts set trust_state = 'beneficiary_confirmed'
    where id = '99999999-9999-4999-8999-999999999999';
    raise exception 'FAILED: trust_state was writable directly';
  exception
    when insufficient_privilege then
      raise notice 'PASS: direct trust_state write refused by the guard trigger';
  end;
end
$$;

-- 2. The author cannot grant consent on Mona's behalf.
do $$
begin
  begin
    update public.impact_beneficiaries set consent_state = 'granted'
    where impact_id = '99999999-9999-4999-8999-999999999999';
    raise exception 'FAILED: the author granted consent for someone else';
  exception
    when insufficient_privilege then
      raise notice 'PASS: author cannot consent on a beneficiary''s behalf';
  end;
end
$$;

-- 3. A stranger cannot confirm either, even after consent exists.
do $$ begin perform set_config('request.jwt.claim.sub',
  '44444444-4444-4444-8444-444444444444', true); end $$;

update public.impact_beneficiaries set consent_state = 'granted'
where impact_id = '99999999-9999-4999-8999-999999999999';

select 'the named person can grant their own consent' as check,
       (select consent_state = 'granted' from public.impact_beneficiaries
        where impact_id = '99999999-9999-4999-8999-999999999999') as passed;

do $$ begin perform set_config('request.jwt.claim.sub',
  '55555555-5555-4555-8555-555555555555', true); end $$;

do $$
begin
  begin
    perform public.confirm_impact('99999999-9999-4999-8999-999999999999',
                                  'beneficiary_confirmed');
    raise exception 'FAILED: an unrelated user confirmed a story';
  exception
    when insufficient_privilege then
      raise notice 'PASS: an unrelated user cannot confirm';
  end;
end
$$;

-- 4. The consenting beneficiary can.
do $$ begin perform set_config('request.jwt.claim.sub',
  '44444444-4444-4444-8444-444444444444', true); end $$;

select 'the consenting beneficiary can confirm' as check,
       public.confirm_impact('99999999-9999-4999-8999-999999999999',
                             'beneficiary_confirmed') = 'beneficiary_confirmed'
       as passed;

-- Checked as the owner, not as `authenticated`: clients cannot read the audit
-- trail at all (10_rls.sql proves that), so asking this question in the
-- caller's own role would answer "no rows" no matter what the trigger did.
reset role;
select 'the confirmation is audited' as check,
       exists (
         select 1 from public.audit_logs
         where event_type = 'impact.trust_state.changed'
           and entity_id = '99999999-9999-4999-8999-999999999999'
           and to_state = 'beneficiary_confirmed'
           and actor_id = '44444444-4444-4444-8444-444444444444'
       ) as passed;
set local role authenticated;

-- 5. organization_confirmed is refused: organizations arrive in Phase 12, and
--    the strongest-sounding state must not be the unguarded one.
do $$
begin
  begin
    perform public.confirm_impact('99999999-9999-4999-8999-999999999999',
                                  'organization_confirmed');
    raise exception 'FAILED: organization_confirmed was reachable';
  exception
    when insufficient_privilege then
      raise notice 'PASS: organization_confirmed is not reachable yet';
  end;
end
$$;

-- 6. Withdrawing consent removes the name and the confirmation together.
update public.impact_beneficiaries set consent_state = 'withdrawn'
where impact_id = '99999999-9999-4999-8999-999999999999';

select 'withdrawal strips identity from the beneficiary row' as check,
       (select beneficiary_profile_id is null and label is null and is_anonymous
        from public.impact_beneficiaries
        where impact_id = '99999999-9999-4999-8999-999999999999') as passed;

select 'withdrawal resets the trust state it supported' as check,
       (select trust_state = 'self_reported' from public.impacts
        where id = '99999999-9999-4999-8999-999999999999') as passed;

-- 7. A private story and its photos are invisible to everyone else.
do $$ begin perform set_config('request.jwt.claim.sub',
  '33333333-3333-4333-8333-333333333333', true); end $$;

insert into public.impacts (id, author_id, title, story, visibility, status)
values (
  '88888888-8888-4888-8888-888888888888',
  :'karl',
  'A quiet afternoon helping a neighbour',
  'Something private that is nobody else''s business.',
  'private',
  'published'
);

insert into public.impact_media (impact_id, storage_path, mime_type, byte_size, alt_text)
values (
  '88888888-8888-4888-8888-888888888888',
  '33333333-3333-4333-8333-333333333333/private-photo.jpg',
  'image/jpeg',
  1024,
  'A photograph'
);

do $$ begin perform set_config('request.jwt.claim.sub',
  '55555555-5555-4555-8555-555555555555', true); end $$;

select 'a private story is not readable by others' as check,
       (select count(*) = 0 from public.impacts
        where id = '88888888-8888-4888-8888-888888888888') as passed;

select 'photos are not readable when the story is not' as check,
       (select count(*) = 0 from public.impact_media
        where impact_id = '88888888-8888-4888-8888-888888888888') as passed;

-- 8. A draft is not readable either, and cannot be confirmed.
do $$ begin perform set_config('request.jwt.claim.sub',
  '33333333-3333-4333-8333-333333333333', true); end $$;

insert into public.impacts (id, author_id, title, story, visibility, status)
values (
  '77777777-7777-4777-8777-777777777777',
  :'karl', 'An unfinished draft',
  'Still being written and not shared with anyone yet.',
  'public', 'draft'
);

do $$ begin perform set_config('request.jwt.claim.sub',
  '55555555-5555-4555-8555-555555555555', true); end $$;

select 'a public draft is still not readable' as check,
       (select count(*) = 0 from public.impacts
        where id = '77777777-7777-4777-8777-777777777777') as passed;

-- 9. Recognition: the author writes, the recipient consents.
do $$ begin perform set_config('request.jwt.claim.sub',
  '44444444-4444-4444-8444-444444444444', true); end $$;

insert into public.recognitions
  (id, author_id, recipient_profile_id, message, qualities, visibility, status)
values (
  '66666666-6666-4666-8666-666666666666',
  :'mona', :'karl',
  'Karl helped me understand the German school registration process.',
  array['helpfulness', 'knowledge']::public.recognition_quality[],
  'public', 'published'
);

do $$
begin
  begin
    update public.recognitions set consent_state = 'granted'
    where id = '66666666-6666-4666-8666-666666666666';
    raise exception 'FAILED: the author consented on the recipient''s behalf';
  exception
    when insufficient_privilege then
      raise notice 'PASS: recognition author cannot self-consent';
  end;
end
$$;

do $$ begin perform set_config('request.jwt.claim.sub',
  '33333333-3333-4333-8333-333333333333', true); end $$;

do $$
begin
  begin
    update public.recognitions set message = 'Karl is wonderful, says Karl.'
    where id = '66666666-6666-4666-8666-666666666666';
    raise exception 'FAILED: the recipient rewrote the recognition';
  exception
    when insufficient_privilege then
      raise notice 'PASS: recognition recipient cannot edit the words';
  end;
end
$$;

update public.recognitions set consent_state = 'granted'
where id = '66666666-6666-4666-8666-666666666666';

select 'the recipient can grant consent' as check,
       (select consent_state = 'granted' from public.recognitions
        where id = '66666666-6666-4666-8666-666666666666') as passed;

-- 10. Nothing about a named person is public before consent, and withdrawal
--     takes it back out of view.
do $$ begin perform set_config('request.jwt.claim.sub', '', true); end $$;
reset role;
set local role anon;

select 'a consented public recognition is visible' as check,
       (select count(*) = 1 from public.recognitions
        where id = '66666666-6666-4666-8666-666666666666') as passed;

reset role;
set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  '33333333-3333-4333-8333-333333333333', true); end $$;

update public.recognitions set consent_state = 'withdrawn'
where id = '66666666-6666-4666-8666-666666666666';

do $$ begin perform set_config('request.jwt.claim.sub', '', true); end $$;
reset role;
set local role anon;

select 'withdrawing consent hides the recognition again' as check,
       (select count(*) = 0 from public.recognitions
        where id = '66666666-6666-4666-8666-666666666666') as passed;

-- 11. An anonymous beneficiary row cannot physically carry identity.
reset role;
set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  '33333333-3333-4333-8333-333333333333', true); end $$;

do $$
begin
  begin
    insert into public.impact_beneficiaries
      (impact_id, beneficiary_type, beneficiary_profile_id, is_anonymous, consent_state)
    values ('99999999-9999-4999-8999-999999999999', 'individual',
            '44444444-4444-4444-8444-444444444444', true, 'granted');
    raise exception 'FAILED: an anonymous beneficiary carried a profile id';
  exception
    when check_violation then
      raise notice 'PASS: anonymity is structural, not a query filter';
  end;
end
$$;

reset role;
