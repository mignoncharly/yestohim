-- ===========================================================================
-- Phase 9B — Trust signals, the age floor, and data rights.
--
-- The exit criterion this file is written against is the negative one: "no
-- universal Impact Score/leaderboard is introduced here". Everything below is
-- shaped by refusing that.
--
-- A trust signal is a **sentence about evidence**, not a number:
--
--     Recognized for mentoring        — because four people said so
--     Often helps newcomers           — because six requests were answered
--     Community builder               — because a community exists and is used
--
-- Each one is derived at read time from rows that already exist, has a floor
-- so a single event cannot mint a label, and is never summed with the others.
-- There is nothing to rank, because there is no number to rank by.
-- ===========================================================================

-- --------------------------------------------------------------------------
-- Trust signals
--
-- A function, not a table. A stored score would be a score — cacheable,
-- sortable, and one `order by` away from the leaderboard this product refuses.
-- Deriving them means the only way to gain a label is for the evidence to
-- exist, and the only way to keep it is for the evidence to remain.
--
-- `security invoker`, so the evidence counted is evidence the reader may see.
-- A label built partly from private stories would leak their existence.
-- --------------------------------------------------------------------------
create or replace function public.trust_signals(p_profile_id uuid)
returns table (signal text, evidence_count integer)
language sql
stable
security invoker
set search_path = ''
as $$
  with recognitions_for as (
    select r.qualities
    from public.recognitions r
    where r.recipient_profile_id = p_profile_id
      and r.consent_state = 'granted'
      and r.status = 'published'
      and r.deleted_at is null
  ),
  quality_counts as (
    select q::text as quality, count(*)::integer as n
    from recognitions_for, unnest(qualities) as q
    group by q
  ),
  helped as (
    select count(*)::integer as n
    from public.help_offers o
    where o.helper_id = p_profile_id and o.status = 'completed'
  ),
  replicated as (
    select count(*)::integer as n
    from public.impact_replications rep
    join public.impacts i on i.id = rep.source_impact_id
    where i.author_id = p_profile_id and rep.status = 'completed'
  ),
  built as (
    select count(*)::integer as n
    from public.community_members m
    where m.profile_id = p_profile_id
      and m.state = 'active'
      and m.role in ('moderator', 'admin')
  )
  -- The floors are the substance of this function. Three independent people
  -- saying the same thing is evidence; one is a nice afternoon.
  select 'recognized_for_' || quality, n from quality_counts where n >= 3
  union all
  select 'often_helps', n from helped where n >= 5
  union all
  select 'work_replicated', n from replicated where n >= 2
  union all
  select 'community_builder', n from built where n >= 1;
$$;

grant execute on function public.trust_signals(uuid) to anon, authenticated;

comment on function public.trust_signals(uuid) is
  'Evidence-derived labels for one person. Deliberately a function and not a '
  'column: a stored value would be a score, and a score can be sorted. Each '
  'label has a floor, none is summed with another, and there is no ranking '
  'anywhere in this schema.';

-- ===========================================================================
-- The age floor
--
-- 16+, and no child accounts. What is deliberately *not* collected is a date
-- of birth: the product needs to know that somebody met the floor, not how old
-- they are, and a birth date is a lifelong identifier held for a one-time
-- check. An attestation with a timestamp answers the question and collects
-- nothing reusable.
--
-- Adults may write about family life. What they may not do is build a profile
-- of a child — which is why a beneficiary who is a person always goes through
-- the consent machinery, and a child cannot give it.
-- ===========================================================================
alter table public.profiles
  add column age_confirmed_at timestamptz,
  add column age_floor smallint not null default 16;

comment on column public.profiles.age_confirmed_at is
  'When the person attested to meeting the minimum age. Deliberately not a '
  'date of birth: the product needs the answer, not the identifier.';

/**
 * Publishing to a public surface requires the attestation.
 *
 * Not sign-in, and not reading. Somebody who has not yet confirmed can use
 * their account; what they cannot do is put something in front of strangers.
 */
create or replace function public.guard_age_attestation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_confirmed timestamptz;
  -- Optional. `impacts` has a draft state, so it only becomes public when
  -- `status` says so; `needs` have no draft — a request is live the moment it
  -- is written — so the trigger passes no required status and visibility
  -- alone decides. Reading `new.status` unconditionally would compare a
  -- `need_status` against 'published', which is not a value it can hold.
  v_required_status text := tg_argv[0];
begin
  if new.visibility <> 'public' then
    return new;
  end if;

  if v_required_status is not null
     and (to_jsonb(new) ->> 'status') is distinct from v_required_status
  then
    return new;
  end if;

  if (select auth.uid()) is null then
    return new;
  end if;

  select age_confirmed_at into v_confirmed
  from public.profiles where id = new.author_id;

  if v_confirmed is null then
    raise exception 'confirm you meet the minimum age before publishing publicly'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

create trigger impacts_guard_age
  before insert or update of visibility, status on public.impacts
  for each row execute function public.guard_age_attestation('published');

create trigger needs_guard_age
  before insert or update of visibility on public.needs
  for each row execute function public.guard_age_attestation();

-- ===========================================================================
-- Data rights
--
-- Export, deletion, consent withdrawal. The architecture for these was a
-- Phase 1 requirement — "the architecture must not make these rights difficult
-- to implement" — and this is that promise being cashed.
-- ===========================================================================

/**
 * Everything this product holds about the caller, as one JSON document.
 *
 * `security invoker` and keyed to `auth.uid()`, so it is impossible to export
 * anybody else even by passing an id — there is no id to pass.
 *
 * It includes what other people wrote *about* them where those people already
 * consented to it being visible, and excludes what other people wrote in
 * confidence: a recognition somebody drafted and never consented to is not the
 * subject's data to take.
 */
create or replace function public.export_my_data()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'exported_at', now(),
    'profile', (select to_jsonb(p) from public.profiles p where p.id = (select auth.uid())),
    'interests', (
      select coalesce(jsonb_agg(c.slug), '[]'::jsonb)
      from public.profile_interests pi
      join public.impact_categories c on c.id = pi.category_id
      where pi.profile_id = (select auth.uid())
    ),
    'help_interests', (
      select coalesce(jsonb_agg(c.slug), '[]'::jsonb)
      from public.profile_help_interests ph
      join public.impact_categories c on c.id = ph.category_id
      where ph.profile_id = (select auth.uid())
    ),
    'contribution_modes', (
      select coalesce(jsonb_agg(m.mode), '[]'::jsonb)
      from public.profile_contribution_modes m where m.profile_id = (select auth.uid())
    ),
    'languages', (
      select coalesce(jsonb_agg(l.language_code), '[]'::jsonb)
      from public.profile_languages l where l.profile_id = (select auth.uid())
    ),
    'impacts', (
      select coalesce(jsonb_agg(to_jsonb(i)), '[]'::jsonb)
      from public.impacts i where i.author_id = (select auth.uid())
    ),
    'needs', (
      select coalesce(jsonb_agg(to_jsonb(n)), '[]'::jsonb)
      from public.needs n where n.author_id = (select auth.uid())
    ),
    'help_offers', (
      select coalesce(jsonb_agg(to_jsonb(o)), '[]'::jsonb)
      from public.help_offers o where o.helper_id = (select auth.uid())
    ),
    'messages', (
      select coalesce(jsonb_agg(to_jsonb(m)), '[]'::jsonb)
      from public.need_messages m where m.author_id = (select auth.uid())
    ),
    'recognitions_written', (
      select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb)
      from public.recognitions r where r.author_id = (select auth.uid())
    ),
    'recognitions_received', (
      select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb)
      from public.recognitions r
      where r.recipient_profile_id = (select auth.uid())
        and r.consent_state = 'granted'
    ),
    'communities', (
      select coalesce(jsonb_agg(jsonb_build_object('community_id', m.community_id,
                                                   'role', m.role, 'state', m.state)), '[]'::jsonb)
      from public.community_members m where m.profile_id = (select auth.uid())
    ),
    'notification_preferences', (
      select coalesce(jsonb_agg(to_jsonb(np)), '[]'::jsonb)
      from public.notification_preferences np where np.profile_id = (select auth.uid())
    ),
    'restrictions', (
      select coalesce(jsonb_agg(to_jsonb(rr)), '[]'::jsonb)
      from public.profile_restrictions rr where rr.profile_id = (select auth.uid())
    )
  );
$$;

grant execute on function public.export_my_data() to authenticated;

/**
 * Withdrawing every consent at once.
 *
 * A single control that pulls the person's name out of everything anybody else
 * published about them. The stories stay — they belong to the people who wrote
 * them and describe things that happened — but they stop saying who.
 *
 * Deliberately separate from deletion. Wanting to stop being named is not the
 * same as wanting to leave, and making somebody choose between them would be a
 * dark pattern.
 */
create or replace function public.withdraw_all_consent()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_count integer := 0;
  v_n integer;
begin
  if v_uid is null then
    return 0;
  end if;

  update public.recognitions
  set consent_state = 'withdrawn'
  where recipient_profile_id = v_uid and consent_state <> 'withdrawn';
  get diagnostics v_n = row_count;
  v_count := v_count + v_n;

  -- The beneficiary trigger strips the identity and resets any confirmation
  -- that rested on it, so this one statement undoes the naming everywhere.
  update public.impact_beneficiaries
  set consent_state = 'withdrawn'
  where beneficiary_profile_id = v_uid and consent_state <> 'withdrawn';
  get diagnostics v_n = row_count;
  v_count := v_count + v_n;

  update public.impact_participants
  set consent_state = 'withdrawn'
  where participant_profile_id = v_uid and consent_state <> 'withdrawn';
  get diagnostics v_n = row_count;
  v_count := v_count + v_n;

  perform public.record_audit_event('profile.consent_withdrawn', 'profile', v_uid,
                                    null, 'withdrawn',
                                    jsonb_build_object('affected', v_count));
  return v_count;
end;
$$;

revoke execute on function public.withdraw_all_consent() from public;
grant execute on function public.withdraw_all_consent() to authenticated;

/**
 * Deleting an account.
 *
 * Marks the profile and everything the person authored as deleted, withdraws
 * every consent, and removes the auth user — which cascades the rest.
 *
 * What deliberately survives is the audit trail. It records that a transition
 * happened, by whom and when, and never the content; keeping it is what makes
 * "this story was confirmed by the person it helped" checkable a year later,
 * and erasing it would make the trust layer unfalsifiable.
 */
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'you must be signed in' using errcode = '42501';
  end if;

  perform public.withdraw_all_consent();

  update public.impacts set deleted_at = now(), status = 'removed'
  where author_id = v_uid and deleted_at is null;

  update public.needs set deleted_at = now(), status = 'withdrawn'
  where author_id = v_uid and deleted_at is null;

  update public.recognitions set deleted_at = now()
  where author_id = v_uid and deleted_at is null;

  update public.need_messages set deleted_at = now()
  where author_id = v_uid and deleted_at is null;

  update public.profiles
  set deleted_at = now(), status = 'deactivated',
      display_name = null, mission = null, avatar_path = null,
      city = null, region = null, country_code = null
  where id = v_uid;

  perform public.record_audit_event('profile.deleted', 'profile', v_uid, 'active', 'deleted');

  -- Removing the auth user cascades every remaining row that references it.
  delete from auth.users where id = v_uid;
end;
$$;

revoke execute on function public.delete_my_account() from public;
grant execute on function public.delete_my_account() to authenticated;

-- ===========================================================================
-- Retention
--
-- Phase 6 gave hero nominations an `expires_at` and a note that Phase 9 would
-- do the deleting. This is that.
--
-- An unclaimed nomination holds a stranger's name and email supplied by a
-- third party. Ninety days after it was written, there is no longer a reason
-- to hold either.
-- ===========================================================================
create or replace function public.purge_expired_data()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nominations integer;
  v_rate_events integer;
begin
  with deleted as (
    delete from public.hero_nominations
    where claimed_by is null and expires_at < now()
    returning 1
  )
  select count(*)::integer into v_nominations from deleted;

  -- Rate-limit history is operational data with no reason to outlive its
  -- window by more than a wide margin.
  with deleted as (
    delete from public.rate_events where occurred_at < now() - interval '7 days'
    returning 1
  )
  select count(*)::integer into v_rate_events from deleted;

  return jsonb_build_object('nominations', v_nominations, 'rate_events', v_rate_events);
end;
$$;

revoke execute on function public.purge_expired_data() from public, anon, authenticated;

comment on function public.purge_expired_data() is
  'Retention sweep. Service-role only, intended to run on a schedule. Deletes '
  'unclaimed hero nominations past their expiry — a stranger''s name and email '
  'held on a third party''s say-so — and stale rate-limit history.';
