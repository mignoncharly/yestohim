-- ===========================================================================
-- Connections.
--
-- `visibility_level` carried a fifth value from the first migration with every
-- policy quietly treating it as owner-only. Phase 21 built the graph, and this
-- is where the two claims it makes are held to.
--
-- **The privacy claim.** `connections` now grants an audience, which means a
-- mistake here makes private content readable. Most of this file is about who
-- cannot see a connections-only story: a stranger, somebody who acknowledged
-- but was not acknowledged back, somebody who was blocked, and somebody whose
-- account is no longer active.
--
-- **The product claim.** This is not a follower mechanic. You cannot
-- acknowledge a stranger, nothing counts these rows, and there is no way to
-- read somebody else's list. Those are checked structurally — against the
-- catalogue rather than against behaviour — because the way a follower count
-- arrives is not as a feature somebody argues for. It arrives as a column
-- somebody adds for convenience.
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

\set asker    'f0000000-0000-4000-8000-000000000001'
\set helper   'f0000000-0000-4000-8000-000000000002'
\set stranger 'f0000000-0000-4000-8000-000000000003'

insert into auth.users (id, email, raw_user_meta_data) values
  (:'asker',    'asker-c@example.com',    '{"display_name":"Ada"}'),
  (:'helper',   'helper-c@example.com',   '{"display_name":"Hal"}'),
  (:'stranger', 'stranger-c@example.com', '{"display_name":"Sam"}');

update public.profiles set age_confirmed_at = now() where age_confirmed_at is null;

-- ---------------------------------------------------------------------------
-- Eligibility is earned, never requested
-- ---------------------------------------------------------------------------
set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  'f0000000-0000-4000-8000-000000000001', true); end $$;

select 'you cannot acknowledge somebody you have never dealt with' as check,
       public.may_acknowledge_connection(:'stranger') = false as passed;

select 'and the status of such a person is nothing at all' as check,
       public.connection_status(:'stranger') = 'none' as passed;

-- The gate is a policy, so the refusal is a policy violation rather than
-- something a client could mistake for a validation error it may argue with.
do $$
begin
  begin
    insert into public.connection_acknowledgements (from_profile_id, to_profile_id)
    values ('f0000000-0000-4000-8000-000000000001',
            'f0000000-0000-4000-8000-000000000003');
    raise exception 'FAILED: acknowledged a stranger';
  exception
    when insufficient_privilege then
      raise notice 'PASS: acknowledging a stranger is refused by policy';
  end;
end
$$;

-- Nor can you acknowledge on somebody else's behalf.
do $$
begin
  begin
    insert into public.connection_acknowledgements (from_profile_id, to_profile_id)
    values ('f0000000-0000-4000-8000-000000000002',
            'f0000000-0000-4000-8000-000000000003');
    raise exception 'FAILED: forged an acknowledgement from another person';
  exception
    when insufficient_privilege then
      raise notice 'PASS: you may only acknowledge as yourself';
  end;
end
$$;

-- ---------------------------------------------------------------------------
-- Help that finished is what earns it
-- ---------------------------------------------------------------------------
insert into public.needs (id, author_id, title, description, visibility, city)
values ('f1000000-0000-4000-8000-000000000001', :'asker',
        'Begleitung zum Amt', 'Zwei Seiten Formular und ich möchte nicht allein hin.',
        'public', 'Mainz');

do $$ begin perform set_config('request.jwt.claim.sub',
  'f0000000-0000-4000-8000-000000000002', true); end $$;

insert into public.help_offers (id, need_id, helper_id, message)
values ('f2000000-0000-4000-8000-000000000001',
        'f1000000-0000-4000-8000-000000000001', :'helper', 'Ich komme mit.');

select 'an offer that has not finished earns nothing' as check,
       public.may_acknowledge_connection(:'asker') = false as passed;

-- The workflow, properly: the requester accepts, then it completes.
do $$ begin perform set_config('request.jwt.claim.sub',
  'f0000000-0000-4000-8000-000000000001', true); end $$;
update public.help_offers set status = 'accepted'
where id = 'f2000000-0000-4000-8000-000000000001';

do $$ begin perform set_config('request.jwt.claim.sub',
  'f0000000-0000-4000-8000-000000000002', true); end $$;
update public.help_offers set status = 'in_progress'
where id = 'f2000000-0000-4000-8000-000000000001';
update public.help_offers set status = 'completed'
where id = 'f2000000-0000-4000-8000-000000000001';

select 'help that reached completed earns it, for the helper' as check,
       public.may_acknowledge_connection(:'asker') = true as passed;

do $$ begin perform set_config('request.jwt.claim.sub',
  'f0000000-0000-4000-8000-000000000001', true); end $$;

select 'and for the person who asked' as check,
       public.may_acknowledge_connection(:'helper') = true as passed;

select 'which is where a button first appears' as check,
       public.connection_status(:'helper') = 'eligible' as passed;

-- ---------------------------------------------------------------------------
-- One acknowledgement is not a connection
-- ---------------------------------------------------------------------------
insert into public.connection_acknowledgements (from_profile_id, to_profile_id)
values (:'asker', :'helper');

select 'one side is not a connection' as check,
       public.are_connected(:'asker', :'helper') = false as passed;

select 'and the person who made it is told they are waiting' as check,
       public.connection_status(:'helper') = 'awaiting_them' as passed;

do $$ begin perform set_config('request.jwt.claim.sub',
  'f0000000-0000-4000-8000-000000000002', true); end $$;

select 'while the other is told there is something to answer' as check,
       public.connection_status(:'asker') = 'awaiting_you' as passed;

select 'which is the only reason an acknowledgement is visible at all' as check,
       (select count(*) = 1 from public.pending_acknowledgements()) as passed;

-- A stranger sees neither side of it. An acknowledgement between two other
-- people is not public information.
do $$ begin perform set_config('request.jwt.claim.sub',
  'f0000000-0000-4000-8000-000000000003', true); end $$;

select 'somebody else''s acknowledgement is invisible' as check,
       (select count(*) = 0 from public.connection_acknowledgements) as passed;

-- ---------------------------------------------------------------------------
-- Both sides make it real
-- ---------------------------------------------------------------------------
do $$ begin perform set_config('request.jwt.claim.sub',
  'f0000000-0000-4000-8000-000000000002', true); end $$;

insert into public.connection_acknowledgements (from_profile_id, to_profile_id)
values (:'helper', :'asker');

select 'the second acknowledgement makes the connection' as check,
       public.are_connected(:'asker', :'helper') = true as passed;

select 'and it reads the same from both sides' as check,
       public.connection_status(:'asker') = 'connected' as passed;

select 'it appears in your own list' as check,
       (select count(*) = 1 from public.my_connections()
        where profile_id = :'asker') as passed;

select 'and the waiting list is empty again' as check,
       (select count(*) = 0 from public.pending_acknowledgements()) as passed;

-- ---------------------------------------------------------------------------
-- The fifth privacy mode, made real
-- ---------------------------------------------------------------------------
do $$ begin perform set_config('request.jwt.claim.sub',
  'f0000000-0000-4000-8000-000000000001', true); end $$;

insert into public.impacts (id, author_id, title, story, visibility, status, city)
values ('f3000000-0000-4000-8000-000000000001', :'asker',
        'Was an dem Tag passiert ist',
        'Etwas, das ich nur den Menschen erzählen möchte, mit denen ich das durchgemacht habe.',
        'connections', 'published', 'Mainz');

update public.profiles set visibility = 'connections' where id = :'asker';

do $$ begin perform set_config('request.jwt.claim.sub',
  'f0000000-0000-4000-8000-000000000002', true); end $$;

select 'a connection can read a connections-only story' as check,
       (select count(*) = 1 from public.impacts
        where id = 'f3000000-0000-4000-8000-000000000001') as passed;

select 'and a connections-only profile' as check,
       public.can_read_profile(:'asker') = true as passed;

do $$ begin perform set_config('request.jwt.claim.sub',
  'f0000000-0000-4000-8000-000000000003', true); end $$;

select 'a stranger cannot' as check,
       (select count(*) = 0 from public.impacts
        where id = 'f3000000-0000-4000-8000-000000000001') as passed;

select 'nor read the profile' as check,
       public.can_read_profile(:'asker') = false as passed;

set local role anon;
do $$ begin perform set_config('request.jwt.claim.sub', '', true); end $$;

select 'and neither can somebody signed out' as check,
       (select count(*) = 0 from public.impacts
        where id = 'f3000000-0000-4000-8000-000000000001') as passed;

-- The same rule reaches the feed, because the feed joins the source table
-- under the reader's own policies rather than restating anything.
select 'a connections-only story does not reach a stranger''s feed' as check,
       (select count(*) = 0 from public.activity_feed
        where entity_id = 'f3000000-0000-4000-8000-000000000001') as passed;

set local role authenticated;

-- ---------------------------------------------------------------------------
-- How it ends
-- ---------------------------------------------------------------------------
do $$ begin perform set_config('request.jwt.claim.sub',
  'f0000000-0000-4000-8000-000000000001', true); end $$;

-- A block severs it without deleting anything, and unblocking restores it.
insert into public.profile_blocks (blocker_id, blocked_id) values (:'asker', :'helper');

select 'a block severs a connection' as check,
       public.are_connected(:'asker', :'helper') = false as passed;

select 'without deleting the acknowledgements' as check,
       (select count(*) = 1 from public.connection_acknowledgements
        where from_profile_id = :'asker') as passed;

delete from public.profile_blocks
where blocker_id = :'asker' and blocked_id = :'helper';

select 'and unblocking restores it' as check,
       public.are_connected(:'asker', :'helper') = true as passed;

-- Deactivation ends it too. A connection is with a person who is here.
reset role;
update public.profiles set status = 'deactivated' where id = :'helper';

select 'a deactivated account is not connected to anybody' as check,
       public.are_connected(:'asker', :'helper') = false as passed;

update public.profiles set status = 'active' where id = :'helper';

-- Withdrawing is a delete of your own row, and it ends the connection at once.
set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  'f0000000-0000-4000-8000-000000000002', true); end $$;

do $$
begin
  begin
    delete from public.connection_acknowledgements
    where from_profile_id = 'f0000000-0000-4000-8000-000000000001';
    if found then
      raise exception 'FAILED: withdrew somebody else''s acknowledgement';
    end if;
    raise notice 'PASS: you may only withdraw your own acknowledgement';
  exception
    when insufficient_privilege then
      raise notice 'PASS: you may only withdraw your own acknowledgement';
  end;
end
$$;

delete from public.connection_acknowledgements
where from_profile_id = :'helper' and to_profile_id = :'asker';

select 'withdrawing ends the connection' as check,
       public.are_connected(:'asker', :'helper') = false as passed;

select 'and the connections-only story stops being readable' as check,
       (select count(*) = 0 from public.impacts
        where id = 'f3000000-0000-4000-8000-000000000001') as passed;

-- The other person's acknowledgement survives, because it was theirs to make.
-- Re-acknowledging restores the connection without asking them again.
select 'the other acknowledgement is untouched' as check,
       (select count(*) = 1 from public.connection_acknowledgements
        where from_profile_id = :'asker' and to_profile_id = :'helper') as passed;

-- ---------------------------------------------------------------------------
-- Not a follower mechanic
--
-- Structural, against the catalogue. A follower count does not arrive as a
-- feature somebody argues for; it arrives as a column somebody adds.
-- ---------------------------------------------------------------------------
reset role;

select 'no column anywhere counts connections' as check,
       (select count(*) = 0
        from information_schema.columns
        where table_schema = 'public'
          and (column_name like '%follower%'
               or column_name like '%following%'
               or column_name like 'connection_count%'
               or column_name like '%connections_count')) as passed;

select 'no table is named for following' as check,
       (select count(*) = 0
        from information_schema.tables
        where table_schema = 'public'
          and (table_name like '%follow%')) as passed;

-- The absence that matters most: there is no function that lists somebody
-- else's connections. A readable connection list on a profile is a follower
-- list with a different word on it.
select 'no function lists another person''s connections' as check,
       (select count(*) = 0
        from information_schema.routines
        where routine_schema = 'public'
          and routine_name in ('connections_of', 'list_connections', 'profile_connections'))
         as passed;

select 'my_connections takes no argument, so it can only be about the caller' as check,
       (select coalesce(count(*), 0) = 0
        from information_schema.parameters
        where specific_schema = 'public'
          and specific_name like 'my_connections%'
          and parameter_mode = 'IN') as passed;

-- ---------------------------------------------------------------------------
-- A community is a group, not an audience
-- ---------------------------------------------------------------------------
do $$
begin
  begin
    insert into public.communities (slug, name, created_by, visibility)
    values ('verbundene', 'Verbundene',
            'f0000000-0000-4000-8000-000000000001', 'connections');
    raise exception 'FAILED: a community was made connections-visible';
  exception
    when check_violation then
      raise notice 'PASS: a community cannot be connections-visible';
  end;
end
$$;

reset role;

-- ---------------------------------------------------------------------------
-- Nothing accepts a report it cannot act on
--
-- `entity_type` carries eight values; the moderation queue renders six. A
-- report about the other two opened a case that showed a moderator "this
-- content no longer exists" over content that never existed — the same defect
-- Phase 16 closed for communities and offers, and the last enum value in this
-- schema whose meaning was ambiguous.
-- ---------------------------------------------------------------------------
set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  'f0000000-0000-4000-8000-000000000003', true); end $$;

do $$
declare
  v_need uuid;
begin
  select id into v_need from public.needs limit 1;

  begin
    perform public.file_report('comment', v_need, 'spam', null);
    raise exception 'FAILED: a comment was reported in a product with no comments';
  exception
    when sqlstate '22023' then
      raise notice 'PASS: a comment cannot be reported';
  end;

  begin
    perform public.file_report('community_member', v_need, 'spam', null);
    raise exception 'FAILED: a membership was reported as if it were content';
  exception
    when sqlstate '22023' then
      raise notice 'PASS: a membership is not a reportable thing';
  end;

  -- And the six that a moderator can actually be shown still work.
  perform public.file_report('need', v_need, 'spam', 'still reportable');
  raise notice 'PASS: a need is still reportable';
end
$$;

reset role;
