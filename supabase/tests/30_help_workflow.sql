-- ===========================================================================
-- The help workflow: who may take which step, and what anonymity survives.
--
-- The negative cases are the point. A lifecycle that only ever gets walked
-- forwards by cooperative code looks identical to one with no rules at all
-- until something is actually refused.
-- ===========================================================================

grant usage on schema public, auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
grant execute on all functions in schema public to anon, authenticated;
revoke execute on function public.record_audit_event(text, text, uuid, text, text, jsonb)
  from anon, authenticated;

\set rita 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
\set hugo 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
\set nosy 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
\set need 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'

insert into auth.users (id, email, raw_user_meta_data) values
  (:'rita', 'rita@example.com', '{"display_name":"Rita"}'),
  (:'hugo', 'hugo@example.com', '{"display_name":"Hugo"}'),
  (:'nosy', 'nosy@example.com', '{"display_name":"Nosy"}');

-- The age floor from Phase 9: publishing to a public surface requires the
-- attestation a real signup collects. Set here as the owner, once, so the
-- checks below exercise the flow a person can actually perform.
update public.profiles set age_confirmed_at = now() where age_confirmed_at is null;

set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', true); end $$;

-- Rita asks for help, anonymously.
insert into public.needs (id, author_id, title, description, visibility, is_anonymous, urgency)
values (
  :'need', :'rita',
  'Help understanding the Kita registration forms',
  'I have three weeks to register and I do not understand which form goes where.',
  'public', true, 'soon'
);

select 'a need starts open' as check,
       (select status = 'open' from public.needs where id = :'need') as passed;

-- 1. You cannot offer help on your own need.
do $$
begin
  begin
    insert into public.help_offers (need_id, helper_id)
    values ('dddddddd-dddd-4ddd-8ddd-dddddddddddd',
            'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
    raise exception 'FAILED: the requester offered help on their own need';
  exception
    when insufficient_privilege then
      raise notice 'PASS: cannot offer help on your own need';
  end;
end
$$;

-- 2. Anonymity: a stranger reading through the public view sees no author.
do $$ begin perform set_config('request.jwt.claim.sub',
  'cccccccc-cccc-4ccc-8ccc-cccccccccccc', true); end $$;

select 'an anonymous need hides its author from readers' as check,
       (select author_id is null from public.needs_public where id = :'need') as passed;

select 'while the base table still carries it for the owner' as check,
       (select author_id = :'rita' from public.needs where id = :'need') as passed;

-- 3. Hugo offers help.
do $$ begin perform set_config('request.jwt.claim.sub',
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', true); end $$;

insert into public.help_offers (id, need_id, helper_id, message)
values ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', :'need', :'hugo',
        'I went through this last year and still have my notes.');

select 'an offer starts as offered' as check,
       (select status = 'offered' from public.help_offers
        where id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee') as passed;

-- 4. The helper cannot accept their own offer.
do $$
begin
  begin
    update public.help_offers set status = 'accepted'
    where id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
    raise exception 'FAILED: the helper accepted their own offer';
  exception
    when insufficient_privilege then
      raise notice 'PASS: a helper cannot accept their own offer';
  end;
end
$$;

-- 5. Nor skip the middle of the lifecycle.
do $$ begin perform set_config('request.jwt.claim.sub',
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', true); end $$;

do $$
begin
  begin
    update public.help_offers set status = 'completed'
    where id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
    raise exception 'FAILED: offered jumped straight to completed';
  exception
    when insufficient_privilege then
      raise notice 'PASS: offered cannot jump straight to completed';
  end;
end
$$;

-- 6. An uninvolved person cannot touch the offer at all.
do $$ begin perform set_config('request.jwt.claim.sub',
  'cccccccc-cccc-4ccc-8ccc-cccccccccccc', true); end $$;

select 'an outsider cannot even see the offer' as check,
       (select count(*) = 0 from public.help_offers
        where id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee') as passed;

-- 7. The requester accepts, and the need moves with it.
do $$ begin perform set_config('request.jwt.claim.sub',
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', true); end $$;

update public.help_offers set status = 'accepted'
where id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

select 'accepting stamps accepted_at server-side' as check,
       (select accepted_at is not null from public.help_offers
        where id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee') as passed;

select 'accepting an offer moves the need to in_progress' as check,
       (select status = 'in_progress' from public.needs where id = :'need') as passed;

-- 8. The conversation is scoped to the two of them.
insert into public.need_messages (need_id, help_offer_id, author_id, body)
values (:'need', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', :'rita',
        'Thank you. Which form do I start with?');

do $$ begin perform set_config('request.jwt.claim.sub',
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', true); end $$;

insert into public.need_messages (need_id, help_offer_id, author_id, body)
values (:'need', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', :'hugo',
        'Start with the Anmeldung. I can send you a photo of mine.');

select 'both participants can read the thread' as check,
       (select count(*) = 2 from public.need_messages_public
        where help_offer_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee') as passed;

-- The whole reason the thread is masked: without this the helper learns who
-- the anonymous requester is from the first reply.
select 'the anonymous requester stays masked in the thread' as check,
       (select author_id is null and from_requester
        from public.need_messages_public
        where help_offer_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
          and body like 'Thank you%') as passed;

select 'the helper is not masked, since they are not anonymous' as check,
       (select author_id = :'hugo' and not from_requester
        from public.need_messages_public
        where help_offer_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
          and body like 'Start with%') as passed;

do $$ begin perform set_config('request.jwt.claim.sub',
  'cccccccc-cccc-4ccc-8ccc-cccccccccccc', true); end $$;

select 'an outsider sees none of the conversation' as check,
       (select count(*) = 0 from public.need_messages_public
        where help_offer_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee') as passed;

do $$
begin
  begin
    insert into public.need_messages (need_id, help_offer_id, author_id, body)
    values ('dddddddd-dddd-4ddd-8ddd-dddddddddddd',
            'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
            'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Hello, what is this about?');
    raise exception 'FAILED: an outsider joined the conversation';
  exception
    when insufficient_privilege then
      raise notice 'PASS: an outsider cannot post into the thread';
  end;
end
$$;

-- 9. Messages can be retracted, never rewritten.
do $$ begin perform set_config('request.jwt.claim.sub',
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', true); end $$;

do $$
begin
  begin
    update public.need_messages set body = 'Something I never actually said.'
    where author_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    raise exception 'FAILED: a message was rewritten after the fact';
  exception
    when insufficient_privilege then
      raise notice 'PASS: a message cannot be rewritten';
  end;
end
$$;

update public.need_messages set deleted_at = now()
where author_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

select 'a retracted message leaves the thread' as check,
       (select count(*) = 1 from public.need_messages_public
        where help_offer_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee') as passed;

-- 10. Work proceeds and completes.
update public.help_offers set status = 'in_progress'
where id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
update public.help_offers set status = 'completed'
where id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

select 'completing stamps completed_at server-side' as check,
       (select completed_at is not null from public.help_offers
        where id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee') as passed;

-- A finished offer is terminal.
do $$
begin
  begin
    update public.help_offers set status = 'in_progress'
    where id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
    raise exception 'FAILED: a completed offer was reopened';
  exception
    when insufficient_privilege then
      raise notice 'PASS: a completed offer is terminal';
  end;
end
$$;

-- 11. Resolution requires an Impact Story, from someone who took part.
do $$ begin perform set_config('request.jwt.claim.sub',
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', true); end $$;

do $$
begin
  begin
    update public.needs set status = 'resolved'
    where id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    raise exception 'FAILED: a need resolved with no impact story';
  exception
    when check_violation then
      raise notice 'PASS: resolving requires the impact story it produced';
  end;
end
$$;

-- A story by someone who was never involved does not count.
do $$ begin perform set_config('request.jwt.claim.sub',
  'cccccccc-cccc-4ccc-8ccc-cccccccccccc', true); end $$;

insert into public.impacts (id, author_id, title, story, visibility, status)
values ('ffffffff-ffff-4fff-8fff-ffffffffffff', :'nosy',
        'Something unrelated entirely',
        'A story by somebody who had nothing to do with this need at all.',
        'public', 'published');

do $$ begin perform set_config('request.jwt.claim.sub',
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', true); end $$;

do $$
begin
  begin
    update public.needs
    set status = 'resolved', resolved_impact_id = 'ffffffff-ffff-4fff-8fff-ffffffffffff'
    where id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    raise exception 'FAILED: an outsider''s story resolved the need';
  exception
    when insufficient_privilege then
      raise notice 'PASS: the story must come from someone who took part';
  end;
end
$$;

-- Hugo, who helped, writes the story. That one counts.
do $$ begin perform set_config('request.jwt.claim.sub',
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', true); end $$;

insert into public.impacts (id, author_id, title, story, visibility, status)
values ('a1b2c3d4-0000-4000-8000-000000000001', :'hugo',
        'Walked a neighbour through the Kita registration',
        'We went through each form together and posted the registration in time.',
        'public', 'published');

do $$ begin perform set_config('request.jwt.claim.sub',
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', true); end $$;

update public.needs
set status = 'resolved', resolved_impact_id = 'a1b2c3d4-0000-4000-8000-000000000001'
where id = :'need';

select 'a helper''s story resolves the need' as check,
       (select status = 'resolved' and resolved_at is not null
        from public.needs where id = :'need') as passed;

-- 12. Only the requester steers their own need.
do $$ begin perform set_config('request.jwt.claim.sub',
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', true); end $$;

-- Note the shape of this one. The UPDATE policy on `needs` restricts USING to
-- the author, so for a helper the statement matches no rows and returns
-- quietly rather than raising: RLS filters, it does not object. The guard
-- trigger never even runs. Asserting on the surviving state is therefore the
-- only honest way to check it — an expected exception would never arrive.
update public.needs set status = 'closed'
where id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

select 'a helper cannot change someone else''s need' as check,
       (select status = 'resolved' from public.needs
        where id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd') as passed;

-- 13. A closed need takes no new offers.
do $$ begin perform set_config('request.jwt.claim.sub',
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', true); end $$;

insert into public.needs (id, author_id, title, description, status)
values ('11111111-2222-4333-8444-555555555555', :'rita',
        'An older request that is finished',
        'This one is already dealt with and should not attract new offers.',
        'open');
update public.needs set status = 'closed'
where id = '11111111-2222-4333-8444-555555555555';

do $$ begin perform set_config('request.jwt.claim.sub',
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', true); end $$;

do $$
begin
  begin
    insert into public.help_offers (need_id, helper_id)
    values ('11111111-2222-4333-8444-555555555555',
            'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
    raise exception 'FAILED: a closed need accepted a new offer';
  exception
    when insufficient_privilege then
      raise notice 'PASS: a closed need accepts no new offers';
  end;
end
$$;

-- 14. Every transition left a trail.
reset role;
select 'the lifecycle is audited end to end' as check,
       (select count(*) >= 4 from public.audit_logs
        where entity_type in ('need', 'help_offer')
          and event_type like '%.status.changed') as passed;
