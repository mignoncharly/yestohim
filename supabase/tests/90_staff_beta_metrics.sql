-- ===========================================================================
-- Staff, the closed beta, and metrics.
--
-- This phase adds the first privilege in the schema that is not "you wrote
-- this". That is the thing worth testing hardest — not that a moderator can
-- work, but that the power stops exactly where it was drawn: no reading
-- resolved cases, no self-appointment, no reading the guest list, and every
-- look at somebody's content written down.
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
grant select on public.moderation_cases to authenticated;
revoke all on public.rate_events from anon, authenticated;
revoke all on public.beta_invitations from anon, authenticated;
revoke insert, update, delete on public.platform_staff from anon, authenticated;
grant select on public.platform_staff to authenticated;
revoke insert, update, delete on public.platform_settings from anon, authenticated;
grant select on public.platform_settings to authenticated;

\set author '95000000-0000-4000-8000-000000000001'
\set nosy   '95000000-0000-4000-8000-000000000002'
\set mod    '95000000-0000-4000-8000-000000000003'
\set boss   '95000000-0000-4000-8000-000000000004'

insert into auth.users (id, email, raw_user_meta_data) values
  (:'author', 'staff-author@example.com', '{"display_name":"Author"}'),
  (:'nosy',   'staff-nosy@example.com',   '{"display_name":"Nosy"}'),
  (:'mod',    'staff-mod@example.com',    '{"display_name":"Mod"}'),
  (:'boss',   'staff-boss@example.com',   '{"display_name":"Boss"}');

update public.profiles set age_confirmed_at = now() where age_confirmed_at is null;

insert into public.platform_staff (profile_id, role) values
  (:'mod', 'moderator'),
  (:'boss', 'admin');

-- A public story, and a report against it, so there is a case to review.
insert into public.impacts (id, author_id, title, story, visibility, status)
values ('95000000-0000-4000-8000-0000000000aa', :'author',
        'A story somebody objected to',
        'The text a moderator will need to read in order to decide anything.',
        'public', 'published');

-- ---------------------------------------------------------------------------
-- Nobody appoints themselves
-- ---------------------------------------------------------------------------
set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  '95000000-0000-4000-8000-000000000002', true); end $$;

do $$
begin
  begin
    insert into public.platform_staff (profile_id, role)
    values ('95000000-0000-4000-8000-000000000002', 'admin');
    raise exception 'FAILED: an ordinary account made itself an administrator';
  exception
    when insufficient_privilege then
      raise notice 'PASS: staff membership cannot be granted from a client';
  end;
end
$$;

do $$
begin
  if public.is_platform_staff() then
    raise exception 'FAILED: a non-staff account reports itself as staff';
  end if;
  raise notice 'PASS: an ordinary account is not staff';
end
$$;

-- The guest list is nobody's business, including a curious member's.
do $$
declare
  v_count integer;
begin
  begin
    select count(*) into v_count from public.beta_invitations;
    if v_count > 0 then
      raise exception 'FAILED: an ordinary account read the invitation list';
    end if;
    raise notice 'PASS: the invitation list reads as empty';
  exception
    when insufficient_privilege then
      raise notice 'PASS: the invitation list is not readable at all';
  end;
end
$$;

-- ---------------------------------------------------------------------------
-- Reporting opens a case
-- ---------------------------------------------------------------------------
select public.file_report('impact'::public.entity_type,
                          '95000000-0000-4000-8000-0000000000aa'::uuid,
                          'harassment'::public.report_reason,
                          'This is abusive.');

-- The reporter cannot watch the queue they just added to. RLS filters rather
-- than refuses, so the absence shows up as an empty result, not an error.
do $$
declare
  v_count integer;
begin
  select count(*) into v_count from public.moderation_cases
  where entity_id = '95000000-0000-4000-8000-0000000000aa';
  if v_count <> 0 then
    raise exception 'FAILED: the reporter can read the case queue (%)', v_count;
  end if;
  raise notice 'PASS: reporting something does not open the queue to you';
exception
  when insufficient_privilege then
    raise notice 'PASS: the reporter cannot read the case queue at all';
end
$$;

reset role;
do $$
declare
  v_count integer;
begin
  select count(*) into v_count from public.moderation_cases
  where entity_id = '95000000-0000-4000-8000-0000000000aa';
  if v_count <> 1 then
    raise exception 'FAILED: reporting did not open exactly one case (%)', v_count;
  end if;
  raise notice 'PASS: a report opens a case';
end
$$;
set local role authenticated;

-- ---------------------------------------------------------------------------
-- What a moderator can and cannot do
-- ---------------------------------------------------------------------------
do $$ begin perform set_config('request.jwt.claim.sub',
  '95000000-0000-4000-8000-000000000003', true); end $$;

do $$
declare
  v_count integer;
begin
  select count(*) into v_count from public.moderation_cases
  where entity_id = '95000000-0000-4000-8000-0000000000aa';
  if v_count <> 1 then
    raise exception 'FAILED: a moderator cannot see the open case (%)', v_count;
  end if;
  raise notice 'PASS: a moderator can see the queue';
end
$$;

do $$
declare
  v_case uuid;
  v_body text;
begin
  select id into v_case from public.moderation_cases
  where entity_id = '95000000-0000-4000-8000-0000000000aa';

  select body into v_body from public.moderation_case_subject(v_case);
  if v_body is null or v_body not like '%moderator will need to read%' then
    raise exception 'FAILED: the case subject did not return the content';
  end if;
  raise notice 'PASS: a moderator can read the content a case is about';
end
$$;

-- Checked outside the moderator's role: the audit trail is not client-readable,
-- which is the point of it. A moderator who could edit the record of what they
-- looked at would not be leaving a record.
reset role;
do $$
declare
  v_audit integer;
begin
  select count(*) into v_audit from public.audit_logs
  where event_type = 'moderation.subject_viewed'
    and actor_id = '95000000-0000-4000-8000-000000000003';
  if v_audit <> 1 then
    raise exception 'FAILED: looking was not written down (% entries)', v_audit;
  end if;
  raise notice 'PASS: the look is logged against the moderator';
end
$$;
set local role authenticated;

-- The moderator's ordinary reading rights are unchanged: staff is a key to
-- the queue, not to the database.
do $$ begin perform set_config('request.jwt.claim.sub',
  '95000000-0000-4000-8000-000000000001', true); end $$;
insert into public.impacts (id, author_id, title, story, visibility, status)
values ('95000000-0000-4000-8000-0000000000bb', :'author',
        'A private story nobody reported',
        'Nothing about this story is any of a moderator''s business.',
        'private', 'published');

do $$ begin perform set_config('request.jwt.claim.sub',
  '95000000-0000-4000-8000-000000000003', true); end $$;

do $$
declare
  v_count integer;
begin
  select count(*) into v_count from public.impacts
  where id = '95000000-0000-4000-8000-0000000000bb';
  if v_count <> 0 then
    raise exception 'FAILED: a moderator can read unreported private content';
  end if;
  raise notice 'PASS: staff grants no general read over private content';
end
$$;

-- ---------------------------------------------------------------------------
-- Disposing of a case
-- ---------------------------------------------------------------------------
do $$
declare
  v_case uuid;
  v_status public.content_status;
  v_report public.report_status;
begin
  select id into v_case from public.moderation_cases
  where entity_id = '95000000-0000-4000-8000-0000000000aa';

  perform public.resolve_moderation_case(v_case, 'resolved', 'remove_content',
                                         'Removed after review.');

  select status into v_status from public.impacts
  where id = '95000000-0000-4000-8000-0000000000aa';
  if v_status <> 'removed' then
    raise exception 'FAILED: the content was not removed (%)', v_status;
  end if;
  raise notice 'PASS: resolving with remove_content removes the content';

  select status into v_report from public.reports
  where entity_id = '95000000-0000-4000-8000-0000000000aa';
  if v_report <> 'resolved' then
    raise exception 'FAILED: the report was left open (%)', v_report;
  end if;
  raise notice 'PASS: the report that produced it is answered too';
end
$$;

-- A closed case stops being a window onto the content.
do $$
declare
  v_case uuid;
  v_body text;
begin
  select id into v_case from public.moderation_cases
  where entity_id = '95000000-0000-4000-8000-0000000000aa';
  begin
    select body into v_body from public.moderation_case_subject(v_case);
    raise exception 'FAILED: a resolved case still exposes the content';
  exception
    when insufficient_privilege then
      raise notice 'PASS: a closed case can no longer be read through';
  end;
end
$$;

-- And an ordinary account cannot dispose of anything.
do $$ begin perform set_config('request.jwt.claim.sub',
  '95000000-0000-4000-8000-000000000002', true); end $$;

do $$
declare
  v_case uuid;
begin
  select id into v_case from public.moderation_cases limit 1;
  begin
    perform public.resolve_moderation_case(v_case, 'dismissed', 'none', 'Nothing to see.');
    raise exception 'FAILED: a non-moderator resolved a case';
  exception
    when insufficient_privilege then
      raise notice 'PASS: only staff can dispose of a case';
  end;
end
$$;

do $$
declare
  v_case uuid;
begin
  select id into v_case from public.moderation_cases limit 1;
  begin
    perform public.moderation_case_subject(v_case);
    raise exception 'FAILED: a non-moderator read the content behind a case';
  exception
    when insufficient_privilege then
      raise notice 'PASS: and only staff can read through one';
  end;
end
$$;

-- ---------------------------------------------------------------------------
-- The closed beta
-- ---------------------------------------------------------------------------
reset role;
insert into public.beta_invitations (email) values ('staff-author@example.com');

set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  '95000000-0000-4000-8000-000000000001', true); end $$;

do $$
begin
  if not public.has_beta_access() then
    raise exception 'FAILED: an invited account was refused';
  end if;
  raise notice 'PASS: an invited address is admitted';
end
$$;

reset role;
do $$
declare
  v_claimed timestamptz;
begin
  select claimed_at into v_claimed from public.beta_invitations
  where email = 'staff-author@example.com';
  if v_claimed is null then
    raise exception 'FAILED: arriving did not claim the invitation';
  end if;
  raise notice 'PASS: arriving claims the invitation, so reach is countable';
end
$$;

set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  '95000000-0000-4000-8000-000000000002', true); end $$;

do $$
begin
  if public.has_beta_access() then
    raise exception 'FAILED: an uninvited account was admitted to a closed beta';
  end if;
  raise notice 'PASS: an uninvited address is not';
end
$$;

do $$ begin perform set_config('request.jwt.claim.sub',
  '95000000-0000-4000-8000-000000000003', true); end $$;
do $$
begin
  if not public.has_beta_access() then
    raise exception 'FAILED: staff cannot get in to moderate the beta';
  end if;
  raise notice 'PASS: staff are admitted without an invitation';
end
$$;

-- Ending the beta ends the guest list's authority.
reset role;
update public.platform_settings set closed_beta = false where id;
set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  '95000000-0000-4000-8000-000000000002', true); end $$;
do $$
begin
  if not public.has_beta_access() then
    raise exception 'FAILED: the beta switch does not open the door';
  end if;
  raise notice 'PASS: turning the beta off admits everybody';
end
$$;
reset role;
update public.platform_settings set closed_beta = true where id;

-- Nobody flips that switch from a client.
set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  '95000000-0000-4000-8000-000000000002', true); end $$;
do $$
declare
  v_open boolean;
begin
  begin
    update public.platform_settings set closed_beta = false where id;
  exception
    when insufficient_privilege then
      raise notice 'PASS: the beta switch is not writable from a client';
      return;
  end;
  select closed_beta into v_open from public.platform_settings where id;
  if v_open = false then
    raise exception 'FAILED: an ordinary account ended the closed beta';
  end if;
  raise notice 'PASS: the beta switch is not writable from a client';
end
$$;

-- ---------------------------------------------------------------------------
-- Metrics
-- ---------------------------------------------------------------------------
do $$
declare
  v_count integer;
begin
  select count(*) into v_count
  from public.product_metrics(now() - interval '1 day', now() + interval '1 day');
  if v_count <> 0 then
    raise exception 'FAILED: an ordinary account read the product metrics (% rows)', v_count;
  end if;
  raise notice 'PASS: metrics are empty for a non-administrator';
end
$$;

do $$ begin perform set_config('request.jwt.claim.sub',
  '95000000-0000-4000-8000-000000000003', true); end $$;
do $$
declare
  v_count integer;
begin
  select count(*) into v_count
  from public.product_metrics(now() - interval '1 day', now() + interval '1 day');
  if v_count <> 0 then
    raise exception 'FAILED: a moderator read the product metrics';
  end if;
  raise notice 'PASS: moderating a queue does not come with the numbers';
end
$$;

do $$ begin perform set_config('request.jwt.claim.sub',
  '95000000-0000-4000-8000-000000000004', true); end $$;
do $$
declare
  v_signups bigint;
  v_invited bigint;
  v_rows integer;
begin
  select count(*) into v_rows
  from public.product_metrics(now() - interval '1 day', now() + interval '1 day');
  if v_rows < 16 then
    raise exception 'FAILED: the metric set is incomplete (% rows)', v_rows;
  end if;

  select value into v_signups
  from public.product_metrics(now() - interval '1 day', now() + interval '1 day')
  where metric = 'signup_completed';
  if v_signups < 4 then
    raise exception 'FAILED: signups were not counted (%)', v_signups;
  end if;
  raise notice 'PASS: an administrator gets the counts';

  select value into v_invited
  from public.product_metrics(now() - interval '1 day', now() + interval '1 day')
  where metric = 'beta_claimed';
  if v_invited <> 1 then
    raise exception 'FAILED: beta reach was miscounted (%)', v_invited;
  end if;
  raise notice 'PASS: beta reach is countable from claims';
end
$$;

-- A window that excludes everything reports zero rather than everything.
do $$
declare
  v_signups bigint;
begin
  select value into v_signups
  from public.product_metrics(now() - interval '90 days', now() - interval '60 days')
  where metric = 'signup_completed';
  if v_signups <> 0 then
    raise exception 'FAILED: the window is not respected (%)', v_signups;
  end if;
  raise notice 'PASS: the window bounds the counts';
end
$$;

-- The loop health check keeps its denominators.
do $$
declare
  v_row record;
begin
  for v_row in
    select * from public.loop_health(now() - interval '1 day', now() + interval '1 day')
  loop
    if v_row.denominator is null then
      raise exception 'FAILED: % reported a ratio with no denominator', v_row.stage;
    end if;
    if v_row.numerator > v_row.denominator then
      raise exception 'FAILED: % is more than all of itself (%/%)',
        v_row.stage, v_row.numerator, v_row.denominator;
    end if;
  end loop;
  raise notice 'PASS: every loop stage reports its denominator';
end
$$;

-- ---------------------------------------------------------------------------
-- Moderating does not cost you the right to leave
--
-- The regression: a resolved case names its reviewer, deleting the reviewer's
-- account nulls that column, and a table check that re-validated the otherwise
-- untouched row aborted the whole delete. Somebody who had ever moderated
-- anything could not erase their account.
-- ---------------------------------------------------------------------------
reset role;
do $$
begin
  delete from auth.users where id = '95000000-0000-4000-8000-000000000003';
  raise notice 'PASS: a moderator who has decided a case can still be deleted';
exception
  when check_violation then
    raise exception 'FAILED: deciding a case made the moderator undeletable';
end
$$;

do $$
declare
  v_status public.report_status;
  v_reviewer uuid;
begin
  select status, reviewed_by into v_status, v_reviewer
  from public.moderation_cases
  where entity_id = '95000000-0000-4000-8000-0000000000aa';
  if v_status is not null and v_status <> 'resolved' then
    raise exception 'FAILED: erasing the reviewer undid their decision (%)', v_status;
  end if;
  if v_reviewer is not null then
    raise exception 'FAILED: the reviewer was not erased from the case';
  end if;
  raise notice 'PASS: the decision survives them, unattributed';
end
$$;

-- Deciding without a name is still impossible.
do $$
declare
  v_case uuid;
begin
  insert into public.moderation_cases (entity_type, entity_id, reason, status)
  values ('impact', '95000000-0000-4000-8000-0000000000bb', 'spam', 'resolved')
  returning id into v_case;
  raise exception 'FAILED: a case was closed with no reviewer named';
exception
  when check_violation then
    raise notice 'PASS: an anonymous disposition is still not a disposition';
end
$$;

-- ---------------------------------------------------------------------------
-- Still no leaderboard
--
-- The same structural check as Phase 9, re-run because this phase is the one
-- that introduces counting. A metric function is the obvious place for a
-- per-person score to appear by accident.
-- ---------------------------------------------------------------------------
do $$
declare
  v_bad text;
begin
  select string_agg(format('%s.%s', table_name, column_name), ', ')
  into v_bad
  from information_schema.columns
  where table_schema = 'public'
    and (column_name like '%score%'
      or column_name like '%rank%'
      or column_name like '%points%'
      or column_name like '%leaderboard%'
      or column_name like '%streak%');
  if v_bad is not null then
    raise exception 'FAILED: a sortable per-person number appeared: %', v_bad;
  end if;
  raise notice 'PASS: nothing in the schema ranks people';
end
$$;

do $$
declare
  v_metrics text;
begin
  select string_agg(metric, ', ') into v_metrics
  from public.product_metrics(now() - interval '1 day', now() + interval '1 day')
  where metric like '%view%' or metric like '%session%'
     or metric like '%scroll%' or metric like '%time_spent%';
  if v_metrics is not null then
    raise exception 'FAILED: attention is being measured: %', v_metrics;
  end if;
  raise notice 'PASS: nothing measures attention';
end
$$;

reset role;
