-- ===========================================================================
-- Row Level Security.
--
-- This file is the authoritative authorization layer. `src/lib/permissions`
-- mirrors these rules so the UI can hide what a person cannot do, but the UI is
-- a convenience: every rule below must hold even if the client is hostile.
--
-- Two invariants:
--   1. Nothing is readable unless a policy says so. RLS is enabled on every
--      table, including the ones with no policies at all (audit_logs).
--   2. `visibility` is enforced here, never only in a query the application
--      happens to write correctly.
-- ===========================================================================

alter table public.profiles              enable row level security;
alter table public.impact_categories     enable row level security;
alter table public.communities           enable row level security;
alter table public.community_members     enable row level security;
alter table public.impacts               enable row level security;
alter table public.impact_beneficiaries  enable row level security;
alter table public.needs                 enable row level security;
alter table public.help_offers           enable row level security;
alter table public.recognitions          enable row level security;
alter table public.impact_reactions      enable row level security;
alter table public.impact_replications   enable row level security;
alter table public.impact_relations      enable row level security;
alter table public.notifications         enable row level security;
alter table public.reports               enable row level security;
alter table public.audit_logs            enable row level security;

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------
create policy "profiles: read public, shared-community or own"
  on public.profiles for select
  to anon, authenticated
  using (
    deleted_at is null
    and (
      id = (select auth.uid())
      or (
        status = 'active'
        and (
          visibility = 'public'
          -- 'connections' stays owner-only until the connection graph exists.
          or (visibility = 'community' and public.shares_community_with(id))
        )
      )
    )
  );

create policy "profiles: insert own"
  on public.profiles for insert
  to authenticated
  with check (id = (select auth.uid()));

create policy "profiles: update own"
  on public.profiles for update
  to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- No delete policy. Account deletion is a GDPR workflow that cascades from
-- auth.users under a service-role context (Phase 9), not a client DELETE.

-- ---------------------------------------------------------------------------
-- impact_categories — read-only reference data
-- ---------------------------------------------------------------------------
create policy "impact_categories: read active"
  on public.impact_categories for select
  to anon, authenticated
  using (is_active);

-- ---------------------------------------------------------------------------
-- communities
-- ---------------------------------------------------------------------------
create policy "communities: read public or member"
  on public.communities for select
  to anon, authenticated
  using (
    deleted_at is null
    and (visibility = 'public' or public.is_community_member(id))
  );

create policy "communities: create as self"
  on public.communities for insert
  to authenticated
  with check (created_by = (select auth.uid()));

create policy "communities: update by moderator"
  on public.communities for update
  to authenticated
  using (public.is_community_moderator(id) or created_by = (select auth.uid()))
  with check (public.is_community_moderator(id) or created_by = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- community_members
-- ---------------------------------------------------------------------------
create policy "community_members: read own or fellow members"
  on public.community_members for select
  to authenticated
  using (
    profile_id = (select auth.uid())
    or public.is_community_member(community_id)
  );

-- Self-join respects the community's join policy: open communities admit
-- directly, request-based communities only create a pending row, invite-only
-- communities cannot be self-joined at all.
create policy "community_members: self-join per join policy"
  on public.community_members for insert
  to authenticated
  with check (
    profile_id = (select auth.uid())
    and role = 'member'
    and exists (
      select 1
      from public.communities c
      where c.id = community_members.community_id
        and c.deleted_at is null
        and (
          (c.join_policy = 'open' and community_members.state = 'active')
          or (c.join_policy = 'request' and community_members.state = 'pending')
        )
    )
  );

create policy "community_members: update own membership or moderate"
  on public.community_members for update
  to authenticated
  using (
    profile_id = (select auth.uid())
    or public.is_community_moderator(community_id)
  )
  with check (
    profile_id = (select auth.uid())
    or public.is_community_moderator(community_id)
  );

create policy "community_members: leave or be removed by moderator"
  on public.community_members for delete
  to authenticated
  using (
    profile_id = (select auth.uid())
    or public.is_community_moderator(community_id)
  );

-- ---------------------------------------------------------------------------
-- impacts
-- ---------------------------------------------------------------------------
create policy "impacts: read published-public, community or own"
  on public.impacts for select
  to anon, authenticated
  using (
    deleted_at is null
    and (
      author_id = (select auth.uid())
      or (
        status = 'published'
        and (
          visibility = 'public'
          or (
            visibility = 'community'
            and community_id is not null
            and public.is_community_member(community_id)
          )
        )
      )
    )
  );

create policy "impacts: create own"
  on public.impacts for insert
  to authenticated
  with check (author_id = (select auth.uid()));

create policy "impacts: update own"
  on public.impacts for update
  to authenticated
  using (author_id = (select auth.uid()))
  with check (author_id = (select auth.uid()));

create policy "impacts: delete own"
  on public.impacts for delete
  to authenticated
  using (author_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- impact_beneficiaries
--
-- Anonymity is structural (see the check constraint): an anonymous row cannot
-- physically hold a person id or a label. Readers therefore learn "a family
-- benefited" without ever learning who, and the row stays visible so the story
-- keeps its meaning.
-- ---------------------------------------------------------------------------
create policy "impact_beneficiaries: read with the parent story"
  on public.impact_beneficiaries for select
  to anon, authenticated
  using (public.can_read_impact(impact_id));

create policy "impact_beneficiaries: managed by the story author"
  on public.impact_beneficiaries for insert
  to authenticated
  with check (
    exists (
      select 1 from public.impacts i
      where i.id = impact_beneficiaries.impact_id
        and i.author_id = (select auth.uid())
    )
  );

create policy "impact_beneficiaries: updated by the story author"
  on public.impact_beneficiaries for update
  to authenticated
  using (
    exists (
      select 1 from public.impacts i
      where i.id = impact_beneficiaries.impact_id
        and i.author_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.impacts i
      where i.id = impact_beneficiaries.impact_id
        and i.author_id = (select auth.uid())
    )
  );

create policy "impact_beneficiaries: deleted by the story author"
  on public.impact_beneficiaries for delete
  to authenticated
  using (
    exists (
      select 1 from public.impacts i
      where i.id = impact_beneficiaries.impact_id
        and i.author_id = (select auth.uid())
    )
  );

-- ---------------------------------------------------------------------------
-- needs
--
-- The author_id column stays on the base table because the owner and the
-- helpers need it. Everyone else reads through public.needs_public, which
-- masks the author of an anonymous Need. See the view definition below.
-- ---------------------------------------------------------------------------
create policy "needs: read public, community or own"
  on public.needs for select
  to anon, authenticated
  using (
    deleted_at is null
    and (
      author_id = (select auth.uid())
      or (
        status <> 'withdrawn'
        and (
          visibility = 'public'
          or (
            visibility = 'community'
            and community_id is not null
            and public.is_community_member(community_id)
          )
        )
      )
    )
  );

create policy "needs: create own"
  on public.needs for insert
  to authenticated
  with check (author_id = (select auth.uid()));

create policy "needs: update own"
  on public.needs for update
  to authenticated
  using (author_id = (select auth.uid()))
  with check (author_id = (select auth.uid()));

create policy "needs: delete own"
  on public.needs for delete
  to authenticated
  using (author_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- help_offers — visible to the two people involved, nobody else
-- ---------------------------------------------------------------------------
create policy "help_offers: read as helper or need author"
  on public.help_offers for select
  to authenticated
  using (
    helper_id = (select auth.uid())
    or exists (
      select 1 from public.needs n
      where n.id = help_offers.need_id
        and n.author_id = (select auth.uid())
    )
  );

create policy "help_offers: offer as self"
  on public.help_offers for insert
  to authenticated
  with check (helper_id = (select auth.uid()));

create policy "help_offers: update as helper or need author"
  on public.help_offers for update
  to authenticated
  using (
    helper_id = (select auth.uid())
    or exists (
      select 1 from public.needs n
      where n.id = help_offers.need_id
        and n.author_id = (select auth.uid())
    )
  )
  with check (
    helper_id = (select auth.uid())
    or exists (
      select 1 from public.needs n
      where n.id = help_offers.need_id
        and n.author_id = (select auth.uid())
    )
  );

-- ---------------------------------------------------------------------------
-- recognitions — nothing about a named person is public before consent
-- ---------------------------------------------------------------------------
create policy "recognitions: read consented-public, own or addressed to me"
  on public.recognitions for select
  to anon, authenticated
  using (
    deleted_at is null
    and (
      author_id = (select auth.uid())
      or recipient_profile_id = (select auth.uid())
      or (
        status = 'published'
        and consent_state = 'granted'
        and visibility = 'public'
      )
    )
  );

create policy "recognitions: write as author"
  on public.recognitions for insert
  to authenticated
  with check (author_id = (select auth.uid()));

-- The recipient can update the row in order to grant or withdraw consent; the
-- author can edit their own words. Column-level restriction of that split
-- arrives with the Recognition UI in Phase 3.
create policy "recognitions: update as author or recipient"
  on public.recognitions for update
  to authenticated
  using (
    author_id = (select auth.uid())
    or recipient_profile_id = (select auth.uid())
  )
  with check (
    author_id = (select auth.uid())
    or recipient_profile_id = (select auth.uid())
  );

create policy "recognitions: delete as author"
  on public.recognitions for delete
  to authenticated
  using (author_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- impact_reactions
-- ---------------------------------------------------------------------------
create policy "impact_reactions: read with the story"
  on public.impact_reactions for select
  to anon, authenticated
  using (public.can_read_impact(impact_id));

create policy "impact_reactions: react as self on readable stories"
  on public.impact_reactions for insert
  to authenticated
  with check (
    profile_id = (select auth.uid())
    and public.can_read_impact(impact_id)
  );

create policy "impact_reactions: withdraw own reaction"
  on public.impact_reactions for delete
  to authenticated
  using (profile_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- impact_replications / impact_relations
-- ---------------------------------------------------------------------------
create policy "impact_replications: read with the source story"
  on public.impact_replications for select
  to anon, authenticated
  using (public.can_read_impact(source_impact_id));

create policy "impact_replications: declare as self"
  on public.impact_replications for insert
  to authenticated
  with check (
    declared_by = (select auth.uid())
    and public.can_read_impact(source_impact_id)
  );

create policy "impact_replications: update own declaration"
  on public.impact_replications for update
  to authenticated
  using (declared_by = (select auth.uid()))
  with check (declared_by = (select auth.uid()));

create policy "impact_replications: delete own declaration"
  on public.impact_replications for delete
  to authenticated
  using (declared_by = (select auth.uid()));

create policy "impact_relations: read when both ends are readable"
  on public.impact_relations for select
  to anon, authenticated
  using (
    public.can_read_impact(parent_impact_id)
    and public.can_read_impact(child_impact_id)
  );

-- A lineage link may only be created by the author of the *child* action: you
-- can say "my action was inspired by yours", you cannot attach your action to
-- someone else's story on their behalf.
create policy "impact_relations: link own action to its source"
  on public.impact_relations for insert
  to authenticated
  with check (
    created_by = (select auth.uid())
    and exists (
      select 1 from public.impacts child
      where child.id = impact_relations.child_impact_id
        and child.author_id = (select auth.uid())
    )
    and public.can_read_impact(parent_impact_id)
  );

create policy "impact_relations: remove own link"
  on public.impact_relations for delete
  to authenticated
  using (created_by = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- notifications — strictly the recipient's own. Rows are written server-side.
-- ---------------------------------------------------------------------------
create policy "notifications: read own"
  on public.notifications for select
  to authenticated
  using (recipient_id = (select auth.uid()));

create policy "notifications: mark own as read"
  on public.notifications for update
  to authenticated
  using (recipient_id = (select auth.uid()))
  with check (recipient_id = (select auth.uid()));

create policy "notifications: delete own"
  on public.notifications for delete
  to authenticated
  using (recipient_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- reports — a reporter sees their own report and nothing else
-- ---------------------------------------------------------------------------
create policy "reports: read own"
  on public.reports for select
  to authenticated
  using (reporter_id = (select auth.uid()));

create policy "reports: file as self"
  on public.reports for insert
  to authenticated
  with check (reporter_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- audit_logs — RLS enabled, deliberately no policy for any client role.
-- Reachable only through the service role and SECURITY DEFINER triggers.
-- ---------------------------------------------------------------------------
revoke all on public.audit_logs from anon, authenticated;

-- ---------------------------------------------------------------------------
-- needs_public — author masking for anonymous Needs.
--
-- `security_invoker` keeps the caller's RLS in force, so this view widens
-- nothing: it only removes a column value. Every read of a Need that is not
-- the reader's own must go through this view.
-- ---------------------------------------------------------------------------
create view public.needs_public
with (security_invoker = true) as
select
  n.id,
  case when n.is_anonymous then null else n.author_id end as author_id,
  n.title,
  n.description,
  n.category_id,
  n.community_id,
  n.audience,
  n.urgency,
  n.is_remote,
  n.city,
  n.region,
  n.country_code,
  n.language_codes,
  n.visibility,
  n.is_anonymous,
  n.status,
  n.resolved_at,
  n.resolved_impact_id,
  n.created_at,
  n.updated_at
from public.needs n
where n.deleted_at is null;

comment on view public.needs_public is
  'Read path for Needs that are not your own. Masks author_id when the Need is '
  'anonymous so the requester cannot be identified from the API response.';

grant select on public.needs_public to anon, authenticated;
