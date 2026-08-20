-- ===========================================================================
-- PHASE 11 — Need ↔ person matching.
--
-- The roadmap calls this "AI matching". Almost none of it is, and the reason
-- is worth stating rather than quietly deciding.
--
-- The safeguards it lists are: use only data legally available, let people
-- control the signals, avoid inferring sensitive traits, never contact anyone
-- automatically, and measure accepted help rather than clicks. Every one of
-- those pushes in the same direction — match on what somebody *declared*, not
-- on what a model *inferred about them*. A neighbour matcher that infers
-- religion from a name or immigration status from a language would satisfy
-- "AI matching" and violate the product.
--
-- So the ranking is deterministic, over signals people chose and can change:
-- the languages they said they speak, the kinds of help they said they want to
-- give, where they said they are, and what they have actually finished doing.
-- No embeddings of people. Nothing about a person is sent anywhere.
--
-- The AI contribution to matching lives one layer up and only touches text a
-- person is writing: `src/lib/ai/assistant.ts` maps a free-text Need onto the
-- category taxonomy, so a request written in prose can meet a helper who
-- ticked that box. That is a model reading one sentence its author typed, not
-- a model reading a population.
--
-- Two structural decisions carry most of the privacy weight:
--
--   1. **Needs are surfaced to helpers, never people to requesters.** There is
--      no `people_who_could_help(need)`. Such a function is a ranked list of
--      human beings by usefulness — the leaderboard this project has refused
--      six times in six phases, arriving through the side door.
--
--   2. **The explanation only ever contains the viewer's own facts.** "You
--      speak Turkish" is theirs to be told. Nothing about the requester enters
--      the reason a match was shown.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- 1. Control over being matched
-- ---------------------------------------------------------------------------

alter table public.profiles
  add column if not exists matching_enabled boolean not null default true;

comment on column public.profiles.matching_enabled is
  'Whether this person is shown Needs they might be able to help with. '
  'Opt-out, not opt-in, because matching only ever surfaces requests they '
  'could already find by browsing — it changes the order, not the access.';

create table public.need_match_dismissals (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  need_id uuid not null references public.needs (id) on delete cascade,
  dismissed_at timestamptz not null default now(),
  primary key (profile_id, need_id)
);

comment on table public.need_match_dismissals is
  '"Not this one." Private to the person who dismissed it: the requester is '
  'never told that somebody was offered their request and declined to look. '
  'Being passed over silently is bad enough without being notified of it.';

alter table public.need_match_dismissals enable row level security;

create policy "need_match_dismissals: own rows only"
  on public.need_match_dismissals for all
  to authenticated
  using (profile_id = (select auth.uid()))
  with check (profile_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- 2. Measuring matches by what they produce
--
-- The roadmap is explicit: measure whether matches lead to accepted, completed
-- help rather than clicks. That requires knowing which offers began as a
-- recommendation, which is one boolean and no tracking of anything else.
-- ---------------------------------------------------------------------------

alter table public.help_offers
  add column if not exists from_match boolean not null default false;

comment on column public.help_offers.from_match is
  'Whether this offer began from a recommendation. The only thing recorded '
  'about matching: not what was shown, not what was scrolled past, not how '
  'long anybody looked. Enough to answer "do matches turn into help", and '
  'nothing more.';

-- ---------------------------------------------------------------------------
-- 3. The matcher
--
-- `security invoker`, so the reader's own RLS decides which Needs exist at
-- all. A matcher that ran as definer would be one join away from recommending
-- a community-only request to somebody outside the community.
-- ---------------------------------------------------------------------------

create or replace function public.needs_for_me(p_limit int default 20)
returns table (
  need_id uuid,
  title text,
  description text,
  category_id uuid,
  urgency public.need_urgency,
  city text,
  region text,
  is_remote boolean,
  created_at timestamptz,
  /**
   * Why this was shown, as facts about the viewer only:
   * 'language' | 'help_interest' | 'same_city' | 'same_region' | 'remote'
   *   | 'experience'
   */
  reasons text[],
  strength int
)
language sql
stable
security invoker
set search_path = ''
as $$
  with me as (
    select p.id, p.city, p.region, p.matching_enabled
    from public.profiles p
    where p.id = (select auth.uid())
  ),
  my_languages as (
    -- Cast: `profile_languages.language_code` is char(2) and
    -- `needs.language_codes` is text[], so the overlap operator has no match
    -- without it.
    select array_agg(l.language_code::text) as codes
    from public.profile_languages l, me
    where l.profile_id = me.id
  ),
  my_help_interests as (
    select array_agg(h.category_id) as ids
    from public.profile_help_interests h, me
    where h.profile_id = me.id
  ),
  -- What they have actually finished, by category. Derived from their own
  -- completed help, never from anything anybody said about them.
  my_experience as (
    select array_agg(distinct n.category_id) as ids
    from public.help_offers o
    join public.needs n on n.id = o.need_id
    cross join me
    where o.helper_id = me.id
      and o.status = 'completed'
      and n.category_id is not null
  ),
  candidates as (
    select
      n.id,
      n.title,
      n.description,
      n.category_id,
      n.urgency,
      n.city,
      n.region,
      n.is_remote,
      n.created_at,
      array_remove(array[
        case when n.language_codes && coalesce((select codes from my_languages), '{}')
             then 'language' end,
        case when n.category_id = any(coalesce((select ids from my_help_interests), '{}'))
             then 'help_interest' end,
        case when n.city is not null and me.city is not null
              and lower(n.city) = lower(me.city) then 'same_city' end,
        case when n.region is not null and me.region is not null
              and lower(n.region) = lower(me.region) then 'same_region' end,
        case when n.is_remote then 'remote' end,
        case when n.category_id = any(coalesce((select ids from my_experience), '{}'))
             then 'experience' end
      ], null) as reasons
    from public.needs_public n
    cross join me
    where me.matching_enabled
      and n.status = 'open'
      -- Not your own request. `needs_public` masks the author of an anonymous
      -- Need, so this reads the base table, which RLS still scopes to rows the
      -- caller may see.
      and not exists (
        select 1 from public.needs own
        where own.id = n.id and own.author_id = me.id
      )
      -- Not one you have already answered.
      and not exists (
        select 1 from public.help_offers o
        where o.need_id = n.id and o.helper_id = me.id
      )
      -- Not one you said no to.
      and not exists (
        select 1 from public.need_match_dismissals d
        where d.need_id = n.id and d.profile_id = me.id
      )
  )
  select
    c.id,
    c.title,
    c.description,
    c.category_id,
    c.urgency,
    c.city,
    c.region,
    c.is_remote,
    c.created_at,
    c.reasons,
    -- Weighted by how much each signal actually predicts useful help. Being
    -- able to speak to somebody and having said you want to help with this
    -- kind of thing matter more than being in the same city; having finished
    -- something similar matters most.
    (
      (case when 'language' = any(c.reasons) then 3 else 0 end)
      + (case when 'help_interest' = any(c.reasons) then 3 else 0 end)
      + (case when 'experience' = any(c.reasons) then 4 else 0 end)
      + (case when 'same_city' = any(c.reasons) then 2 else 0 end)
      + (case when 'same_region' = any(c.reasons) then 1 else 0 end)
      + (case when c.urgency = 'urgent' then 2
              when c.urgency = 'soon' then 1 else 0 end)
    )::int as strength
  from candidates c
  -- One signal is a coincidence. Requiring two keeps "somebody in your city
  -- needs something" out of a list that claims you can help.
  where array_length(c.reasons, 1) >= 2
  order by strength desc, c.created_at desc
  limit greatest(p_limit, 0);
$$;

grant execute on function public.needs_for_me(int) to authenticated;

comment on function public.needs_for_me is
  'Open Needs this person may be able to help with, ranked over signals they '
  'declared themselves. Security invoker on purpose: the reader''s own '
  'policies decide which Needs exist before any ranking happens. Returns the '
  'reasons as facts about the viewer, never about the requester.';

create or replace function public.dismiss_need_match(p_need_id uuid)
returns void
language sql
security invoker
set search_path = ''
as $$
  insert into public.need_match_dismissals (profile_id, need_id)
  values ((select auth.uid()), p_need_id)
  on conflict do nothing;
$$;

grant execute on function public.dismiss_need_match(uuid) to authenticated;

create index need_match_dismissals_profile_idx
  on public.need_match_dismissals (profile_id);
create index help_offers_from_match_idx
  on public.help_offers (created_at)
  where from_match;

-- ---------------------------------------------------------------------------
-- 4. Did matching produce help?
--
-- Added to `loop_health` rather than a new dashboard, so the question is asked
-- next to the rest of the loop and in the same shape: a ratio with its
-- denominator, refusing to be a percentage until there is enough of it.
-- ---------------------------------------------------------------------------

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
    union all
    -- Accepted help, not clicks. A recommendation that produced an offer the
    -- requester turned down did not work, and this says so.
    select 'matched_offers_accepted',
      (select count(*) from public.help_offers
        where from_match and accepted_at is not null
          and created_at >= p_from and created_at < p_to)::bigint,
      (select count(*) from public.help_offers
        where from_match and created_at >= p_from and created_at < p_to)::bigint
  ) s
  where allowed.ok;
$$;

grant execute on function public.loop_health(timestamptz, timestamptz)
  to authenticated, service_role;
