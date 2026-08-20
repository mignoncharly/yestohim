-- ===========================================================================
-- PHASE 13 — Impact Graph, Impact Footprint, Year of Impact.
--
-- The objective names its own trap: "turn accumulated trustworthy activity
-- into meaningful longitudinal understanding **without producing a single
-- gamifiable status number**". Every phase so far has refused a score by
-- refusing to accumulate. This one accumulates, which makes it the phase most
-- likely to produce the thing the whole product exists as an alternative to.
--
-- Four defences, in the order they matter:
--
--   1. **The dimensions have different units.** People, communities,
--      initiatives, months, people. `23 + 3 + 4` is not a number; it is a
--      category error. This is stronger than a rule against summing, because
--      it makes summing meaningless rather than forbidden.
--
--   2. **Nothing is stored.** Same reasoning as `trust_signals`: a column can
--      be sorted, a function has to be called per person. There is no
--      `ORDER BY footprint`.
--
--   3. **Everything is reader-scoped.** `security invoker` throughout, so two
--      people looking at the same profile legitimately see different numbers.
--      A figure that changes depending on who is asking cannot be a rank.
--
--   4. **Nothing is comparative.** No percentile, no "more than last year", no
--      "top 10% of helpers in Mainz". A figure about you that positions you
--      against other people is a leaderboard with one row.
--
-- The remaining exit criteria are about arithmetic honesty: direct and
-- indirect impact must not be double-counted, and a private story must never
-- reach a share artifact.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- 1. The graph, from a person
--
-- Phase 7 answers impact → impact. The question this phase adds is the one a
-- person actually asks: "what did *what I did* lead to?" — which is the union
-- of every lineage below every story they wrote, counted once.
--
-- PostgreSQL is sufficient, and the roadmap says so explicitly. A recursive CTE
-- over a few thousand edges is not a reason to run a graph database.
-- ---------------------------------------------------------------------------

create or replace function public.person_ripple(p_profile_id uuid)
returns table (
  direct_people integer,
  inspired_people integer,
  replicated_initiatives integer,
  indirect_people integer,
  communities integer
)
language sql
stable
security invoker
set search_path = ''
as $$
  with own_impacts as (
    select i.id
    from public.impacts i
    where i.author_id = p_profile_id
      and i.status = 'published'
      and i.deleted_at is null
  ),
  -- Every story downstream of anything they wrote, **as a set**. A story
  -- reachable from two of their initiatives is one story; without the
  -- distinct-by-union here the indirect figure would double-count exactly the
  -- people the exit criterion is about.
  descendants as (
    select distinct d.impact_id
    from own_impacts o
    cross join lateral public.impact_descendants(o.id, 8) d
    -- And never their own work: a story of theirs that descends from another
    -- story of theirs is direct impact already counted, not indirect reach.
    where d.impact_id not in (select id from own_impacts)
  ),
  direct as (
    select coalesce(sum(b.people_count), 0)::integer as n
    from public.impact_beneficiaries b
    join own_impacts o on o.id = b.impact_id
  ),
  inspired as (
    select count(*)::integer as n from (
      select r.profile_id
      from public.impact_reactions r
      join own_impacts o on o.id = r.impact_id
      where r.reaction_type in ('inspired_me', 'replicated', 'want_to_help')
      union
      select rep.declared_by
      from public.impact_replications rep
      join own_impacts o on o.id = rep.source_impact_id
    ) people
    -- Being inspired by your own work is not a signal.
    where people.profile_id is distinct from p_profile_id
  ),
  indirect as (
    select coalesce(sum(b.people_count), 0)::integer as n
    from public.impact_beneficiaries b
    join descendants d on d.impact_id = b.impact_id
  ),
  reached_communities as (
    select count(distinct i.community_id)::integer as n
    from public.impacts i
    join own_impacts o on o.id = i.id
    where i.community_id is not null
  )
  select
    (select n from direct),
    (select n from inspired),
    (select count(*)::integer from descendants),
    (select n from indirect),
    (select n from reached_communities);
$$;

grant execute on function public.person_ripple(uuid) to anon, authenticated;

comment on function public.person_ripple(uuid) is
  'What one person''s documented actions led to, counted once. A story '
  'reachable from two of their initiatives is one story, and their own work '
  'is never counted as its own indirect reach. Reader-scoped, so nobody '
  'learns of a private story through a total.';

/**
 * The lineage as nodes and edges, for drawing.
 *
 * Returns what the reader may see and stops at the boundary — a branch that
 * continues into content they cannot read simply ends, with no hint that it
 * continued. Phase 7 established that asymmetry for the Ripple; a graph
 * rendering is the place it would most easily be undone, because a dangling
 * edge is visually obvious and the temptation is to draw a placeholder node.
 * There is no placeholder node.
 */
create or replace function public.impact_graph(
  p_impact_id uuid,
  p_depth int default 4
)
returns table (
  impact_id uuid,
  parent_impact_id uuid,
  title text,
  city text,
  depth integer,
  people_count integer,
  is_root boolean
)
language sql
stable
security invoker
set search_path = ''
as $$
  with nodes as (
    select p_impact_id as id, null::uuid as parent, 0 as depth
    union all
    select d.impact_id, d.parent_id, d.depth
    from public.impact_descendants(p_impact_id, greatest(least(p_depth, 8), 1)) d
  )
  select
    n.id,
    n.parent,
    i.title,
    i.city,
    n.depth,
    coalesce((
      select sum(b.people_count)::integer
      from public.impact_beneficiaries b
      where b.impact_id = i.id
    ), 0),
    n.depth = 0
  from nodes n
  -- The join is the filter. A node the reader cannot read has no row in
  -- `impacts` for them, so it leaves the graph entirely rather than appearing
  -- as an anonymous box.
  join public.impacts i on i.id = n.id
  order by n.depth, i.created_at;
$$;

grant execute on function public.impact_graph(uuid, int) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. The Impact Footprint
--
-- Five dimensions, five different units, no total. The roadmap's own example
-- of what to avoid is `Impact Score: 8,473`, and the reason a single number is
-- worse than five is not that it is less informative — it is that it can be
-- compared, and once it can be compared people optimise it.
-- ---------------------------------------------------------------------------

create or replace function public.impact_footprint(p_profile_id uuid)
returns table (
  dimension text,
  value integer,
  /**
   * What the number counts. Present so the UI cannot render five figures as if
   * they were the same quantity, and so that anybody tempted to add them has
   * to notice they are adding people to months.
   */
  unit text
)
language sql
stable
security invoker
set search_path = ''
as $$
  with own_impacts as (
    select i.id, i.community_id, i.happened_on, i.created_at
    from public.impacts i
    where i.author_id = p_profile_id
      and i.status = 'published'
      and i.deleted_at is null
  ),
  ripple as (
    select * from public.person_ripple(p_profile_id)
  ),
  helped as (
    select count(*)::integer as n
    from public.help_offers o
    where o.helper_id = p_profile_id and o.status = 'completed'
  ),
  -- Communities they contributed *to*, not communities they joined. Joining is
  -- not a contribution and counting it as one would make the dimension a
  -- membership count.
  contributed as (
    select count(distinct community_id)::integer as n
    from own_impacts
    where community_id is not null
  ),
  /**
   * Consistency is months in which something happened — not a streak.
   *
   * A streak punishes a gap, and the gap is usually somebody's illness, new
   * baby, or bad year. Counting distinct months says "you have been doing this
   * for a while" without turning a pause into a loss.
   */
  months as (
    select count(distinct date_trunc('month', coalesce(happened_on::timestamptz, created_at)))::integer as n
    from own_impacts
  ),
  recognised as (
    select count(distinct r.author_id)::integer as n
    from public.recognitions r
    where r.recipient_profile_id = p_profile_id
      and r.consent_state = 'granted'
      and r.status = 'published'
      and r.deleted_at is null
  )
  select 'direct_impact',
         (select direct_people from ripple) + (select n from helped),
         'people'
  union all
  select 'community_contribution', (select n from contributed), 'communities'
  union all
  select 'replication', (select replicated_initiatives from ripple), 'initiatives'
  union all
  select 'consistency', (select n from months), 'months'
  union all
  select 'recognition', (select n from recognised), 'people';
$$;

grant execute on function public.impact_footprint(uuid) to anon, authenticated;

comment on function public.impact_footprint(uuid) is
  'Five dimensions of one person''s documented contribution, in five '
  'different units so that adding them is a category error rather than a '
  'forbidden operation. Never stored, never summed, never compared: there is '
  'no total, no percentile and no ranking anywhere in this schema.';

-- ---------------------------------------------------------------------------
-- 3. Your Year of Impact
--
-- About yourself, for yourself. Generating one *about somebody else* would be
-- a surveillance product with a friendly name, so the function ignores its
-- caller's opinion about whose year it is.
-- ---------------------------------------------------------------------------

create or replace function public.year_of_impact(p_year int)
returns table (
  metric text,
  value integer,
  unit text
)
language sql
stable
security invoker
set search_path = ''
as $$
  with me as (select (select auth.uid()) as id),
  bounds as (
    select make_timestamptz(p_year, 1, 1, 0, 0, 0) as starts,
           make_timestamptz(p_year + 1, 1, 1, 0, 0, 0) as ends
  ),
  own_impacts as (
    select i.id, i.community_id
    from public.impacts i, me, bounds
    where i.author_id = me.id
      and i.status = 'published'
      and i.deleted_at is null
      and coalesce(i.happened_on::timestamptz, i.created_at) >= bounds.starts
      and coalesce(i.happened_on::timestamptz, i.created_at) < bounds.ends
  ),
  directly_helped as (
    select coalesce(sum(b.people_count), 0)::integer as n
    from public.impact_beneficiaries b
    join own_impacts o on o.id = b.impact_id
  ),
  recognised_by as (
    select count(distinct r.author_id)::integer as n
    from public.recognitions r, me, bounds
    where r.recipient_profile_id = me.id
      and r.consent_state = 'granted'
      and r.status = 'published'
      and r.deleted_at is null
      and r.created_at >= bounds.starts and r.created_at < bounds.ends
  ),
  initiatives as (
    select count(distinct rep.replica_impact_id)::integer as n
    from public.impact_replications rep
    join own_impacts o on o.id = rep.source_impact_id
    where rep.status = 'completed' and rep.replica_impact_id is not null
  ),
  -- Deduplicated across every story of theirs, for the same reason
  -- `person_ripple` deduplicates: one downstream story reached by two routes
  -- is one story's worth of people.
  descendants as (
    select distinct d.impact_id
    from own_impacts o
    cross join lateral public.impact_descendants(o.id, 8) d
    where d.impact_id not in (select id from own_impacts)
  ),
  indirect as (
    select coalesce(sum(b.people_count), 0)::integer as n
    from public.impact_beneficiaries b
    join descendants d on d.impact_id = b.impact_id
  ),
  communities as (
    select count(distinct community_id)::integer as n
    from own_impacts where community_id is not null
  )
  select 'people_directly_helped', (select n from directly_helped), 'people'
  union all
  select 'people_who_recognized_you', (select n from recognised_by), 'people'
  union all
  select 'initiatives_inspired', (select n from initiatives), 'initiatives'
  union all
  select 'people_reached_indirectly', (select n from indirect), 'people'
  union all
  select 'communities_involved', (select n from communities), 'communities'
  union all
  select 'stories_documented', (select count(*)::integer from own_impacts), 'stories';
$$;

grant execute on function public.year_of_impact(int) to authenticated;

comment on function public.year_of_impact(int) is
  'Your own year, for you. Takes no profile id on purpose — an annual summary '
  'generated about somebody else is surveillance with a friendly name.';

/**
 * Your most meaningful stories of a year.
 *
 * "Meaningful" is defined as *another person did something that took effort*:
 * their beneficiary confirmed it, somebody recognised them for it, or somebody
 * copied it. Deliberately not the most-reacted — a reaction is one tap, and
 * ranking by taps would make this the engagement feed the product refuses
 * everywhere else.
 *
 * `is_shareable` is computed here rather than in the application, because it
 * is the predicate that decides whether something leaves the product and there
 * should be exactly one place that decides it per layer.
 */
create or replace function public.meaningful_stories(p_year int, p_limit int default 3)
returns table (
  impact_id uuid,
  title text,
  happened_on date,
  people_count integer,
  confirmed boolean,
  recognitions integer,
  replications integer,
  is_shareable boolean
)
language sql
stable
security invoker
set search_path = ''
as $$
  with me as (select (select auth.uid()) as id),
  bounds as (
    select make_timestamptz(p_year, 1, 1, 0, 0, 0) as starts,
           make_timestamptz(p_year + 1, 1, 1, 0, 0, 0) as ends
  ),
  own_impacts as (
    select i.*
    from public.impacts i, me, bounds
    where i.author_id = me.id
      and i.status = 'published'
      and i.deleted_at is null
      and coalesce(i.happened_on::timestamptz, i.created_at) >= bounds.starts
      and coalesce(i.happened_on::timestamptz, i.created_at) < bounds.ends
  ),
  scored as (
    select
      i.id,
      i.title,
      i.happened_on,
      i.visibility,
      coalesce((
        select sum(b.people_count)::integer from public.impact_beneficiaries b
        where b.impact_id = i.id
      ), 0) as people,
      i.trust_state = 'beneficiary_confirmed' as confirmed,
      (
        select count(*)::integer from public.recognitions r
        where r.impact_id = i.id
          and r.consent_state = 'granted' and r.status = 'published'
      ) as recognitions,
      (
        select count(*)::integer from public.impact_replications rep
        where rep.source_impact_id = i.id
          and rep.status = 'completed' and rep.replica_impact_id is not null
      ) as replications,
      -- The Phase 8 rule, in SQL: published, public, and no named beneficiary
      -- still deciding.
      i.status = 'published'
        and i.visibility = 'public'
        and not exists (
          select 1 from public.impact_beneficiaries b
          where b.impact_id = i.id
            and not b.is_anonymous
            and b.consent_state = 'pending'
        ) as shareable
    from own_impacts i
  )
  select id, title, happened_on, people, confirmed, recognitions, replications, shareable
  from scored
  -- Ordered by whether other people engaged, then by reach, then by date.
  -- Nothing here is a score: the ordering is not returned and not comparable
  -- across people, because every story in it belongs to the same person.
  where confirmed or recognitions > 0 or replications > 0
  order by
    (case when confirmed then 1 else 0 end
     + least(recognitions, 3) + least(replications, 3)) desc,
    people desc,
    happened_on desc nulls last
  limit greatest(p_limit, 0);
$$;

grant execute on function public.meaningful_stories(int, int) to authenticated;

comment on function public.meaningful_stories is
  'The stories of a year that another person engaged with — confirmed, '
  'recognised or copied. Never the most-reacted: a reaction is one tap, and '
  'ranking by taps is the engagement feed this product refuses elsewhere.';

-- ---------------------------------------------------------------------------
-- 4. Sharing a year
--
-- Off by default and per-year. "Private stories are excluded from external
-- share artifacts unless explicitly allowed" is enforced twice — the artifact
-- only ever contains stories `meaningful_stories` marks shareable, and the
-- artifact itself does not exist until somebody turns it on.
-- ---------------------------------------------------------------------------

create table public.year_shares (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  year integer not null,
  /** Random, so a shared year cannot be found by guessing a profile id. */
  token text not null unique default encode(gen_random_bytes(16), 'hex'),
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  primary key (profile_id, year),
  constraint year_shares_year_range check (year between 2020 and 2100)
);

comment on table public.year_shares is
  'An opt-in, per-year, revocable link. The token is random rather than '
  'derived from the profile, so possession of somebody''s id does not grant '
  'possession of their year.';

alter table public.year_shares enable row level security;

create policy "year_shares: own rows"
  on public.year_shares for all
  to authenticated
  using (profile_id = (select auth.uid()))
  with check (profile_id = (select auth.uid()));

/**
 * Reading a shared year, by token.
 *
 * `security definer`, because the whole point is that somebody signed out can
 * open the link. That makes this the most dangerous function in the phase, so
 * it returns figures and nothing else — no story text, no titles, no ids, no
 * name. A number cannot identify anybody; a list of story titles can.
 */
create or replace function public.shared_year(p_token text)
returns table (
  metric text,
  value integer,
  unit text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_profile uuid;
  v_year integer;
begin
  select s.profile_id, s.year into v_profile, v_year
  from public.year_shares s
  where s.token = p_token and s.revoked_at is null;

  if v_profile is null then
    return;
  end if;

  return query
  with bounds as (
    select make_timestamptz(v_year, 1, 1, 0, 0, 0) as starts,
           make_timestamptz(v_year + 1, 1, 1, 0, 0, 0) as ends
  ),
  -- Public and published only. The figures on a public card are computed from
  -- exactly the stories a stranger could already read one by one, so the card
  -- adds up what it does not disclose.
  own_impacts as (
    select i.id, i.community_id
    from public.impacts i, bounds
    where i.author_id = v_profile
      and i.status = 'published'
      and i.visibility = 'public'
      and i.deleted_at is null
      and coalesce(i.happened_on::timestamptz, i.created_at) >= bounds.starts
      and coalesce(i.happened_on::timestamptz, i.created_at) < bounds.ends
  ),
  helped as (
    select coalesce(sum(b.people_count), 0)::integer as n
    from public.impact_beneficiaries b
    join own_impacts o on o.id = b.impact_id
  ),
  recognised as (
    select count(distinct r.author_id)::integer as n
    from public.recognitions r, bounds
    where r.recipient_profile_id = v_profile
      and r.consent_state = 'granted'
      and r.status = 'published'
      and r.visibility = 'public'
      and r.deleted_at is null
      and r.created_at >= bounds.starts and r.created_at < bounds.ends
  ),
  initiatives as (
    select count(distinct rep.replica_impact_id)::integer as n
    from public.impact_replications rep
    join own_impacts o on o.id = rep.source_impact_id
    where rep.status = 'completed' and rep.replica_impact_id is not null
  ),
  communities as (
    select count(distinct community_id)::integer as n
    from own_impacts where community_id is not null
  )
  select 'people_directly_helped', (select n from helped), 'people'
  union all
  select 'people_who_recognized_you', (select n from recognised), 'people'
  union all
  select 'initiatives_inspired', (select n from initiatives), 'initiatives'
  union all
  select 'communities_involved', (select n from communities), 'communities'
  union all
  select 'stories_documented', (select count(*)::integer from own_impacts), 'stories';
end;
$$;

revoke execute on function public.shared_year(text) from public;
grant execute on function public.shared_year(text) to anon, authenticated;

comment on function public.shared_year is
  'A shared year, by token, readable signed out. Returns figures only — never '
  'a title, an id or a name — and counts only public published stories, so it '
  'adds up nothing a stranger could not already read.';

create index year_shares_token_idx on public.year_shares (token) where revoked_at is null;
create index impacts_author_happened_idx
  on public.impacts (author_id, happened_on)
  where status = 'published' and deleted_at is null;
