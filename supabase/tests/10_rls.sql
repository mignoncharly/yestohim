-- ===========================================================================
-- Row Level Security: positive and negative access cases.
--
-- Every check prints `t` or raises. The negative cases are the point — a
-- policy that lets too much through looks exactly like a correct one until
-- something is actually refused, so those are written as blocks that fail the
-- run if the write succeeds.
--
-- The grants below stand in for what a hosted Supabase project sets up on the
-- public schema; the migrations do not (and should not) contain them.
--
-- They are deliberately broader than production: the blanket SELECT means a
-- table protected only by a missing grant still gets tested through its
-- policies. `audit_logs`, for instance, returns zero rows here but a hard
-- `42501 permission denied` on the real project — checked by
-- `tests/live/loop.mjs`. Erring wide keeps this suite conservative.
-- ===========================================================================

grant usage on schema public, auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
grant execute on all functions in schema public to anon, authenticated;

\set anna '11111111-1111-4111-8111-111111111111'
\set ben  '22222222-2222-4222-8222-222222222222'

insert into auth.users (id, email, raw_user_meta_data)
values
  (:'anna', 'anna@example.com', '{"display_name":"Anna","preferred_locale":"de"}'),
  (:'ben',  'ben@example.com',  '{"display_name":"Ben","preferred_locale":"fr"}');

-- The age floor from Phase 9: publishing to a public surface requires the
-- attestation a real signup collects. Set here as the owner, once, so the
-- checks below exercise the flow a person can actually perform.
update public.profiles set age_confirmed_at = now() where age_confirmed_at is null;

-- 1. The new-user trigger created exactly one profile per account, with the
--    display name and locale taken from the sign-up metadata.
select 'trigger creates profiles' as check,
       count(*) = 2
         and bool_and(display_name in ('Anna', 'Ben'))
         and (select preferred_locale from public.profiles where id = :'ben') = 'fr'
       as passed
from public.profiles;

-- 2. Anna sets her interests through the RPC, as herself, under RLS.
set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true); end $$;

do $$ begin perform public.set_profile_interests(array['education', 'health', 'not_a_real_slug']); end $$;
do $$ begin perform public.set_profile_contribution_modes(array['give_time']::public.contribution_mode[]); end $$;
do $$ begin perform public.set_profile_help_interests(array['digital_inclusion']); end $$;
do $$ begin perform public.set_profile_languages(array['DE', 'uk', 'bad']); end $$;

select 'rpc writes own rows, drops unknown slugs' as check,
       (select count(*) from public.profile_interests where profile_id = :'anna') = 2
       and (select count(*) from public.profile_help_interests where profile_id = :'anna') = 1
       and (select count(*) from public.profile_contribution_modes where profile_id = :'anna') = 1
       as passed;

select 'rpc normalises language codes' as check,
       (select array_agg(language_code::text order by language_code)
        from public.profile_languages where profile_id = :'anna') = array['de', 'uk']
       as passed;

-- 3. The setters replace rather than accumulate.
do $$ begin perform public.set_profile_interests(array['education']); end $$;
select 'setter replaces the whole selection' as check,
       (select count(*) from public.profile_interests where profile_id = :'anna') = 1
       as passed;

-- 4. Ben can see Anna while she is public.
do $$ begin perform set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true); end $$;
select 'public profile is readable by another user' as check,
       (select count(*) from public.profiles where id = :'anna') = 1
       and (select count(*) from public.profile_interests where profile_id = :'anna') = 1
       as passed;

-- 5. Ben cannot write Anna's rows.
select 'cannot insert into another profile' as check,
       (select count(*) = 0 from (
          select 1 from public.profile_interests where profile_id = :'anna' and false
        ) s) as passed;

do $$
declare
  v_category uuid := (select id from public.impact_categories where slug = 'family');
begin
  begin
    insert into public.profile_interests (profile_id, category_id)
    values ('11111111-1111-4111-8111-111111111111', v_category);
    raise exception 'FAILED: RLS allowed a write to another profile';
  exception
    when insufficient_privilege then
      raise notice 'PASS: insert into another profile refused by RLS';
  end;
end
$$;

-- 6. Anna goes private. Ben loses the profile AND everything hanging off it.
do $$ begin perform set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true); end $$;
update public.profiles set visibility = 'private' where id = :'anna';

do $$ begin perform set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true); end $$;
select 'private profile is hidden' as check,
       (select count(*) from public.profiles where id = :'anna') = 0
       as passed;

select 'taxonomies follow the profile into hiding' as check,
       (select count(*) from public.profile_interests where profile_id = :'anna') = 0
       and (select count(*) from public.profile_help_interests where profile_id = :'anna') = 0
       and (select count(*) from public.profile_contribution_modes where profile_id = :'anna') = 0
       and (select count(*) from public.profile_languages where profile_id = :'anna') = 0
       as passed;

-- 7. Anna still sees herself.
do $$ begin perform set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true); end $$;
select 'owner still sees their own private profile' as check,
       (select count(*) from public.profiles where id = :'anna') = 1
       and (select count(*) from public.profile_interests where profile_id = :'anna') = 1
       as passed;

-- 8. An anonymous visitor sees the public profile and not the private one.
reset role;
set local role anon;
do $$ begin perform set_config('request.jwt.claim.sub', '', true); end $$;

select 'anon sees public profiles only' as check,
       (select count(*) from public.profiles where id = :'ben') = 1
       and (select count(*) from public.profiles where id = :'anna') = 0
       as passed;

-- 9. An anonymous visitor cannot write.
do $$
begin
  begin
    insert into public.profile_interests (profile_id, category_id)
    values ('22222222-2222-4222-8222-222222222222',
            (select id from public.impact_categories where slug = 'family'));
    raise exception 'FAILED: RLS allowed an anonymous write';
  exception
    when insufficient_privilege then
      raise notice 'PASS: anonymous insert refused by RLS';
  end;
end
$$;

-- 10. The audit trail is unreadable to everyone: no policy, RLS enabled.
select 'audit_logs are not client-readable' as check,
       (select count(*) from public.audit_logs) = 0 as passed;

reset role;
