-- ===========================================================================
-- Phase 20 — Launch readiness.
--
-- One thing in the database: the screening scope reaches the surfaces it did
-- not. Everything else in this phase is a header, a document or a workflow.
--
-- Three kinds of public free text have never been read by anything:
--
--   * **Community names and descriptions.** Written by one person about a
--     group of people, indexed since Phase 18, and the obvious place to put a
--     fake charity.
--   * **Profile bios.** A public profile is a public page, and `mission` is
--     the only free text on it.
--   * **Recognitions**, including the Invisible Hero nominations that become
--     them. This is the one that matters most: a recognition is written *about
--     somebody else*, published under their name once they agree, and is the
--     only surface in the product where one person's words attach permanently
--     to another person's profile.
--
-- Conversations stay excluded, and that reasoning is unchanged: a two-person
-- thread is the most private surface here, and a scam conducted entirely
-- inside one is caught by the person on the other end reporting it — the same
-- way it would be caught in a café.
-- ===========================================================================

/**
 * Communities.
 *
 * Only public ones. A private group's description is visible to its members
 * and to nobody else, which puts it on the same footing as a community-only
 * story: not about to reach strangers, so not sent anywhere.
 */
create or replace function public.enqueue_community_screening()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.visibility = 'public'
     and new.status = 'active'
     and new.deleted_at is null
     -- Nothing to read. An empty description with a two-word name is not
     -- worth a round trip, and the name alone is checked when it changes.
     and coalesce(btrim(new.name), '') <> ''
  then
    perform public.enqueue_screening('community', new.id, 'publication');
  end if;

  return new;
end;
$$;

create trigger communities_enqueue_screening
  after insert or update of name, description, visibility, status on public.communities
  for each row execute function public.enqueue_community_screening();

/**
 * Profile bios.
 *
 * Only when the profile is public *and* discoverable, which is the state in
 * which a stranger can arrive at it. A profile set to `community` or `private`
 * is not a public surface, and its owner's own sentence about themselves is
 * not something to hand to a third party because they once wrote it.
 *
 * The trigger fires on `mission` because that is the only free text a profile
 * carries. A display name is not screened: names are not content, and a
 * classifier asked to judge one produces exactly the false positives that make
 * a moderation queue unreadable.
 */
create or replace function public.enqueue_profile_screening()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.visibility = 'public'
     and new.is_discoverable
     and new.status = 'active'
     and new.deleted_at is null
     and coalesce(btrim(new.mission), '') <> ''
     -- Only when the words actually changed. Every visibility toggle would
     -- otherwise re-queue a bio nobody has touched in a year.
     and (tg_op = 'INSERT' or new.mission is distinct from old.mission
          or new.visibility is distinct from old.visibility)
  then
    perform public.enqueue_screening('profile', new.id, 'publication');
  end if;

  return new;
end;
$$;

create trigger profiles_enqueue_screening
  after insert or update of mission, visibility, is_discoverable, status on public.profiles
  for each row execute function public.enqueue_profile_screening();

/**
 * Recognitions.
 *
 * The surface with the strongest case for being read, because a recognition is
 * the one thing in this product that one person publishes *about another*. The
 * named person consents to it appearing, which is a decision about whether to
 * be associated with a compliment — not a review of whether the text is a
 * scam, and not something to make them responsible for.
 *
 * Queued only once it is actually public and consented, which is also the only
 * point at which anybody but its author can read it. A pending recognition is
 * invisible to everybody including its subject; sending it anywhere before
 * they have agreed would be worse than not screening it at all.
 */
create or replace function public.enqueue_recognition_screening()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.visibility = 'public'
     and new.status = 'published'
     and new.consent_state in ('granted', 'not_required')
     and new.deleted_at is null
  then
    perform public.enqueue_screening('recognition', new.id, 'publication');
  end if;

  return new;
end;
$$;

create trigger recognitions_enqueue_screening
  after insert or update of visibility, status, consent_state on public.recognitions
  for each row execute function public.enqueue_recognition_screening();

comment on function public.enqueue_recognition_screening() is
  'Queues a recognition once it is public and consented — which is also the '
  'first moment anybody but its author can read it. A pending recognition is '
  'invisible even to the person it names, and sending it to a third party '
  'before they agreed would be worse than not screening it at all.';
