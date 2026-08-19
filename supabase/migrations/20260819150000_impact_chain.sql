-- ===========================================================================
-- Phase 7 — Replication, the Impact Chain, and the Ripple.
--
-- The claim this phase makes is the product's strongest and its most fragile:
-- that an action here did not just happen, but caused more of the same
-- elsewhere. Two things have to be true for that claim to be worth anything.
--
--   1. **A replica is a real action, not a counter.** `impact_replications`
--      records an intention; it only becomes part of the lineage when the
--      person actually writes the story of what they did. Until then the chain
--      says nothing.
--
--   2. **The lineage cannot lie.** A cycle would let a chain report infinite
--      descendants, and a chain assembled from rows the reader cannot see
--      would leak the existence of private stories through a number. Both are
--      handled below, and they are handled differently on purpose: integrity
--      is checked with full visibility, reach is computed with the reader's.
-- ===========================================================================

-- --------------------------------------------------------------------------
-- Cycle prevention
--
-- SECURITY DEFINER, and deliberately so. Whether a link would close a loop is
-- a question about the graph, not about the person asking: if the check ran
-- under the caller's own visibility, two people could build a cycle through a
-- private story that neither of them can see. Integrity is not a privacy
-- decision, and this function returns only a boolean about structure.
-- --------------------------------------------------------------------------
create or replace function public.impact_relation_would_cycle(
  p_parent_id uuid,
  p_child_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  with recursive descendants as (
    -- Everything reachable *downwards* from the proposed child.
    select r.child_impact_id as id, 1 as depth
    from public.impact_relations r
    where r.parent_impact_id = p_child_id

    union all

    select r.child_impact_id, d.depth + 1
    from public.impact_relations r
    join descendants d on d.id = r.parent_impact_id
    -- A hard stop. Without it a cycle that already exists — from a direct
    -- insert, a restore, a migration — would hang this check forever rather
    -- than reporting it.
    where d.depth < 32
  )
  select p_parent_id = p_child_id
      or exists (select 1 from descendants where id = p_parent_id);
$$;

create or replace function public.guard_impact_relation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.parent_impact_id = new.child_impact_id then
    raise exception 'a story cannot descend from itself' using errcode = '23514';
  end if;

  if public.impact_relation_would_cycle(new.parent_impact_id, new.child_impact_id) then
    raise exception 'that link would close a loop in the impact chain'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

create trigger impact_relations_guard_cycle
  before insert or update on public.impact_relations
  for each row execute function public.guard_impact_relation();

-- One edge per pair per kind: a replication declared twice is still one
-- lineage, and a duplicate would double every count downstream of it.
create unique index impact_relations_unique_edge
  on public.impact_relations (parent_impact_id, child_impact_id, relation_type);

/*
 * Declaring lineage.
 *
 * Phase 1 gave `impact_relations` a read policy and no write policy at all, so
 * the only edges that could exist were the ones the replication trigger made.
 * That covers `replication` and leaves `inspiration` and `continuation` — both
 * part of the frozen vocabulary — with no way to be said.
 *
 * The rule here is directional, and the direction is the point: **you may say
 * what inspired your work; you may not say what your work inspired.** Credit
 * in this product is given, never taken, exactly as it is with recognitions
 * and confirmations. So the author of the *child* story writes the edge, and
 * only towards a story they can actually read.
 */
create policy "impact_relations: declare what your own story came from"
  on public.impact_relations for insert
  to authenticated
  with check (
    created_by = (select auth.uid())
    and exists (
      select 1 from public.impacts child
      where child.id = impact_relations.child_impact_id
        and child.author_id = (select auth.uid())
        and child.deleted_at is null
    )
    and public.can_read_impact(parent_impact_id)
  );

create policy "impact_relations: withdraw what you declared"
  on public.impact_relations for delete
  to authenticated
  using (
    exists (
      select 1 from public.impacts child
      where child.id = impact_relations.child_impact_id
        and child.author_id = (select auth.uid())
    )
  );

-- --------------------------------------------------------------------------
-- A declaration becomes lineage only when there is a story behind it
--
-- `impact_replications` holds "I am going to do this too", which is a
-- perfectly good thing to say and not yet a link. The edge appears when the
-- person points at the story they actually wrote — and only if it is their
-- own, so that nobody can attach somebody else's work as their replica.
-- --------------------------------------------------------------------------
create or replace function public.link_replication_to_chain()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_replica_author uuid;
begin
  if new.replica_impact_id is null then
    return new;
  end if;

  if tg_op = 'UPDATE' and old.replica_impact_id is not distinct from new.replica_impact_id then
    return new;
  end if;

  select author_id into v_replica_author
  from public.impacts
  where id = new.replica_impact_id and deleted_at is null;

  if v_replica_author is null then
    raise exception 'that story does not exist' using errcode = '23503';
  end if;

  if v_replica_author <> new.declared_by then
    raise exception 'you can only point at a story you wrote' using errcode = '42501';
  end if;

  insert into public.impact_relations
    (parent_impact_id, child_impact_id, relation_type, created_by)
  values (new.source_impact_id, new.replica_impact_id, 'replication', new.declared_by)
  on conflict (parent_impact_id, child_impact_id, relation_type) do nothing;

  return new;
end;
$$;

create trigger impact_replications_link_chain
  before insert or update of replica_impact_id on public.impact_replications
  for each row execute function public.link_replication_to_chain();

-- --------------------------------------------------------------------------
-- Feed events
--
-- Phase 5 emitted `impact.replicated` the moment somebody declared an
-- intention. The feed renders that event as "this spread further", which an
-- intention is not yet. The event now waits for the replication to complete.
-- --------------------------------------------------------------------------
drop trigger if exists impact_replications_emit on public.impact_replications;

create or replace function public.emit_impact_replicated()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'completed' and (tg_op = 'INSERT' or old.status is distinct from 'completed')
  then
    insert into public.activity_events (event_type, entity_type, entity_id, actor_id)
    values ('impact.replicated', 'impact', new.source_impact_id, new.declared_by)
    on conflict (event_type, entity_id) do nothing;
  end if;
  return new;
end;
$$;

create trigger impact_replications_emit_insert
  after insert on public.impact_replications
  for each row execute function public.emit_impact_replicated();

create trigger impact_replications_emit_update
  after update of status on public.impact_replications
  for each row execute function public.emit_impact_replicated();

-- ===========================================================================
-- Traversing the chain
--
-- `security invoker`, which is the opposite choice from the cycle check and
-- for the opposite reason. Every row here is *shown* to somebody, so every row
-- must pass their own policies. A private story in the middle of a chain
-- simply ends the branch for that reader.
--
-- The consequence is worth stating plainly: two people can see different
-- chains for the same story, and the smaller one is not wrong. The alternative
-- — counting hidden nodes so the totals agree — would announce the existence
-- of private stories through a number, which is the same disclosure by
-- arithmetic.
-- ===========================================================================
create or replace function public.impact_descendants(
  p_impact_id uuid,
  p_max_depth int default 8
)
returns table (impact_id uuid, depth int, parent_id uuid)
language sql
stable
security invoker
set search_path = ''
as $$
  with recursive chain as (
    select r.child_impact_id as impact_id, 1 as depth, r.parent_impact_id as parent_id
    from public.impact_relations r
    join public.impacts i on i.id = r.child_impact_id and i.deleted_at is null
    where r.parent_impact_id = p_impact_id

    union all

    select r.child_impact_id, c.depth + 1, r.parent_impact_id
    from public.impact_relations r
    join chain c on c.impact_id = r.parent_impact_id
    join public.impacts i on i.id = r.child_impact_id and i.deleted_at is null
    where c.depth < least(greatest(p_max_depth, 1), 32)
  )
  -- `distinct` matters: a story reachable by two routes is one story, and the
  -- roadmap is explicit that nothing may be counted twice for appearing more
  -- than once.
  select distinct on (impact_id) impact_id, depth, parent_id
  from chain
  order by impact_id, depth;
$$;

create or replace function public.impact_ancestors(
  p_impact_id uuid,
  p_max_depth int default 8
)
returns table (impact_id uuid, depth int)
language sql
stable
security invoker
set search_path = ''
as $$
  with recursive chain as (
    select r.parent_impact_id as impact_id, 1 as depth
    from public.impact_relations r
    join public.impacts i on i.id = r.parent_impact_id and i.deleted_at is null
    where r.child_impact_id = p_impact_id

    union all

    select r.parent_impact_id, c.depth + 1
    from public.impact_relations r
    join chain c on c.impact_id = r.child_impact_id
    join public.impacts i on i.id = r.parent_impact_id and i.deleted_at is null
    where c.depth < least(greatest(p_max_depth, 1), 32)
  )
  select distinct on (impact_id) impact_id, depth
  from chain
  order by impact_id, depth;
$$;

grant execute on function public.impact_descendants(uuid, int) to anon, authenticated;
grant execute on function public.impact_ancestors(uuid, int) to anon, authenticated;

-- ===========================================================================
-- The Ripple
--
--     1 original action
--       ↓ 7 people reached
--       ↓ 3 people inspired
--       ↓ 4 replicated initiatives
--       ↓ 31 additional people reached
--
-- Four figures that mean four different things, kept apart because collapsing
-- them into one "reach" number is how an honest count becomes a vanity metric.
--
-- Nothing is counted twice. People are counted as distinct profile ids, so
-- somebody who reacted *and* declared a replication is one person. Stories are
-- counted as distinct ids, so a story reachable by two routes through the
-- chain is one story.
-- ===========================================================================
create or replace function public.impact_ripple(p_impact_id uuid)
returns table (
  direct_people integer,
  inspired_people integer,
  replicated_initiatives integer,
  indirect_people integer,
  chain_depth integer
)
language sql
stable
security invoker
set search_path = ''
as $$
  with descendants as (
    select d.impact_id, d.depth from public.impact_descendants(p_impact_id, 8) d
  ),
  direct as (
    select coalesce(sum(b.people_count), 0)::integer as n
    from public.impact_beneficiaries b
    where b.impact_id = p_impact_id
  ),
  inspired as (
    -- One row per person, however many ways they said it. Somebody who
    -- reacted "this inspired me" and then declared a replication is one
    -- inspired person, not two.
    select count(*)::integer as n from (
      select r.profile_id from public.impact_reactions r
      where r.impact_id = p_impact_id
        and r.reaction_type in ('inspired_me', 'replicated', 'want_to_help')
      union
      select rep.declared_by from public.impact_replications rep
      where rep.source_impact_id = p_impact_id
    ) people
  ),
  indirect as (
    select coalesce(sum(b.people_count), 0)::integer as n
    from public.impact_beneficiaries b
    join descendants d on d.impact_id = b.impact_id
  )
  select
    (select n from direct),
    (select n from inspired),
    (select count(*)::integer from descendants),
    (select n from indirect),
    (select coalesce(max(depth), 0)::integer from descendants);
$$;

grant execute on function public.impact_ripple(uuid) to anon, authenticated;

comment on function public.impact_ripple(uuid) is
  'The four Ripple figures, kept distinct: people helped directly, people this '
  'inspired, initiatives it produced, and people those reached. Computed under '
  'the caller''s own RLS, so a reader never learns of a private story through '
  'a total.';
