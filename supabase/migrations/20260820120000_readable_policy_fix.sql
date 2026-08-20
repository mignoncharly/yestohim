-- ===========================================================================
-- Fix: a read policy must not re-query the table it protects.
--
-- The previous migration pointed the `impacts` SELECT policy at
-- `can_read_impact(id)`, to stop the block rule and the policy drifting apart.
-- The intent was right and the implementation was not: that function does its
-- own `select … from public.impacts where id = …`.
--
-- Inside `INSERT … RETURNING`, the row being returned is not visible to a
-- subquery running under the statement's snapshot. So the function answered
-- "no such story", the RETURNING clause was filtered out, and PostgREST
-- reported it as "new row violates row-level security policy" — on an insert
-- the policy had in fact allowed. The app creates every Impact Story with
-- `.insert().select('id').single()`, so this broke writing a story outright.
--
-- The fix keeps the single definition and removes the self-reference: the rule
-- becomes a function of the row's own columns, which a policy can evaluate
-- without looking anything up. `can_read_impact(id)` — which other tables
-- legitimately need, because they only hold an id — now fetches the row and
-- asks the same function.
--
-- The block check stays a lookup, and that is fine: it queries
-- `profile_blocks`, a different table, whose rows already exist.
-- ===========================================================================

create or replace function public.impact_is_readable(
  p_author_id uuid,
  p_status public.content_status,
  p_visibility public.visibility_level,
  p_community_id uuid,
  p_deleted_at timestamptz
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_deleted_at is null
    and not public.is_blocked_with(p_author_id)
    and (
      p_author_id = (select auth.uid())
      or (
        p_status = 'published'
        and (
          p_visibility = 'public'
          or (
            p_visibility = 'community'
            and p_community_id is not null
            and public.is_community_member(p_community_id)
          )
        )
      )
    );
$$;

revoke execute on function public.impact_is_readable(
  uuid, public.content_status, public.visibility_level, uuid, timestamptz
) from public;
grant execute on function public.impact_is_readable(
  uuid, public.content_status, public.visibility_level, uuid, timestamptz
) to anon, authenticated;

comment on function public.impact_is_readable is
  'The read rule for an Impact Story, expressed over the row''s own columns so '
  'a policy can evaluate it without a lookup. Never re-query the protected '
  'table from its own policy: the row is invisible to that query during '
  'INSERT … RETURNING.';

drop policy if exists "impacts: read published-public, community or own" on public.impacts;

create policy "impacts: read published-public, community or own"
  on public.impacts for select
  to anon, authenticated
  using (
    public.impact_is_readable(author_id, status, visibility, community_id, deleted_at)
  );

-- The id-taking form, for the tables that hang off a story and only hold an
-- id. Same rule, one definition.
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
      and public.impact_is_readable(i.author_id, i.status, i.visibility,
                                    i.community_id, i.deleted_at)
  );
$$;
