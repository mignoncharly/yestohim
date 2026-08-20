-- ===========================================================================
-- The service role can count what it can already read.
--
-- `product_metrics()` gates on `is_platform_staff('admin')`, which asks who
-- `auth.uid()` is. The service role has no `auth.uid()`, so the operator
-- script that runs the beta got an empty result from a key that can select
-- every one of those rows directly.
--
-- That is not a security boundary, it is a boundary that only inconveniences
-- the person holding the key — and the way people route around it is by
-- writing the counts a second time in JavaScript, where they drift from these
-- ones and nobody notices. Better to let the key that can already read
-- everything use the same definition.
--
-- Not `current_user`: inside a SECURITY DEFINER function that is the function's
-- owner, so it reads `postgres` for everybody and the check would pass for
-- everybody. Not `session_user` either — PostgREST pools connections as
-- `authenticator` and switches with SET LOCAL ROLE, so that reads
-- `authenticator` for everybody instead.
--
-- `current_setting('role')` is the role PostgREST actually switched to, which
-- is the thing being asked about. A client cannot set it: the switch happens
-- from the JWT before any of this runs.
-- ===========================================================================

create or replace function public.may_read_metrics()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_platform_staff('admin')
      or coalesce(current_setting('role', true), '') = 'service_role';
$$;

revoke execute on function public.may_read_metrics() from public;
grant execute on function public.may_read_metrics() to authenticated, service_role;

comment on function public.may_read_metrics is
  'Who may see the product counts: a platform administrator, or the service '
  'role, which can already read every row they are counted from.';

create or replace function public.product_metrics(
  p_from timestamptz default now() - interval '30 days',
  p_to timestamptz default now()
)
returns table (
  metric text,
  value bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  with allowed as (select public.may_read_metrics() as ok)
  select m.metric, m.value
  from allowed,
  lateral (
    select 'resolved_needs' as metric, count(*)::bigint as value
    from public.needs
    where status = 'resolved' and resolved_at >= p_from and resolved_at < p_to

    union all
    select 'meaningful_impact_actions', (
      (select count(*) from public.impacts
        where status = 'published' and trust_state = 'beneficiary_confirmed'
          and created_at >= p_from and created_at < p_to)
      + (select count(*) from public.needs n
         join public.help_offers h on h.need_id = n.id and h.status = 'completed'
         where n.status = 'resolved' and n.resolved_at >= p_from and n.resolved_at < p_to)
      + (select count(*) from public.impact_replications
         where status = 'completed' and replica_impact_id is not null
           and created_at >= p_from and created_at < p_to)
    )::bigint

    union all
    select 'signup_completed', count(*)::bigint from public.profiles
    where created_at >= p_from and created_at < p_to
    union all
    select 'onboarding_completed', count(*)::bigint from public.profiles
    where onboarding_completed_at >= p_from and onboarding_completed_at < p_to
    union all
    select 'impact_created', count(*)::bigint from public.impacts
    where status = 'published' and created_at >= p_from and created_at < p_to
    union all
    select 'impact_confirmed', count(*)::bigint from public.impacts
    where trust_state = 'beneficiary_confirmed' and updated_at >= p_from and updated_at < p_to
    union all
    select 'need_created', count(*)::bigint from public.needs
    where created_at >= p_from and created_at < p_to
    union all
    select 'help_offered', count(*)::bigint from public.help_offers
    where created_at >= p_from and created_at < p_to
    union all
    select 'help_accepted', count(*)::bigint from public.help_offers
    where accepted_at >= p_from and accepted_at < p_to
    union all
    select 'need_resolved', count(*)::bigint from public.needs
    where status = 'resolved' and resolved_at >= p_from and resolved_at < p_to
    union all
    select 'recognition_created', count(*)::bigint from public.recognitions
    where created_at >= p_from and created_at < p_to
    union all
    select 'recognition_consented', count(*)::bigint from public.recognitions
    where consent_state = 'granted' and updated_at >= p_from and updated_at < p_to
    union all
    select 'impact_replicated', count(*)::bigint from public.impact_replications
    where status = 'completed' and replica_impact_id is not null
      and created_at >= p_from and created_at < p_to
    union all
    select 'community_created', count(*)::bigint from public.communities
    where created_at >= p_from and created_at < p_to
    union all
    select 'community_joined', count(*)::bigint from public.community_members
    where state = 'active' and joined_at >= p_from and joined_at < p_to

    union all
    select 'beta_invited', count(*)::bigint from public.beta_invitations
    union all
    select 'beta_claimed', count(*)::bigint from public.beta_invitations
    where claimed_at is not null
  ) m
  where allowed.ok;
$$;

create or replace function public.loop_health(
  p_from timestamptz default now() - interval '30 days',
  p_to timestamptz default now()
)
returns table (
  stage text,
  numerator bigint,
  denominator bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  with allowed as (select public.may_read_metrics() as ok),
  window_needs as (
    select id from public.needs where created_at >= p_from and created_at < p_to
  )
  select s.stage, s.numerator, s.denominator
  from allowed,
  lateral (
    select 'needs_receiving_help' as stage,
      (select count(distinct h.need_id) from public.help_offers h
        join window_needs w on w.id = h.need_id)::bigint as numerator,
      (select count(*) from window_needs)::bigint as denominator
    union all
    select 'helped_needs_resolved',
      (select count(*) from public.needs n join window_needs w on w.id = n.id
        where n.status = 'resolved')::bigint,
      (select count(distinct h.need_id) from public.help_offers h
        join window_needs w on w.id = h.need_id)::bigint
    union all
    select 'stories_replicated',
      (select count(distinct source_impact_id) from public.impact_replications
        where status = 'completed' and replica_impact_id is not null)::bigint,
      (select count(*) from public.impacts
        where status = 'published' and created_at >= p_from and created_at < p_to)::bigint
    union all
    select 'helpers_who_returned',
      (select count(*) from (
        select helper_id from public.help_offers
        where created_at >= p_from and created_at < p_to
        group by helper_id having count(*) > 1) r)::bigint,
      (select count(distinct helper_id) from public.help_offers
        where created_at >= p_from and created_at < p_to)::bigint
  ) s
  where allowed.ok;
$$;

grant execute on function public.product_metrics(timestamptz, timestamptz) to service_role;
grant execute on function public.loop_health(timestamptz, timestamptz) to service_role;
