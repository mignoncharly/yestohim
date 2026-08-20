-- ===========================================================================
-- The moderation queue reaches the surfaces that can now be reported
--
-- `file_report` has accepted eight entity types since Phase 9, and exactly one
-- had a report control near it. Phase 16 puts controls on Impact Stories,
-- Needs, communities and the offer that scopes a conversation — which is only
-- half the job, because `moderation_case_subject` knew four types and would
-- have rendered the other two as "this content no longer exists".
--
-- A report button that produces an unreadable case is worse than no button:
-- the person who filed it was told a human would look.
-- ===========================================================================
create or replace function public.moderation_case_subject(p_case_id uuid)
returns table (
  entity_type public.entity_type,
  entity_id uuid,
  author_id uuid,
  title text,
  body text,
  visibility public.visibility_level,
  status text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_case public.moderation_cases;
begin
  if not public.is_platform_staff('moderator') then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  select * into v_case from public.moderation_cases c where c.id = p_case_id;
  if not found then
    raise exception 'no such case' using errcode = 'P0002';
  end if;

  if v_case.status in ('resolved', 'dismissed') then
    raise exception 'case is closed' using errcode = '42501';
  end if;

  insert into public.audit_logs (event_type, actor_id, entity_type, entity_id, context)
  values (
    'moderation.subject_viewed',
    (select auth.uid()),
    v_case.entity_type::text,
    v_case.entity_id,
    jsonb_build_object('case_id', p_case_id)
  );

  if v_case.entity_type = 'impact' then
    return query
      select 'impact'::public.entity_type, i.id, i.author_id, i.title, i.story,
             i.visibility, i.status::text, i.created_at
      from public.impacts i where i.id = v_case.entity_id;
  elsif v_case.entity_type = 'need' then
    return query
      select 'need'::public.entity_type, n.id,
             case when n.is_anonymous then null else n.author_id end,
             n.title, n.description, n.visibility, n.status::text, n.created_at
      from public.needs n where n.id = v_case.entity_id;
  elsif v_case.entity_type = 'recognition' then
    return query
      select 'recognition'::public.entity_type, r.id, r.author_id,
             null::text, r.message, r.visibility, r.status::text, r.created_at
      from public.recognitions r where r.id = v_case.entity_id;
  elsif v_case.entity_type = 'profile' then
    return query
      select 'profile'::public.entity_type, p.id, p.id, p.display_name,
             p.mission, p.visibility, p.status::text, p.created_at
      from public.profiles p where p.id = v_case.entity_id;
  elsif v_case.entity_type = 'community' then
    -- A community name and description are public free text written by one
    -- person about a group of people, which is exactly why they are reportable.
    return query
      select 'community'::public.entity_type, c.id, c.created_by, c.name,
             c.description, c.visibility, c.status::text, c.created_at
      from public.communities c where c.id = v_case.entity_id;
  elsif v_case.entity_type = 'help_offer' then
    /*
     * The offer, and deliberately not the conversation it opened.
     *
     * Reporting an offer is how somebody says "this person is a problem" from
     * inside a Need — there is nowhere else in that flow to say it. What a
     * moderator gets is the offer message, which is the one thing the helper
     * wrote before either party agreed to talk, plus whatever the reporter
     * chose to put in `details`.
     *
     * The messages that followed stay closed. A two-person conversation is the
     * most private surface in this product; the roadmap excluded it from
     * automated screening for that reason, and a report must not become the
     * side door that opens it. If the queue ever needs the thread, that is a
     * decision made in the open with its own consent story — not a join added
     * here for convenience.
     */
    return query
      select 'help_offer'::public.entity_type, o.id, o.helper_id,
             null::text, o.message, 'private'::public.visibility_level,
             o.status::text, o.created_at
      from public.help_offers o where o.id = v_case.entity_id;
  end if;
end;
$$;

revoke execute on function public.moderation_case_subject(uuid) from public;
grant execute on function public.moderation_case_subject(uuid) to authenticated;

comment on function public.moderation_case_subject is
  'The content a moderation case is about, readable only while the case is '
  'open and only by staff. Anonymity in the underlying entity is preserved: a '
  'moderator reviewing an anonymous Need reviews the text, not the person. A '
  'reported help offer shows the offer message and never the conversation.';

/**
 * Disposing of a case, for the two types that can now produce one.
 *
 * A community is deactivated rather than removed — `entity_status` has no
 * `removed`, and deactivating is what the rest of the product already means by
 * "this is no longer live". An offer is withdrawn, which is the state it would
 * have reached had the helper thought better of it, and which the workflow
 * triggers already understand.
 */
create or replace function public.resolve_moderation_case(
  p_case_id uuid,
  p_status public.report_status,
  p_action text default 'none',
  p_resolution text default null
)
returns public.moderation_cases
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_case public.moderation_cases;
  v_me uuid := (select auth.uid());
begin
  if not public.is_platform_staff('moderator') then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  if p_status not in ('reviewing', 'resolved', 'dismissed') then
    raise exception 'invalid disposition' using errcode = '22023';
  end if;
  if p_action not in ('none', 'remove_content') then
    raise exception 'invalid action' using errcode = '22023';
  end if;

  select * into v_case from public.moderation_cases c where c.id = p_case_id for update;
  if not found then
    raise exception 'no such case' using errcode = 'P0002';
  end if;

  if p_action = 'remove_content' then
    if v_case.entity_type = 'impact' then
      update public.impacts set status = 'removed' where id = v_case.entity_id;
    elsif v_case.entity_type = 'need' then
      update public.needs set status = 'withdrawn' where id = v_case.entity_id;
    elsif v_case.entity_type = 'recognition' then
      update public.recognitions set status = 'removed' where id = v_case.entity_id;
    elsif v_case.entity_type = 'community' then
      update public.communities set status = 'deactivated' where id = v_case.entity_id;
    elsif v_case.entity_type = 'help_offer' then
      update public.help_offers set status = 'withdrawn' where id = v_case.entity_id;
    else
      raise exception 'content of this type cannot be removed here'
        using errcode = '22023';
    end if;
  end if;

  update public.moderation_cases c
  set status = p_status,
      reviewed_by = v_me,
      resolution = coalesce(p_resolution, c.resolution),
      resolved_at = case when p_status in ('resolved', 'dismissed') then now() end,
      updated_at = now()
  where c.id = p_case_id
  returning * into v_case;

  -- The reports that produced the case are answered with it, so a reporter is
  -- never left looking at an open report against decided content.
  update public.reports r
  set status = p_status,
      updated_at = now()
  where r.entity_type = v_case.entity_type
    and r.entity_id = v_case.entity_id
    and r.status in ('open', 'reviewing');

  insert into public.audit_logs (event_type, actor_id, entity_type, entity_id,
                                 from_state, to_state, context)
  values (
    'moderation.case_resolved', v_me, v_case.entity_type::text, v_case.entity_id,
    null, p_status::text, jsonb_build_object('case_id', p_case_id, 'action', p_action)
  );

  return v_case;
end;
$$;

revoke execute on function public.resolve_moderation_case(
  uuid, public.report_status, text, text
) from public;
grant execute on function public.resolve_moderation_case(
  uuid, public.report_status, text, text
) to authenticated;
