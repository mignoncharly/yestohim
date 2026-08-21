-- ===========================================================================
-- Muting, and the email outbox.
--
-- Both halves of Phase 16's "stored and then ignored" defect. `profile_mutes`,
-- its policy and `has_muted()` were all correct and called from nothing: a
-- muted person's stories stayed in the feed and their notifications kept
-- arriving. The email switch had the same shape — a preference honoured by no
-- sender.
--
-- The checks are written from the muter's side, because that is the only side
-- a mute is visible from. Nothing here asserts anything about what the muted
-- person can see, for the reason the feature exists: they are never told.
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
revoke execute on function public.claim_email_batch(int) from anon, authenticated;
revoke execute on function public.mark_email_result(uuid, boolean, text, text) from anon, authenticated;
revoke execute on function public.record_delivery(uuid, uuid, text, text, text, text, text)
  from anon, authenticated;
revoke execute on function public.requeue_stale_emails() from anon, authenticated;
revoke insert, update, delete on public.activity_events from anon, authenticated;
revoke insert on public.notifications from anon, authenticated;
-- `email_outbox` deliberately keeps the blanket grant above. Supabase grants
-- new public tables to `authenticated` by default, so a suite that revoked it
-- would prove something the deployment does not do — and would hide the thing
-- worth proving, which is that a table with RLS on and no policy at all
-- returns nothing rather than everything.

\set quiet 'b0000000-0000-4000-8000-000000000001'
\set loud  'b0000000-0000-4000-8000-000000000002'
\set need  'b1000000-0000-4000-8000-000000000001'

insert into auth.users (id, email, raw_user_meta_data) values
  (:'quiet', 'quiet-m@example.com', '{"display_name":"Quiet"}'),
  (:'loud',  'loud-m@example.com',  '{"display_name":"Loud"}');

update public.profiles set age_confirmed_at = now() where age_confirmed_at is null;
update public.profiles set city = 'Mainz' where id in (:'quiet', :'loud');

-- ---------------------------------------------------------------------------
-- Loud publishes something. Quiet can see it, and then mutes them.
-- ---------------------------------------------------------------------------
set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  'b0000000-0000-4000-8000-000000000002', true); end $$;

insert into public.impacts (id, author_id, title, story, visibility, status, city)
values ('b2000000-0000-4000-8000-000000000001', :'loud',
        'Saturday breakfast at the community centre',
        'We cooked for about thirty people and three neighbours stayed to wash up.',
        'public', 'published', 'Mainz');

do $$ begin perform set_config('request.jwt.claim.sub',
  'b0000000-0000-4000-8000-000000000001', true); end $$;

select 'before muting, the story is in the feed' as check,
       (select count(*) = 1 from public.activity_feed
        where entity_id = 'b2000000-0000-4000-8000-000000000001') as passed;

insert into public.profile_mutes (muter_id, muted_id) values (:'quiet', :'loud');

select 'after muting, it is gone from the feed' as check,
       (select count(*) = 0 from public.activity_feed
        where entity_id = 'b2000000-0000-4000-8000-000000000001') as passed;

-- The story itself is untouched. A mute is a display preference, not a policy:
-- somebody who goes looking still finds what they muted, and — more to the
-- point — a muted person's *request for help* has not been deleted from the
-- product for everybody who happened to mute them.
select 'the story itself is still readable' as check,
       (select count(*) = 1 from public.impacts
        where id = 'b2000000-0000-4000-8000-000000000001') as passed;

select 'the two-argument helper names both sides' as check,
       public.has_muted(:'quiet', :'loud') and not public.has_muted(:'loud', :'quiet') as passed;

-- ---------------------------------------------------------------------------
-- A muted person cannot reach the muter through a notification either
-- ---------------------------------------------------------------------------
insert into public.needs (id, author_id, title, description, visibility, city, category_id)
values (:'need', :'quiet',
        'Someone to look over a letter with me',
        'It is two pages of officialese and I want a second pair of eyes.',
        'public', 'Mainz',
        (select id from public.impact_categories where slug = 'education'));

do $$ begin perform set_config('request.jwt.claim.sub',
  'b0000000-0000-4000-8000-000000000002', true); end $$;

insert into public.help_offers (id, need_id, helper_id, message)
values ('b3000000-0000-4000-8000-000000000001', :'need', :'loud',
        'I read that kind of letter all day, happy to help.');

do $$ begin perform set_config('request.jwt.claim.sub',
  'b0000000-0000-4000-8000-000000000001', true); end $$;

select 'a muted person''s offer produces no notification' as check,
       (select count(*) = 0 from public.notifications
        where recipient_id = :'quiet' and type = 'help.offered') as passed;

-- And the offer itself still exists: muting somebody must not stop them
-- helping, only stop them interrupting.
select 'but the offer was still accepted into the workflow' as check,
       (select count(*) = 1 from public.help_offers
        where id = 'b3000000-0000-4000-8000-000000000001') as passed;

-- ---------------------------------------------------------------------------
-- The email outbox
-- ---------------------------------------------------------------------------
reset role;
delete from public.profile_mutes where muter_id = :'quiet' and muted_id = :'loud';
delete from public.email_outbox;

-- A second request, because one person may only offer once per request — and
-- the first offer landed while the mute was on, which is the point of it.
set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  'b0000000-0000-4000-8000-000000000001', true); end $$;

insert into public.needs (id, author_id, title, description, visibility, city, category_id)
values ('b1000000-0000-4000-8000-000000000002', :'quiet',
        'A lift to the recycling centre',
        'It is one carload and I have no car, any Saturday would do.',
        'public', 'Mainz',
        (select id from public.impact_categories where slug = 'local_life'));

do $$ begin perform set_config('request.jwt.claim.sub',
  'b0000000-0000-4000-8000-000000000002', true); end $$;

insert into public.help_offers (id, need_id, helper_id, message)
values ('b3000000-0000-4000-8000-000000000002',
        'b1000000-0000-4000-8000-000000000002', :'loud',
        'Second offer, now that the mute is gone.');

reset role;

select 'an email is queued for a wanted notification' as check,
       (select count(*) = 1 from public.email_outbox
        where recipient_id = :'quiet' and notification_type = 'help.offered') as passed;

select 'the queued row carries the recipient''s language, not a default guess' as check,
       (select locale = (select preferred_locale from public.profiles where id = :'quiet')
        from public.email_outbox
        where recipient_id = :'quiet' and notification_type = 'help.offered'
        limit 1) as passed;

-- The rule the whole design rests on: an email row is ids and a type. Anything
-- shaped like a sentence is refused by the same guard the notification payload
-- uses, so the subject line cannot come from user content by accident.
do $$
begin
  begin
    insert into public.email_outbox (recipient_id, notification_type, payload)
    values ('b0000000-0000-4000-8000-000000000001', 'help.offered',
            '{"message": "I read that kind of letter all day"}'::jsonb);
    raise exception 'FAILED: content-shaped key accepted into an outbox payload';
  exception
    when check_violation then
      raise notice 'PASS: an outbox payload refuses a content-shaped key';
  end;
end
$$;

-- ---------------------------------------------------------------------------
-- Nobody who is not the sender can read the queue
-- ---------------------------------------------------------------------------
set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  'b0000000-0000-4000-8000-000000000001', true); end $$;

select 'the outbox is invisible to its own recipients' as check,
       (select count(*) = 0 from public.email_outbox) as passed;

-- And unwritable, which matters more: a forged row is an email sent in this
-- product's name.
do $$
begin
  begin
    insert into public.email_outbox (recipient_id, notification_type)
    values ('b0000000-0000-4000-8000-000000000002', 'help.offered');
    raise exception 'FAILED: a client queued an email';
  exception
    when insufficient_privilege then
      raise notice 'PASS: a client cannot queue an email';
  end;
end
$$;

do $$
begin
  begin
    perform public.claim_email_batch(10);
    raise exception 'FAILED: a client claimed a batch of outgoing email';
  exception
    when insufficient_privilege then
      raise notice 'PASS: only the service role drains the queue';
  end;
end
$$;

-- ---------------------------------------------------------------------------
-- Claiming, sending, and what a failure does
-- ---------------------------------------------------------------------------
reset role;

select 'the sender claims the pending row' as check,
       (select count(*) >= 1 from public.claim_email_batch(10)) as passed;

select 'and claiming moves it out of pending, so a second sender cannot take it' as check,
       (select count(*) = 0 from public.claim_email_batch(10)) as passed;

do $$
declare
  v_id uuid;
begin
  select id into v_id from public.email_outbox where status = 'sending' limit 1;
  perform public.mark_email_result(v_id, false, 'provider 503');
end
$$;

select 'a failed attempt goes back to pending rather than being lost' as check,
       (select count(*) = 1 from public.email_outbox where status = 'pending') as passed;

select 'and the attempt was counted' as check,
       (select attempts >= 1 from public.email_outbox limit 1) as passed;

do $$
declare
  v_id uuid;
begin
  select id into v_id from public.email_outbox limit 1;
  perform public.mark_email_result(v_id, true);
end
$$;

select 'a successful send is recorded with a timestamp' as check,
       (select status = 'sent' and sent_at is not null
        from public.email_outbox limit 1) as passed;

-- Retention: a resolved row is a record of a delivery, and it does not outlive
-- the window the privacy notice describes.
update public.email_outbox set created_at = now() - interval '100 days';

select 'the retention sweep clears resolved rows past ninety days' as check,
       (public.purge_expired_data() ->> 'emails')::int >= 1 as passed;

reset role;

-- ===========================================================================
-- The queue reaches everything that now has a report control
--
-- Phase 16 put a report button on Impact Stories, Needs, communities and the
-- offer that scopes a conversation. Two of those types produced a case that
-- `moderation_case_subject` could not render, which would have shown a
-- moderator "this content no longer exists" over content that plainly does.
-- ===========================================================================
reset role;

insert into auth.users (id, email, raw_user_meta_data)
values ('b0000000-0000-4000-8000-000000000003', 'mod-m@example.com',
        '{"display_name":"Mod"}');

insert into public.platform_staff (profile_id, role)
values ('b0000000-0000-4000-8000-000000000003', 'moderator');

insert into public.communities (id, slug, name, description, created_by)
values ('b4000000-0000-4000-8000-000000000001', 'mainz-nachbarn',
        'Nachbarn in Mainz',
        'A description somebody could object to, which is why it is reportable.',
        :'loud');

set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  'b0000000-0000-4000-8000-000000000001', true); end $$;

select 'a community can be reported' as check,
       public.file_report('community', 'b4000000-0000-4000-8000-000000000001',
                          'harassment', 'The description names a neighbour.') is not null
         as passed;

select 'and so can the offer that scopes a conversation' as check,
       public.file_report('help_offer', 'b3000000-0000-4000-8000-000000000002',
                          'scam', 'They asked me for money in the thread.') is not null
         as passed;

do $$ begin perform set_config('request.jwt.claim.sub',
  'b0000000-0000-4000-8000-000000000003', true); end $$;

select 'a moderator can read the reported community' as check,
       (select body is not null from public.moderation_case_subject(
          (select id from public.moderation_cases
           where entity_id = 'b4000000-0000-4000-8000-000000000001'))) as passed;

select 'and the reported offer' as check,
       (select body is not null from public.moderation_case_subject(
          (select id from public.moderation_cases
           where entity_id = 'b3000000-0000-4000-8000-000000000002'))) as passed;

-- The boundary that matters: a report on an offer opens the offer, not the
-- private thread it started. A two-person conversation is the most closed
-- surface here, and a report must not be the side door into it.
reset role;
insert into public.need_messages (need_id, help_offer_id, author_id, body)
values ('b1000000-0000-4000-8000-000000000002',
        'b3000000-0000-4000-8000-000000000002',
        :'loud', 'A sentence written inside the private conversation.');

set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub',
  'b0000000-0000-4000-8000-000000000003', true); end $$;

select 'but not the conversation that followed it' as check,
       (select body not like '%private conversation%'
        from public.moderation_case_subject(
          (select id from public.moderation_cases
           where entity_id = 'b3000000-0000-4000-8000-000000000002'))) as passed;

select 'a decision on a community deactivates it rather than failing' as check,
       (public.resolve_moderation_case(
          (select id from public.moderation_cases
           where entity_id = 'b4000000-0000-4000-8000-000000000001'),
          'resolved', 'remove_content', 'The description named somebody.')
       ).status = 'resolved' as passed;

reset role;

select 'and the community is no longer live' as check,
       (select status = 'deactivated' from public.communities
        where id = 'b4000000-0000-4000-8000-000000000001') as passed;
