-- ===========================================================================
-- Functions and triggers.
--
-- Every SECURITY DEFINER function pins `search_path = ''` and fully qualifies
-- its object names: without that, a caller can shadow a table name through
-- their own search_path and make a privileged function operate on the wrong
-- relation.
-- ===========================================================================

-- --------------------------------------------------------------------------
-- updated_at maintenance
-- --------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();
create trigger impact_categories_set_updated_at
  before update on public.impact_categories
  for each row execute function public.set_updated_at();
create trigger communities_set_updated_at
  before update on public.communities
  for each row execute function public.set_updated_at();
create trigger community_members_set_updated_at
  before update on public.community_members
  for each row execute function public.set_updated_at();
create trigger impacts_set_updated_at
  before update on public.impacts
  for each row execute function public.set_updated_at();
create trigger impact_beneficiaries_set_updated_at
  before update on public.impact_beneficiaries
  for each row execute function public.set_updated_at();
create trigger needs_set_updated_at
  before update on public.needs
  for each row execute function public.set_updated_at();
create trigger help_offers_set_updated_at
  before update on public.help_offers
  for each row execute function public.set_updated_at();
create trigger recognitions_set_updated_at
  before update on public.recognitions
  for each row execute function public.set_updated_at();
create trigger impact_replications_set_updated_at
  before update on public.impact_replications
  for each row execute function public.set_updated_at();
create trigger reports_set_updated_at
  before update on public.reports
  for each row execute function public.set_updated_at();

-- --------------------------------------------------------------------------
-- Profile bootstrap
--
-- One auth user always has exactly one profile row. `display_name` is left
-- null on purpose: onboarding asks for it, and deriving a name from the email
-- address would put a private identifier on a public page.
-- --------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name, preferred_locale)
  values (
    new.id,
    nullif(btrim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), ''),
    coalesce(
      nullif(new.raw_user_meta_data ->> 'preferred_locale', '')::public.app_locale,
      'de'::public.app_locale
    )
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- --------------------------------------------------------------------------
-- Authorization helpers.
--
-- SECURITY DEFINER so that policies on community_members can ask "is this user
-- a member?" without recursing into their own policy. They only ever reveal a
-- boolean about the calling user.
--
-- `(select auth.uid())` rather than a bare `auth.uid()` so PostgreSQL caches
-- the value once per statement instead of re-evaluating it per row.
-- --------------------------------------------------------------------------
create or replace function public.is_community_member(p_community_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.community_members cm
    where cm.community_id = p_community_id
      and cm.profile_id = (select auth.uid())
      and cm.state = 'active'
  );
$$;

create or replace function public.is_community_moderator(p_community_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.community_members cm
    where cm.community_id = p_community_id
      and cm.profile_id = (select auth.uid())
      and cm.state = 'active'
      and cm.role in ('moderator', 'admin')
  );
$$;

create or replace function public.shares_community_with(p_profile_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.community_members mine
    join public.community_members theirs
      on theirs.community_id = mine.community_id
    where mine.profile_id = (select auth.uid())
      and mine.state = 'active'
      and theirs.profile_id = p_profile_id
      and theirs.state = 'active'
  );
$$;

-- Single definition of "may the current user read this Impact Story", reused by
-- every table that hangs off an impact so the rules cannot drift apart.
create or replace function public.can_read_impact(p_impact_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.impacts i
    where i.id = p_impact_id
      and i.deleted_at is null
      and (
        i.author_id = (select auth.uid())
        or (
          i.status = 'published'
          and (
            i.visibility = 'public'
            or (
              i.visibility = 'community'
              and i.community_id is not null
              and public.is_community_member(i.community_id)
            )
          )
        )
      )
  );
$$;

revoke execute on function public.is_community_member(uuid) from public;
revoke execute on function public.is_community_moderator(uuid) from public;
revoke execute on function public.shares_community_with(uuid) from public;
revoke execute on function public.can_read_impact(uuid) from public;
grant execute on function public.is_community_member(uuid) to authenticated, anon;
grant execute on function public.is_community_moderator(uuid) to authenticated, anon;
grant execute on function public.shares_community_with(uuid) to authenticated, anon;
grant execute on function public.can_read_impact(uuid) to authenticated, anon;

-- --------------------------------------------------------------------------
-- Audit trail
--
-- Writes happen through triggers only. The function is intentionally NOT
-- executable by `anon` or `authenticated`: a client that could forge audit
-- rows would make the trail worthless.
-- --------------------------------------------------------------------------
create or replace function public.record_audit_event(
  p_event_type text,
  p_entity_type text,
  p_entity_id uuid,
  p_from_state text default null,
  p_to_state text default null,
  p_context jsonb default '{}'::jsonb
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id bigint;
begin
  insert into public.audit_logs (
    event_type, actor_id, entity_type, entity_id, from_state, to_state, context
  )
  values (
    p_event_type,
    (select auth.uid()),
    p_entity_type,
    p_entity_id,
    p_from_state,
    p_to_state,
    coalesce(p_context, '{}'::jsonb)
  )
  returning id into v_id;
  return v_id;
end;
$$;

revoke execute on function public.record_audit_event(text, text, uuid, text, text, jsonb) from public;

-- Generic transition logger. Attached only to the trust-sensitive columns
-- named in the roadmap; it records the transition, never the content.
create or replace function public.log_state_transition()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_column text := tg_argv[0];
  v_entity text := tg_argv[1];
  v_old text;
  v_new text;
begin
  -- Read the watched column generically. `to_jsonb(record)` keeps this one
  -- function usable for every table instead of one trigger function per state
  -- machine.
  v_old := to_jsonb(old) ->> v_column;
  v_new := to_jsonb(new) ->> v_column;

  if v_old is distinct from v_new then
    perform public.record_audit_event(
      v_entity || '.' || v_column || '.changed',
      v_entity,
      new.id,
      v_old,
      v_new,
      '{}'::jsonb
    );
  end if;

  return new;
end;
$$;

create trigger impacts_audit_trust_state
  after update of trust_state on public.impacts
  for each row execute function public.log_state_transition('trust_state', 'impact');

create trigger impacts_audit_status
  after update of status on public.impacts
  for each row execute function public.log_state_transition('status', 'impact');

create trigger needs_audit_status
  after update of status on public.needs
  for each row execute function public.log_state_transition('status', 'need');

create trigger help_offers_audit_status
  after update of status on public.help_offers
  for each row execute function public.log_state_transition('status', 'help_offer');

create trigger recognitions_audit_consent
  after update of consent_state on public.recognitions
  for each row execute function public.log_state_transition('consent_state', 'recognition');

create trigger impact_beneficiaries_audit_consent
  after update of consent_state on public.impact_beneficiaries
  for each row execute function public.log_state_transition('consent_state', 'impact_beneficiary');

create trigger community_members_audit_state
  after update of state on public.community_members
  for each row execute function public.log_state_transition('state', 'community_member');

create trigger community_members_audit_role
  after update of role on public.community_members
  for each row execute function public.log_state_transition('role', 'community_member');
