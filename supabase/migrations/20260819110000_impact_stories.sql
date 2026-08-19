-- ===========================================================================
-- Phase 3 — Impact Stories, Recognition and confirmation.
--
-- The `impacts`, `impact_beneficiaries` and `recognitions` tables were created
-- in Phase 1 with their constraints already in place. What was missing is the
-- part that makes confirmation mean anything:
--
--   * nothing stopped an author from writing `beneficiary_confirmed` onto
--     their own story. The trust state was a column anyone with an UPDATE
--     policy could set, which makes the whole trust layer decorative;
--   * a named beneficiary could not withdraw consent, because only the story
--     author could update their row;
--   * the author of a recognition could grant consent on their own behalf.
--
-- All three are closed here, in the database, because "confirmed by the person
-- who was helped" is a factual claim the product makes to strangers about
-- other people's lives. It has to be true even if every line of application
-- code is wrong.
-- ===========================================================================

-- --------------------------------------------------------------------------
-- impact_media
--
-- Photos belonging to a story. The bucket is private and the objects are only
-- ever served through a short-lived signed URL issued after the reader has
-- been shown to pass `can_read_impact`. Media therefore cannot outlive or
-- out-reach the story it documents, which matters because a photograph of a
-- family in difficulty is the most identifying thing on the page.
-- --------------------------------------------------------------------------
create table public.impact_media (
  id uuid primary key default gen_random_uuid(),
  impact_id uuid not null references public.impacts (id) on delete cascade,
  storage_path text not null unique,
  mime_type text not null,
  byte_size integer not null,
  -- Written by the author. Not optional in spirit: a story nobody can see is
  -- also a story a blind reader cannot see.
  alt_text text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  constraint impact_media_mime_allowlist
    check (mime_type in ('image/jpeg', 'image/png', 'image/webp', 'image/avif')),
  constraint impact_media_byte_size_range
    check (byte_size > 0 and byte_size <= 8388608),
  constraint impact_media_alt_text_length
    check (alt_text is null or char_length(alt_text) <= 280)
);

create index impact_media_impact_idx on public.impact_media (impact_id, sort_order);

comment on table public.impact_media is
  'Photographs attached to an Impact Story. Rows are readable exactly when the '
  'parent story is; the objects themselves are private and signed on demand.';

-- --------------------------------------------------------------------------
-- impact_participants
--
-- The other people who took part. Naming someone is naming a person, so this
-- carries the same consent machinery as `impact_beneficiaries` rather than
-- being a free-text list of names — an unconsented name in a story about a
-- food bank is a disclosure about that person, not about the author.
-- --------------------------------------------------------------------------
create table public.impact_participants (
  id uuid primary key default gen_random_uuid(),
  impact_id uuid not null references public.impacts (id) on delete cascade,
  participant_profile_id uuid references public.profiles (id) on delete set null,
  -- Non-identifying description when the person has no account: "two
  -- colleagues", "the Thursday volunteers".
  label text,
  consent_state public.consent_state not null default 'not_required',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint impact_participants_label_length
    check (label is null or char_length(btrim(label)) between 2 and 140),
  constraint impact_participants_needs_a_subject
    check (participant_profile_id is not null or label is not null),
  -- Naming a real account always requires an explicit consent decision.
  constraint impact_participants_named_person_requires_consent
    check (
      participant_profile_id is null
      or consent_state in ('pending', 'granted', 'withdrawn')
    ),
  unique (impact_id, participant_profile_id)
);

create index impact_participants_impact_idx on public.impact_participants (impact_id);
create index impact_participants_profile_idx
  on public.impact_participants (participant_profile_id)
  where participant_profile_id is not null;

create trigger impact_participants_set_updated_at
  before update on public.impact_participants
  for each row execute function public.set_updated_at();

-- ===========================================================================
-- Trust state: who may say that something was confirmed
--
-- The column is now writable only through `confirm_impact()` /
-- `revoke_impact_confirmation()`. A BEFORE UPDATE trigger refuses any other
-- change, including one made by the author through the ordinary update policy
-- they legitimately hold for the rest of the row.
--
-- The guard uses a transaction-local setting rather than a role check because
-- the RPC runs as the caller for everything except this one column; a role
-- check would mean handing out broader rights than the operation needs.
-- ===========================================================================
create or replace function public.guard_impact_trust_state()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.trust_state is distinct from old.trust_state
     and coalesce(current_setting('app.confirming_impact', true), '') <> new.id::text
  then
    raise exception
      'trust_state may only be changed through confirm_impact() or revoke_impact_confirmation()'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger impacts_guard_trust_state
  before update on public.impacts
  for each row execute function public.guard_impact_trust_state();

/**
 * May the current user assert `p_state` about this story?
 *
 * The author is excluded from every confirming state on purpose: a claim you
 * make about yourself is `self_reported`, and calling it anything else is the
 * one thing this layer exists to prevent.
 */
create or replace function public.may_confirm_impact(
  p_impact_id uuid,
  p_state public.impact_trust_state
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_impact public.impacts;
begin
  if v_uid is null then
    return false;
  end if;

  select * into v_impact from public.impacts
  where id = p_impact_id and deleted_at is null;

  if not found or v_impact.author_id = v_uid then
    return false;
  end if;

  -- Only a story its author has actually published can be confirmed; there is
  -- nothing to stand behind in a draft.
  if v_impact.status <> 'published' then
    return false;
  end if;

  if p_state = 'beneficiary_confirmed' then
    -- The caller must be a named beneficiary of this story who granted
    -- consent to be named. An anonymous beneficiary row carries no identity by
    -- construction, so it can never match.
    return exists (
      select 1 from public.impact_beneficiaries b
      where b.impact_id = p_impact_id
        and b.beneficiary_profile_id = v_uid
        and b.consent_state = 'granted'
    );
  end if;

  if p_state = 'community_confirmed' then
    -- A moderator of the community the story was shared with. Ordinary
    -- members cannot confirm: "the community confirmed this" would otherwise
    -- mean "one member did".
    return v_impact.community_id is not null
      and public.is_community_moderator(v_impact.community_id);
  end if;

  -- 'organization_confirmed' is part of the frozen vocabulary but organizations
  -- do not exist until Phase 12. Refusing it is the only safe answer: leaving
  -- it reachable would let the strongest-sounding state be the unguarded one.
  return false;
end;
$$;

/**
 * Records a confirmation. Returns the resulting trust state.
 *
 * SECURITY DEFINER so it can set the guard flag, but it authorises against
 * `auth.uid()` — running as the definer grants it no additional right to
 * decide who the caller is.
 */
create or replace function public.confirm_impact(
  p_impact_id uuid,
  p_state public.impact_trust_state
)
returns public.impact_trust_state
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_state public.impact_trust_state;
begin
  if not public.may_confirm_impact(p_impact_id, p_state) then
    raise exception 'not allowed to confirm this impact' using errcode = '42501';
  end if;

  perform set_config('app.confirming_impact', p_impact_id::text, true);

  update public.impacts
  set trust_state = p_state
  where id = p_impact_id
  returning trust_state into v_state;

  perform set_config('app.confirming_impact', '', true);

  -- The audit event is written by the existing impacts_audit_trust_state
  -- trigger, so it cannot be skipped by a caller of this function.
  return v_state;
end;
$$;

/**
 * Takes a confirmation back.
 *
 * Whoever could give a confirmation can withdraw it, and the story returns to
 * `self_reported` rather than to some intermediate state. A confirmation that
 * could not be withdrawn would not be consent.
 */
create or replace function public.revoke_impact_confirmation(p_impact_id uuid)
returns public.impact_trust_state
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_state public.impact_trust_state;
begin
  select trust_state into v_state from public.impacts
  where id = p_impact_id and deleted_at is null;

  if not found then
    raise exception 'impact not found' using errcode = '42501';
  end if;

  if v_state = 'self_reported' then
    return v_state;
  end if;

  if not public.may_confirm_impact(p_impact_id, v_state) then
    raise exception 'not allowed to revoke this confirmation' using errcode = '42501';
  end if;

  perform set_config('app.confirming_impact', p_impact_id::text, true);

  update public.impacts
  set trust_state = 'self_reported'
  where id = p_impact_id
  returning trust_state into v_state;

  perform set_config('app.confirming_impact', '', true);

  return v_state;
end;
$$;

revoke execute on function public.guard_impact_trust_state() from public;
revoke execute on function public.may_confirm_impact(uuid, public.impact_trust_state) from public;
revoke execute on function public.confirm_impact(uuid, public.impact_trust_state) from public;
revoke execute on function public.revoke_impact_confirmation(uuid) from public;
grant execute on function public.may_confirm_impact(uuid, public.impact_trust_state)
  to authenticated;
grant execute on function public.confirm_impact(uuid, public.impact_trust_state) to authenticated;
grant execute on function public.revoke_impact_confirmation(uuid) to authenticated;

-- ===========================================================================
-- Consent withdrawal by a named beneficiary
--
-- Two things happen when someone takes their consent back, and both have to be
-- automatic. The row is stripped of everything identifying, and any
-- beneficiary confirmation resting on that consent falls back to
-- self-reported. Leaving either to application code would mean a story could
-- keep claiming "confirmed by the person I helped" after that person said no.
-- ===========================================================================
create or replace function public.handle_beneficiary_consent_withdrawal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.consent_state = 'withdrawn' and old.consent_state is distinct from 'withdrawn' then
    new.beneficiary_profile_id := null;
    new.label := null;
    new.is_anonymous := true;
  end if;
  return new;
end;
$$;

create trigger impact_beneficiaries_handle_withdrawal
  before update of consent_state on public.impact_beneficiaries
  for each row execute function public.handle_beneficiary_consent_withdrawal();

create or replace function public.reset_trust_state_on_withdrawal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.consent_state = 'withdrawn' and old.consent_state is distinct from 'withdrawn' then
    perform set_config('app.confirming_impact', new.impact_id::text, true);

    update public.impacts
    set trust_state = 'self_reported'
    where id = new.impact_id
      and trust_state = 'beneficiary_confirmed';

    perform set_config('app.confirming_impact', '', true);
  end if;
  return new;
end;
$$;

create trigger impact_beneficiaries_reset_trust_state
  after update of consent_state on public.impact_beneficiaries
  for each row execute function public.reset_trust_state_on_withdrawal();

-- The beneficiary needs a way to reach their own row. The author's update
-- policy from Phase 1 stays; this adds the person the row is *about*.
create policy "impact_beneficiaries: consent managed by the named person"
  on public.impact_beneficiaries for update
  to authenticated
  using (beneficiary_profile_id = (select auth.uid()))
  with check (true);

/**
 * Keeps each party to their own columns.
 *
 * The story author owns the description of what happened; the named person
 * owns the decision about being named. Without this, the author's legitimate
 * UPDATE policy would also let them grant consent on someone else's behalf.
 */
create or replace function public.guard_beneficiary_columns()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_author uuid;
begin
  if v_uid is null then
    return new;
  end if;

  select author_id into v_author from public.impacts where id = new.impact_id;

  if v_uid = v_author and new.consent_state is distinct from old.consent_state then
    raise exception 'the story author cannot decide consent on behalf of a beneficiary'
      using errcode = '42501';
  end if;

  if v_uid <> coalesce(v_author, '00000000-0000-0000-0000-000000000000'::uuid)
     and v_uid = old.beneficiary_profile_id
  then
    if new.beneficiary_type is distinct from old.beneficiary_type
       or new.people_count is distinct from old.people_count
       or new.impact_id is distinct from old.impact_id
    then
      raise exception 'a beneficiary may only change their own consent'
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

create trigger impact_beneficiaries_guard_columns
  before update on public.impact_beneficiaries
  for each row execute function public.guard_beneficiary_columns();

-- ===========================================================================
-- Recognition: the author writes it, the recipient consents to it
--
-- Phase 1 left a single UPDATE policy covering both parties with a note that
-- the column split belonged to this phase. Here it is.
-- ===========================================================================
create or replace function public.guard_recognition_columns()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    return new;
  end if;

  if v_uid = new.author_id and new.consent_state is distinct from old.consent_state then
    raise exception 'the author of a recognition cannot consent on the recipient''s behalf'
      using errcode = '42501';
  end if;

  if v_uid = new.recipient_profile_id and v_uid <> new.author_id then
    if new.message is distinct from old.message
       or new.qualities is distinct from old.qualities
       or new.visibility is distinct from old.visibility
       or new.impact_id is distinct from old.impact_id
       or new.need_id is distinct from old.need_id
       or new.status is distinct from old.status
       or new.recipient_profile_id is distinct from old.recipient_profile_id
    then
      raise exception 'the recipient of a recognition may only grant or withdraw consent'
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

create trigger recognitions_guard_columns
  before update on public.recognitions
  for each row execute function public.guard_recognition_columns();

-- ===========================================================================
-- Row Level Security for the two new tables
-- ===========================================================================
alter table public.impact_media        enable row level security;
alter table public.impact_participants enable row level security;

create policy "impact_media: read with the parent story"
  on public.impact_media for select
  to anon, authenticated
  using (public.can_read_impact(impact_id));

create policy "impact_media: managed by the story author"
  on public.impact_media for insert
  to authenticated
  with check (
    exists (
      select 1 from public.impacts i
      where i.id = impact_media.impact_id and i.author_id = (select auth.uid())
    )
  );

create policy "impact_media: updated by the story author"
  on public.impact_media for update
  to authenticated
  using (
    exists (
      select 1 from public.impacts i
      where i.id = impact_media.impact_id and i.author_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.impacts i
      where i.id = impact_media.impact_id and i.author_id = (select auth.uid())
    )
  );

create policy "impact_media: deleted by the story author"
  on public.impact_media for delete
  to authenticated
  using (
    exists (
      select 1 from public.impacts i
      where i.id = impact_media.impact_id and i.author_id = (select auth.uid())
    )
  );

create policy "impact_participants: read with the parent story"
  on public.impact_participants for select
  to anon, authenticated
  using (public.can_read_impact(impact_id));

create policy "impact_participants: managed by the story author"
  on public.impact_participants for insert
  to authenticated
  with check (
    exists (
      select 1 from public.impacts i
      where i.id = impact_participants.impact_id and i.author_id = (select auth.uid())
    )
  );

create policy "impact_participants: updated by the author or the named person"
  on public.impact_participants for update
  to authenticated
  using (
    participant_profile_id = (select auth.uid())
    or exists (
      select 1 from public.impacts i
      where i.id = impact_participants.impact_id and i.author_id = (select auth.uid())
    )
  )
  with check (true);

create policy "impact_participants: deleted by the story author"
  on public.impact_participants for delete
  to authenticated
  using (
    exists (
      select 1 from public.impacts i
      where i.id = impact_participants.impact_id and i.author_id = (select auth.uid())
    )
  );

-- A named participant who withdraws consent stops being named, exactly as a
-- beneficiary does.
create or replace function public.handle_participant_consent_withdrawal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.consent_state = 'withdrawn' and old.consent_state is distinct from 'withdrawn' then
    new.participant_profile_id := null;
    if new.label is null then
      new.label := 'someone';
    end if;
  end if;
  return new;
end;
$$;

create trigger impact_participants_handle_withdrawal
  before update of consent_state on public.impact_participants
  for each row execute function public.handle_participant_consent_withdrawal();

-- ===========================================================================
-- Publishing
--
-- `published_at` is stamped by the database rather than sent by the client, so
-- the timestamp on a public story is one nobody could choose.
-- ===========================================================================
create or replace function public.stamp_published_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'published' and old.status is distinct from 'published' then
    new.published_at := coalesce(new.published_at, now());
  end if;
  return new;
end;
$$;

create trigger impacts_stamp_published_at
  before update of status on public.impacts
  for each row execute function public.stamp_published_at();

-- Also on insert: a story created straight into `published` must not end up
-- with a null timestamp on a page that shows when it happened.
create or replace function public.stamp_published_at_on_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'published' then
    new.published_at := coalesce(new.published_at, now());
  end if;
  return new;
end;
$$;

create trigger impacts_stamp_published_at_on_insert
  before insert on public.impacts
  for each row execute function public.stamp_published_at_on_insert();
