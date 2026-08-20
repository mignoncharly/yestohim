-- ===========================================================================
-- Notifications, and what must never travel in one.
--
-- A notification is the only part of this product that appears somewhere the
-- product does not control: a lock screen, a notification shade, an email
-- subject read over a shoulder. The checks below are all about that.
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
revoke insert on public.notifications from anon, authenticated;

\set asker  '80000000-0000-4000-8000-000000000001'
\set helper '80000000-0000-4000-8000-000000000002'
\set nosy   '80000000-0000-4000-8000-000000000003'
\set need   '81000000-0000-4000-8000-000000000001'

insert into auth.users (id, email, raw_user_meta_data) values
  (:'asker',  'asker-n@example.com',  '{"display_name":"Asker"}'),
  (:'helper', 'helper-n@example.com', '{"display_name":"Helper"}'),
  (:'nosy',   'nosy-n@example.com',   '{"display_name":"Nosy"}');

-- The age floor from Phase 9: publishing to a public surface requires the
-- attestation a real signup collects. Set here as the owner, once, so the
-- checks below exercise the flow a person can actually perform.
update public.profiles set age_confirmed_at = now() where age_confirmed_at is null;

set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  '80000000-0000-4000-8000-000000000001', true); end $$;

-- An anonymous request. Everything below is about keeping it that way.
insert into public.needs (id, author_id, title, description, visibility, is_anonymous, city,
                          category_id)
values (:'need', :'asker',
        'Help with a form I do not understand',
        'It is about something personal and I would rather not say who is asking.',
        'public', true, 'Mainz',
        (select id from public.impact_categories where slug = 'education'));

-- ---------------------------------------------------------------------------
-- Someone offered help
-- ---------------------------------------------------------------------------
do $$ begin perform set_config('request.jwt.claim.sub',
  '80000000-0000-4000-8000-000000000002', true); end $$;

insert into public.help_offers (id, need_id, helper_id, message)
values ('82000000-0000-4000-8000-000000000001', :'need', :'helper',
        'I have filled in that form before and can walk you through it.');

do $$ begin perform set_config('request.jwt.claim.sub',
  '80000000-0000-4000-8000-000000000001', true); end $$;

select 'the person who asked is told somebody offered' as check,
       (select count(*) = 1 from public.notifications
        where recipient_id = :'asker' and type = 'help.offered') as passed;

-- The claim that matters: the offer message is a sentence somebody wrote, and
-- it must not be sitting in a payload bound for a lock screen.
select 'the payload carries no words from the offer' as check,
       (select payload::text not like '%walk you through%'
        from public.notifications
        where recipient_id = :'asker' and type = 'help.offered') as passed;

select 'and nothing from the request either' as check,
       (select payload::text not like '%rather not say%'
          and payload::text not like '%do not understand%'
        from public.notifications
        where recipient_id = :'asker' and type = 'help.offered') as passed;

-- ---------------------------------------------------------------------------
-- Your help was accepted
-- ---------------------------------------------------------------------------
update public.help_offers set status = 'accepted'
where id = '82000000-0000-4000-8000-000000000001';

do $$ begin perform set_config('request.jwt.claim.sub',
  '80000000-0000-4000-8000-000000000002', true); end $$;

select 'the helper is told their offer was taken up' as check,
       (select count(*) = 1 from public.notifications
        where recipient_id = :'helper' and type = 'help.accepted') as passed;

-- The helper is about to learn who they are helping through the conversation.
-- They must not learn it from a push payload first.
select 'the anonymous requester is not named in the payload' as check,
       (select payload::text not like ('%' || :'asker' || '%')
        from public.notifications
        where recipient_id = :'helper' and type = 'help.accepted') as passed;

-- ---------------------------------------------------------------------------
-- Nobody reads anybody else's
-- ---------------------------------------------------------------------------
do $$ begin perform set_config('request.jwt.claim.sub',
  '80000000-0000-4000-8000-000000000003', true); end $$;

select 'notifications are strictly the recipient''s own' as check,
       (select count(*) = 0 from public.notifications) as passed;

do $$
begin
  begin
    insert into public.notifications (recipient_id, type)
    values ('80000000-0000-4000-8000-000000000002', 'help.accepted');
    raise exception 'FAILED: a client forged a notification';
  exception
    when insufficient_privilege then
      raise notice 'PASS: notifications cannot be written by a client';
  end;
end
$$;

-- ---------------------------------------------------------------------------
-- The payload guard
-- ---------------------------------------------------------------------------
reset role;

do $$
begin
  begin
    insert into public.notifications (recipient_id, type, payload)
    values ('80000000-0000-4000-8000-000000000002', 'help.offered',
            '{"message": "something a person wrote"}'::jsonb);
    raise exception 'FAILED: content-shaped key accepted into a payload';
  exception
    when check_violation then
      raise notice 'PASS: a content-shaped key is refused';
  end;
end
$$;

do $$
begin
  begin
    insert into public.notifications (recipient_id, type, payload)
    values ('80000000-0000-4000-8000-000000000002', 'help.offered',
            jsonb_build_object('note', repeat('a sentence that keeps going ', 6)));
    raise exception 'FAILED: free text accepted into a payload';
  exception
    when check_violation then
      raise notice 'PASS: free text is refused whatever the key is called';
  end;
end
$$;

-- ---------------------------------------------------------------------------
-- Preferences are honoured before the row exists
-- ---------------------------------------------------------------------------
set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  '80000000-0000-4000-8000-000000000002', true); end $$;

insert into public.notification_preferences (profile_id, notification_type, in_app)
values (:'helper', 'recognition.received', false);

select 'a default preference is on' as check,
       public.wants_notification(:'helper', 'help.offered', 'in_app') as passed;

select 'push is off until somebody turns it on' as check,
       not public.wants_notification(:'helper', 'help.offered', 'push') as passed;

select 'an explicit no is respected' as check,
       not public.wants_notification(:'helper', 'recognition.received', 'in_app') as passed;

do $$ begin perform set_config('request.jwt.claim.sub',
  '80000000-0000-4000-8000-000000000001', true); end $$;

insert into public.recognitions (author_id, recipient_profile_id, message, visibility, status)
values (:'asker', :'helper', 'You sat with me for an hour and made it make sense.',
        'public', 'published');

do $$ begin perform set_config('request.jwt.claim.sub',
  '80000000-0000-4000-8000-000000000002', true); end $$;

-- The point of checking preferences before the insert: an unwanted
-- notification that exists is still a row somebody did not ask for.
select 'a declined notification is never written at all' as check,
       (select count(*) = 0 from public.notifications
        where recipient_id = :'helper' and type = 'recognition.received') as passed;

select 'nobody can set preferences for somebody else' as check,
       (select count(*) = 0 from public.notification_preferences
        where profile_id = :'asker') as passed;

-- ---------------------------------------------------------------------------
-- Marking read
-- ---------------------------------------------------------------------------
select 'marking read touches only your own' as check,
       public.mark_notifications_read() = 1 as passed;

do $$ begin perform set_config('request.jwt.claim.sub',
  '80000000-0000-4000-8000-000000000001', true); end $$;

select 'so somebody else''s stay unread' as check,
       (select count(*) = 1 from public.notifications
        where recipient_id = :'asker' and read_at is null) as passed;

-- ---------------------------------------------------------------------------
-- Nearby requests reach the interested, not everybody
-- ---------------------------------------------------------------------------
do $$ begin perform set_config('request.jwt.claim.sub',
  '80000000-0000-4000-8000-000000000003', true); end $$;

update public.profiles set city = 'Mainz' where id = :'nosy';

do $$ begin perform set_config('request.jwt.claim.sub',
  '80000000-0000-4000-8000-000000000001', true); end $$;

insert into public.needs (author_id, title, description, visibility, city, category_id)
values (:'asker', 'Another request in the same city',
        'This one should only reach people who said they care about this area.',
        'public', 'Mainz', (select id from public.impact_categories where slug = 'education'));

do $$ begin perform set_config('request.jwt.claim.sub',
  '80000000-0000-4000-8000-000000000003', true); end $$;

select 'a nearby request does not notify people who never said they cared' as check,
       (select count(*) = 0 from public.notifications
        where recipient_id = :'nosy' and type = 'need.nearby') as passed;

do $$ begin perform public.set_profile_interests(array['education']); end $$;

do $$ begin perform set_config('request.jwt.claim.sub',
  '80000000-0000-4000-8000-000000000001', true); end $$;

insert into public.needs (author_id, title, description, visibility, city, category_id)
values (:'asker', 'A third request, now that somebody is interested',
        'This one should reach the person who declared an interest in this area.',
        'public', 'Mainz', (select id from public.impact_categories where slug = 'education'));

do $$ begin perform set_config('request.jwt.claim.sub',
  '80000000-0000-4000-8000-000000000003', true); end $$;

select 'but it does reach somebody who did' as check,
       (select count(*) = 1 from public.notifications
        where recipient_id = :'nosy' and type = 'need.nearby') as passed;

select 'and it still does not say who asked' as check,
       (select payload::text not like ('%' || :'asker' || '%')
        from public.notifications
        where recipient_id = :'nosy' and type = 'need.nearby') as passed;

reset role;
