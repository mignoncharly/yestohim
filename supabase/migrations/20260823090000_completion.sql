-- ===========================================================================
-- Phase 18 — Completion.
--
-- Almost no new capability. Most of this phase is application wiring; what
-- needs a migration is the handful of things the screens were promised and the
-- database could not yet answer:
--
--   * community activity has been written into `activity_events` since Phase 6
--     and read by nothing, because the feed projection joined three tables and
--     dropped everything else;
--   * `needs_near()` was the only proximity function, while Discover promises
--     communities near you and the roadmap asks for impact too;
--   * there was no search of any kind — no index, no column, no entry point —
--     although Phase 10's launchable set names it;
--   * every list ended at a fixed limit with no way to continue.
-- ===========================================================================

-- ===========================================================================
-- 1. The feed reads what it has been emitting
--
-- `communities_emit_created` has written a `community.created` row on every
-- insert since Phase 6. `activity_feed` joined impacts, needs and recognitions
-- and closed with `where coalesce(i.id, n.id, rec.id) is not null`, so those
-- rows accumulated and were dropped on every read. Feed V1's content list
-- names "Community actions" explicitly.
--
-- The join is the same shape as the other three and inherits the same
-- guarantee: `security_invoker` means a community this reader may not see
-- contributes no row and no fields, so a private group cannot surface in the
-- feed by way of an event nobody thought about.
-- ===========================================================================
create or replace view public.activity_feed
with (security_invoker = true) as
select
  e.id                                            as event_id,
  e.event_type,
  e.entity_type,
  e.entity_id,
  e.occurred_at,
  case when e.entity_type = 'need' and n.is_anonymous then null else e.actor_id end
                                                  as actor_id,
  coalesce(i.title, n.title, c.name)              as title,
  coalesce(i.story, n.description, rec.message, c.description)
                                                  as body,
  coalesce(i.category_id, n.category_id)          as category_id,
  coalesce(i.community_id, n.community_id, c.id)  as community_id,
  coalesce(i.city, n.city, c.city)                as city,
  coalesce(i.region, n.region, c.region)          as region,
  coalesce(i.country_code, n.country_code, c.country_code)
                                                  as country_code,
  n.urgency                                       as need_urgency,
  n.status                                        as need_status,
  i.trust_state                                   as impact_trust_state,
  rec.recipient_profile_id                        as recognition_recipient_id,
  (
    case when exists (
      select 1 from public.profile_interests pi
      where pi.profile_id = (select auth.uid())
        and pi.category_id = coalesce(i.category_id, n.category_id)
    ) then 3 else 0 end
    + case when lower(coalesce(i.city, n.city, c.city)) = lower(p.city) and p.city is not null
           then 2 else 0 end
    + case when lower(coalesce(i.region, n.region, c.region)) = lower(p.region)
             and p.region is not null
           then 1 else 0 end
    + case when coalesce(i.community_id, n.community_id, c.id) is not null
             and public.is_community_member(coalesce(i.community_id, n.community_id, c.id))
           then 3 else 0 end
    + case when e.entity_type = 'need' and n.status in ('open', 'in_progress')
           then 2 else 0 end
    + case when e.event_type = 'need.resolved' then 2 else 0 end
    + case when e.event_type = 'impact.replicated' then 2 else 0 end
  )                                               as relevance
from public.activity_events e
left join public.impacts i
  on e.entity_type = 'impact' and i.id = e.entity_id and i.deleted_at is null
left join public.needs_public n
  on e.entity_type = 'need' and n.id = e.entity_id
left join public.recognitions rec
  on e.entity_type = 'recognition' and rec.id = e.entity_id and rec.deleted_at is null
left join public.communities c
  on e.entity_type = 'community' and c.id = e.entity_id
     and c.deleted_at is null and c.status = 'active'
left join public.profiles p
  on p.id = (select auth.uid())
where coalesce(i.id, n.id, rec.id, c.id) is not null
  and not public.has_muted((select auth.uid()), e.actor_id);

comment on view public.activity_feed is
  'Feed projection. Every displayed and ranked field is joined from the source '
  'under the caller''s RLS, so private content cannot appear even in summary. '
  'Relevance is computed from place, interests and community only — it never '
  'references reactions, views or any other measure of attention. Actors the '
  'reader has muted are dropped, silently and one-way.';

-- ---------------------------------------------------------------------------
-- Keyset pagination for the feed
--
-- Every list in this product ended at a fixed limit with nothing past it: feed
-- 30, open Needs 30, communities and notifications 50. Content beyond that was
-- unreachable — not slow to reach, unreachable.
--
-- Offset paging would be the easy answer and the wrong one: the feed is sorted
-- by a computed relevance, so a row inserted between two page loads shifts
-- every subsequent offset and a reader silently skips items. A keyset carries
-- the exact position instead.
--
-- The sort is (relevance desc, occurred_at desc, event_id desc), and all three
-- are needed: relevance is a small integer and ties constantly, occurred_at
-- can tie in a busy second, and `event_id` is what finally makes the order
-- total. A cursor missing its last component is a cursor that loops.
-- ---------------------------------------------------------------------------
create or replace function public.activity_feed_page(
  p_event_types text[] default null,
  p_after_relevance int default null,
  p_after_occurred_at timestamptz default null,
  p_after_event_id bigint default null,
  p_limit int default 30
)
returns setof public.activity_feed
language sql
stable
security invoker
set search_path = ''
as $$
  select f.*
  from public.activity_feed f
  where (p_event_types is null or f.event_type = any(p_event_types))
    and (
      p_after_event_id is null
      or (f.relevance, f.occurred_at, f.event_id)
         < (p_after_relevance, p_after_occurred_at, p_after_event_id)
    )
  order by f.relevance desc, f.occurred_at desc, f.event_id desc
  limit greatest(1, least(p_limit, 100));
$$;

grant execute on function public.activity_feed_page(text[], int, timestamptz, bigint, int)
  to anon, authenticated;

comment on function public.activity_feed_page is
  'One page of the feed, positioned by a keyset rather than an offset. The '
  'ranking is computed, so an offset would let a reader skip items silently '
  'whenever anything was inserted between two page loads.';

-- ===========================================================================
-- 2. Local discovery, for the other two things that have a place
--
-- `needs_near()` has been the only proximity function since Phase 5, while the
-- roadmap asks for Needs, Impact, Communities and Activities near me — and
-- Discover has a "communities near you" card promising exactly that.
--
-- Same coarseness as the original and the same refusal: city, then region,
-- then nothing. There is no coordinate in this schema, so there is no distance
-- to compute, and a "3.2 km away" on top of a city-level field would be an
-- invention.
-- ===========================================================================
create or replace function public.impacts_near(
  p_city text,
  p_region text,
  p_limit int default 20
)
returns setof public.impacts
language sql
stable
security invoker
set search_path = ''
as $$
  select i.*
  from public.impacts i
  where i.status = 'published'
    and i.deleted_at is null
    and (
      (p_city is not null and lower(i.city) = lower(p_city))
      or (p_region is not null and lower(i.region) = lower(p_region))
    )
  order by
    case when lower(i.city) = lower(p_city) then 0 else 1 end,
    i.published_at desc nulls last,
    i.created_at desc
  limit greatest(1, least(p_limit, 100));
$$;

grant execute on function public.impacts_near(text, text, int) to anon, authenticated;

comment on function public.impacts_near(text, text, int) is
  'Published stories in a city or region, under the reader''s own policies. '
  'No distance: the product stores a city and nothing finer.';

create or replace function public.communities_near(
  p_city text,
  p_region text,
  p_limit int default 20
)
returns setof public.communities
language sql
stable
security invoker
set search_path = ''
as $$
  select c.*
  from public.communities c
  where c.status = 'active'
    and c.deleted_at is null
    and (
      (p_city is not null and lower(c.city) = lower(p_city))
      or (p_region is not null and lower(c.region) = lower(p_region))
    )
  order by
    case when lower(c.city) = lower(p_city) then 0 else 1 end,
    -- Then alphabetically, deliberately. Ordering communities by size or
    -- activity is a league table, and a group that helps four people well is
    -- not behind one that helps forty badly.
    c.name
  limit greatest(1, least(p_limit, 100));
$$;

grant execute on function public.communities_near(text, text, int) to anon, authenticated;

comment on function public.communities_near(text, text, int) is
  'Active communities in a city or region, under the reader''s own policies, '
  'ordered by place and then by name. Never by size.';

-- ===========================================================================
-- 3. Search
--
-- There has been no search of any kind: no index, no column, no entry point,
-- although Phase 10's launchable MVP set names "Search / Discover". Past the
-- first thirty items, content was not findable at all.
--
-- Three decisions worth stating.
--
-- **Three configurations, not one.** A single `to_tsvector('english', …)` on a
-- product whose primary language is German would stem nothing useful: German
-- compounds and inflections would go unmatched, and "Kitaplatz" would never
-- find "Kita-Plätze". The vector is the concatenation of the German, French
-- and English analyses of the same text, so a query in any of the three finds
-- what it should. It costs storage and buys correctness in the languages this
-- product actually serves.
--
-- **Generated columns, not triggers.** `to_tsvector(regconfig, text)` is
-- immutable when the configuration is a literal, so the column can be computed
-- by the database and cannot drift from the row it describes. A trigger would
-- be one more thing to forget in a backfill.
--
-- **Read through a `security_invoker` view.** Search is the single most
-- dangerous surface in a product with private content: an index that answers
-- "does a story containing this word exist" is a disclosure even when it never
-- shows the story. So results come back through a view whose every branch
-- joins the source table under the reader's own policies. A row they may not
-- read produces nothing — not a title, not a snippet, not a count.
-- ===========================================================================

alter table public.impacts
  add column search_vector tsvector generated always as (
    to_tsvector('german',  coalesce(title, '') || ' ' || coalesce(story, '')) ||
    to_tsvector('french',  coalesce(title, '') || ' ' || coalesce(story, '')) ||
    to_tsvector('english', coalesce(title, '') || ' ' || coalesce(story, ''))
  ) stored;

alter table public.needs
  add column search_vector tsvector generated always as (
    to_tsvector('german',  coalesce(title, '') || ' ' || coalesce(description, '')) ||
    to_tsvector('french',  coalesce(title, '') || ' ' || coalesce(description, '')) ||
    to_tsvector('english', coalesce(title, '') || ' ' || coalesce(description, ''))
  ) stored;

alter table public.communities
  add column search_vector tsvector generated always as (
    to_tsvector('german',  coalesce(name, '') || ' ' || coalesce(description, '')) ||
    to_tsvector('french',  coalesce(name, '') || ' ' || coalesce(description, '')) ||
    to_tsvector('english', coalesce(name, '') || ' ' || coalesce(description, ''))
  ) stored;

create index impacts_search_idx     on public.impacts     using gin (search_vector);
create index needs_search_idx       on public.needs       using gin (search_vector);
create index communities_search_idx on public.communities using gin (search_vector);

comment on column public.impacts.search_vector is
  'German, French and English analyses of the same text, concatenated. One '
  'configuration would leave two of this product''s three languages unstemmed.';

/**
 * One query, three kinds of result.
 *
 * `websearch_to_tsquery` rather than `plainto_tsquery`, so quoted phrases and
 * `-excluded` work the way people already expect from every other search box
 * they have used. A malformed query returns nothing rather than raising.
 *
 * The ranking is `ts_rank_cd`, which is textual relevance and nothing else.
 * There is deliberately no term for recency, reactions, author or reach: a
 * search that quietly prefers popular results is a popularity ranking wearing
 * a different name, and this product does not have one of those anywhere else
 * either.
 *
 * Needs come through `needs_public`, so an anonymous request is findable
 * without its author — the same guarantee every other read of a Need has.
 */
create or replace function public.search_everything(
  p_query text,
  p_locale public.app_locale default 'de',
  p_limit int default 20
)
returns table (
  kind public.entity_type,
  id uuid,
  slug text,
  title text,
  snippet text,
  city text,
  rank real
)
language sql
stable
security invoker
set search_path = ''
as $$
  with q as (
    select websearch_to_tsquery(
      -- Cast: a `case` yields text, and the two-argument form wants a
      -- `regconfig`. Without it PostgreSQL looks for a function that does not
      -- exist and says so at migration time rather than at query time, which
      -- is the better of the two places to find out.
      (case p_locale when 'fr' then 'french' when 'en' then 'english' else 'german' end)::regconfig,
      coalesce(p_query, '')
    ) as tsq
  )
  select * from (
    select
      'impact'::public.entity_type,
      i.id,
      null::text,
      i.title,
      -- A snippet, not the story. Two hundred characters is enough to decide
      -- whether to open something and short enough that a search result is
      -- never a way to read private-adjacent content in bulk.
      left(i.story, 200),
      i.city,
      ts_rank_cd(i.search_vector, (select tsq from q))
    from public.impacts i
    where i.status = 'published'
      and i.deleted_at is null
      and i.search_vector @@ (select tsq from q)

    union all

    select
      'need'::public.entity_type,
      n.id,
      null::text,
      n.title,
      left(n.description, 200),
      n.city,
      ts_rank_cd(
        to_tsvector('german',  coalesce(n.title, '') || ' ' || coalesce(n.description, '')) ||
        to_tsvector('french',  coalesce(n.title, '') || ' ' || coalesce(n.description, '')) ||
        to_tsvector('english', coalesce(n.title, '') || ' ' || coalesce(n.description, '')),
        (select tsq from q)
      )
    from public.needs_public n
    where n.status in ('open', 'in_progress')
      and to_tsvector('german',  coalesce(n.title, '') || ' ' || coalesce(n.description, '')) ||
          to_tsvector('french',  coalesce(n.title, '') || ' ' || coalesce(n.description, '')) ||
          to_tsvector('english', coalesce(n.title, '') || ' ' || coalesce(n.description, ''))
          @@ (select tsq from q)

    union all

    select
      'community'::public.entity_type,
      c.id,
      c.slug,
      c.name,
      left(c.description, 200),
      c.city,
      ts_rank_cd(c.search_vector, (select tsq from q))
    from public.communities c
    where c.status = 'active'
      and c.deleted_at is null
      and c.search_vector @@ (select tsq from q)
  ) results (kind, id, slug, title, snippet, city, rank)
  where (select tsq from q) is not null
    and (select tsq from q) <> ''::tsquery
  order by rank desc, title
  limit greatest(1, least(p_limit, 50));
$$;

grant execute on function public.search_everything(text, public.app_locale, int)
  to anon, authenticated;

comment on function public.search_everything is
  'Full-text search across published stories, open requests and active '
  'communities, in de/fr/en. `security invoker`, so every branch runs under '
  'the reader''s own policies — a row they may not read produces nothing at '
  'all, not even the knowledge that it matched. Ranked by textual relevance '
  'only: no recency, no reactions, no reach.';
