-- ===========================================================================
-- Phase 5 — Activity events, the feed projection, and relevance.
--
-- The feed is the single place where this product is most likely to become the
-- thing it was built not to be. Two decisions guard against that, and both are
-- structural rather than editorial:
--
--   1. **The event row carries no content.** It records that something
--      happened to an entity, and nothing about what. Every field the feed
--      displays — and every field it ranks on — is read by joining back to the
--      source table under the caller's own Row Level Security. A private story
--      therefore cannot reach the feed even in summary, because there is no
--      summary to leak: the join simply returns nothing and the row drops out.
--
--   2. **Relevance cannot see popularity.** The scoring expression below is
--      built from place, shared interests and community membership. It does
--      not reference `impact_reactions`, and a test asserts that it never
--      starts to. There is no view count, no comment count, no author
--      following, and nothing that rewards a story for having been read.
--
-- The result is a feed that answers "what near me, in what I care about, needs
-- attention" rather than "what is getting the most attention".
-- ===========================================================================

-- --------------------------------------------------------------------------
-- activity_events
--
-- A projection, in the roadmap's sense: it records domain events so the feed
-- does not have to re-implement each feature's logic to find them. It is
-- deliberately narrow — an event type, what it happened to, who did it, and
-- when. Adding a `title` or a `city` here would be the moment the feed started
-- keeping its own copy of content whose visibility it does not control.
-- --------------------------------------------------------------------------
create table public.activity_events (
  id bigint generated always as identity primary key,
  event_type text not null,
  entity_type public.entity_type not null,
  entity_id uuid not null,
  actor_id uuid references public.profiles (id) on delete cascade,
  occurred_at timestamptz not null default now(),
  constraint activity_events_event_type_format
    check (event_type ~ '^[a-z_]+\.[a-z_]+$'),
  -- One event of a kind per entity. Unpublishing and republishing a story
  -- must not push it up the feed a second time.
  unique (event_type, entity_id)
);

create index activity_events_recent_idx on public.activity_events (occurred_at desc);
create index activity_events_entity_idx on public.activity_events (entity_type, entity_id);
create index activity_events_actor_idx on public.activity_events (actor_id, occurred_at desc);

comment on table public.activity_events is
  'Domain events for the feed. Carries no content by design — everything the '
  'feed shows is joined from the source table under the caller''s own RLS.';

/**
 * May the caller see the thing this event is about?
 *
 * The event table itself needs this, not just the feed view: without it,
 * `select * from activity_events` tells anyone that a particular person
 * created something private at a particular minute. That is metadata about a
 * private story, and on this platform metadata about a private story is
 * sometimes the whole disclosure.
 *
 * SECURITY DEFINER so it can consult each source table without recursing back
 * into this policy. It returns only a boolean.
 */
create or replace function public.can_read_activity(
  p_entity_type public.entity_type,
  p_entity_id uuid
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if p_entity_type = 'impact' then
    return public.can_read_impact(p_entity_id);
  end if;

  if p_entity_type = 'need' then
    return exists (
      select 1 from public.needs n
      where n.id = p_entity_id
        and n.deleted_at is null
        and (
          n.author_id = v_uid
          or (
            n.status <> 'withdrawn'
            and (
              n.visibility = 'public'
              or (n.visibility = 'community' and n.community_id is not null
                  and public.is_community_member(n.community_id))
            )
          )
        )
    );
  end if;

  if p_entity_type = 'recognition' then
    return exists (
      select 1 from public.recognitions r
      where r.id = p_entity_id
        and r.deleted_at is null
        and (
          r.author_id = v_uid
          or r.recipient_profile_id = v_uid
          or (r.status = 'published' and r.consent_state = 'granted'
              and r.visibility = 'public')
        )
    );
  end if;

  if p_entity_type = 'profile' then
    return public.can_read_profile(p_entity_id);
  end if;

  -- Anything not handled above stays invisible. A new entity type must be
  -- added here deliberately before it can appear in anyone's feed.
  return false;
end;
$$;

revoke execute on function public.can_read_activity(public.entity_type, uuid) from public;
grant execute on function public.can_read_activity(public.entity_type, uuid)
  to anon, authenticated;

alter table public.activity_events enable row level security;

create policy "activity_events: read what the entity allows"
  on public.activity_events for select
  to anon, authenticated
  using (public.can_read_activity(entity_type, entity_id));

-- Events are written by triggers only. A client that could forge them could
-- put anything at the top of everyone's feed.
revoke insert, update, delete on public.activity_events from anon, authenticated;

-- ===========================================================================
-- Emitters
--
-- One trigger per domain moment. They record; they decide nothing.
-- ===========================================================================
create or replace function public.emit_activity_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event text := tg_argv[0];
  v_entity public.entity_type := tg_argv[1]::public.entity_type;
  v_actor uuid;
begin
  v_actor := case v_entity
    when 'impact' then new.author_id
    when 'need' then new.author_id
    when 'recognition' then new.author_id
    else null
  end;

  insert into public.activity_events (event_type, entity_type, entity_id, actor_id)
  values (v_event, v_entity, new.id, v_actor)
  on conflict (event_type, entity_id) do nothing;

  return new;
end;
$$;

/** A story enters the feed when it is published, not when it is drafted. */
create or replace function public.emit_impact_published()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'published' and (tg_op = 'INSERT' or old.status is distinct from 'published') then
    insert into public.activity_events (event_type, entity_type, entity_id, actor_id)
    values ('impact.created', 'impact', new.id, new.author_id)
    on conflict (event_type, entity_id) do nothing;
  end if;
  return new;
end;
$$;

create trigger impacts_emit_published_insert
  after insert on public.impacts
  for each row execute function public.emit_impact_published();

create trigger impacts_emit_published_update
  after update of status on public.impacts
  for each row execute function public.emit_impact_published();

create trigger needs_emit_created
  after insert on public.needs
  for each row execute function public.emit_activity_event('need.created', 'need');

/**
 * A resolved Need is the most important thing this platform can show: a
 * request that was answered, with the evidence attached.
 */
create or replace function public.emit_need_resolved()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'resolved' and old.status is distinct from 'resolved' then
    insert into public.activity_events (event_type, entity_type, entity_id, actor_id)
    values ('need.resolved', 'need', new.id, new.author_id)
    on conflict (event_type, entity_id) do nothing;
  end if;
  return new;
end;
$$;

create trigger needs_emit_resolved
  after update of status on public.needs
  for each row execute function public.emit_need_resolved();

/**
 * A recognition enters the feed only once the person it names has agreed.
 * Emitting on creation would put "someone recognised X" into a feed before X
 * said yes, which is exactly the consent the read policy protects.
 */
create or replace function public.emit_recognition_consented()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.consent_state = 'granted' and old.consent_state is distinct from 'granted' then
    insert into public.activity_events (event_type, entity_type, entity_id, actor_id)
    values ('recognition.created', 'recognition', new.id, new.author_id)
    on conflict (event_type, entity_id) do nothing;
  end if;
  return new;
end;
$$;

create trigger recognitions_emit_consented
  after update of consent_state on public.recognitions
  for each row execute function public.emit_recognition_consented();

/** Replication is the form of impact the product most wants to surface. */
create or replace function public.emit_impact_replicated()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.activity_events (event_type, entity_type, entity_id, actor_id)
  values ('impact.replicated', 'impact', new.source_impact_id, new.declared_by)
  on conflict (event_type, entity_id) do nothing;
  return new;
end;
$$;

create trigger impact_replications_emit
  after insert on public.impact_replications
  for each row execute function public.emit_impact_replicated();

-- ===========================================================================
-- Reactions, counted without a scoreboard
--
-- Four reaction types, kept apart on purpose: "this helped someone", "this
-- inspired me", "I want to help too" and "I replicated this" mean genuinely
-- different things, and collapsing them into one number would throw away the
-- only information worth having. There is deliberately no `total` column here,
-- and nothing in this file orders by any of these counts.
-- ===========================================================================
create view public.impact_reaction_summary
with (security_invoker = true) as
select
  r.impact_id,
  count(*) filter (where r.reaction_type = 'helped_someone') as helped_someone,
  count(*) filter (where r.reaction_type = 'inspired_me')    as inspired_me,
  count(*) filter (where r.reaction_type = 'want_to_help')   as want_to_help,
  count(*) filter (where r.reaction_type = 'replicated')     as replicated
from public.impact_reactions r
group by r.impact_id;

comment on view public.impact_reaction_summary is
  'Per-type reaction tallies. There is no aggregate total by design: a single '
  'number is a popularity score, which this product does not have.';

grant select on public.impact_reaction_summary to anon, authenticated;

-- ===========================================================================
-- The feed
--
-- `security_invoker` is what makes this safe. Each join runs under the
-- caller's own policies, so a story they may not read contributes nothing —
-- not a title, not a city, not a row. The `where` clause drops events whose
-- entity did not come back.
--
-- Needs are joined through `needs_public` rather than `needs`, so an anonymous
-- request reaches the feed with no author id, exactly as it does everywhere
-- else.
-- ===========================================================================
create view public.activity_feed
with (security_invoker = true) as
select
  e.id                                            as event_id,
  e.event_type,
  e.entity_type,
  e.entity_id,
  e.occurred_at,
  -- The actor is masked for an anonymous Need, matching needs_public.
  case when e.entity_type = 'need' and n.is_anonymous then null else e.actor_id end
                                                  as actor_id,
  coalesce(i.title, n.title)                      as title,
  coalesce(i.story, n.description, rec.message)   as body,
  coalesce(i.category_id, n.category_id)          as category_id,
  coalesce(i.community_id, n.community_id)        as community_id,
  coalesce(i.city, n.city)                        as city,
  coalesce(i.region, n.region)                    as region,
  coalesce(i.country_code, n.country_code)        as country_code,
  n.urgency                                       as need_urgency,
  n.status                                        as need_status,
  i.trust_state                                   as impact_trust_state,
  rec.recipient_profile_id                        as recognition_recipient_id,

  /*
   * Relevance.
   *
   * Every term is a reason this item might matter *to you*: it is near you,
   * it is in something you said you care about, it is in a community you
   * belong to, or it is somebody asking for help you might be able to give.
   *
   * There is no term for how many people reacted, viewed, replied to or
   * shared it. That absence is the design. A feed that rewards attention
   * teaches people to write for attention, and this one is meant to reward
   * being useful to somebody nearby.
   */
  (
    -- Shared impact area: the strongest signal, because it is the one the
    -- person chose deliberately during onboarding.
    case when exists (
      select 1 from public.profile_interests pi
      where pi.profile_id = (select auth.uid())
        and pi.category_id = coalesce(i.category_id, n.category_id)
    ) then 3 else 0 end

    -- Same city, then same region. Coarse on purpose: the product stores no
    -- finer location than a city, so it cannot and must not imply distance.
    + case when lower(coalesce(i.city, n.city)) = lower(p.city) and p.city is not null
           then 2 else 0 end
    + case when lower(coalesce(i.region, n.region)) = lower(p.region) and p.region is not null
           then 1 else 0 end

    -- A community the viewer is actually part of.
    + case when coalesce(i.community_id, n.community_id) is not null
             and public.is_community_member(coalesce(i.community_id, n.community_id))
           then 3 else 0 end

    -- Open requests carry a small standing weight. Asking is first-class
    -- content here, and an unanswered request is the most time-sensitive
    -- thing in the system — unlike a story, it stops being useful if it is
    -- seen too late.
    + case when e.entity_type = 'need' and n.status in ('open', 'in_progress')
           then 2 else 0 end

    -- A request answered, with evidence attached, is what this platform is
    -- for. It is worth showing even to people it is not otherwise relevant to.
    + case when e.event_type = 'need.resolved' then 2 else 0 end

    -- Something that spread. Replication is the form of impact the product
    -- most wants more of.
    + case when e.event_type = 'impact.replicated' then 2 else 0 end
  )                                               as relevance
from public.activity_events e
left join public.impacts i
  on e.entity_type = 'impact' and i.id = e.entity_id and i.deleted_at is null
left join public.needs_public n
  on e.entity_type = 'need' and n.id = e.entity_id
left join public.recognitions rec
  on e.entity_type = 'recognition' and rec.id = e.entity_id and rec.deleted_at is null
left join public.profiles p
  on p.id = (select auth.uid())
where coalesce(i.id, n.id, rec.id) is not null;

comment on view public.activity_feed is
  'Feed projection. Every displayed and ranked field is joined from the source '
  'under the caller''s RLS, so private content cannot appear even in summary. '
  'Relevance is computed from place, interests and community only — it never '
  'references reactions, views or any other measure of attention.';

grant select on public.activity_feed to anon, authenticated;

-- ===========================================================================
-- Local discovery
--
-- City and region matching, and nothing finer, because city and region is all
-- the product stores. A "3.2 km away" on top of a city-level field would be an
-- invention, and the roadmap says so explicitly.
-- ===========================================================================
create or replace function public.needs_near(
  p_city text,
  p_region text,
  p_limit int default 20
)
returns setof public.needs_public
language sql
stable
security invoker
set search_path = ''
as $$
  select n.*
  from public.needs_public n
  where n.status in ('open', 'in_progress')
    and (
      (p_city is not null and lower(n.city) = lower(p_city))
      or (p_region is not null and lower(n.region) = lower(p_region))
      or n.is_remote
    )
  order by
    -- Same city before same region before remote. Ordering by specificity is
    -- the most this data honestly supports.
    case when lower(n.city) = lower(p_city) then 0
         when lower(n.region) = lower(p_region) then 1
         else 2 end,
    n.created_at desc
  limit greatest(p_limit, 0);
$$;

grant execute on function public.needs_near(text, text, int) to anon, authenticated;
