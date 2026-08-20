-- ===========================================================================
-- Fix: a moderator could not delete their own account.
--
-- Phase 9 wrote `moderation_cases_resolved_has_reviewer` as a table check —
-- "a resolved case names who resolved it" — which was the right rule. Phase 10
-- gave the product actual moderators, and the two met:
--
--   delete auth.users
--     → profiles cascades
--       → moderation_cases.reviewed_by is SET NULL (its FK rule)
--         → the check constraint fails on a case that is already resolved
--           → the entire delete aborts
--
-- The account cannot be deleted at all. That is a direct contradiction of the
-- right to erasure this project implemented one migration earlier, and it
-- would have surfaced the first time somebody who had ever moderated anything
-- tried to leave.
--
-- A table check is the wrong shape for the rule. The rule is about *making* a
-- decision: nobody may resolve a case without putting their name to it. It is
-- not a claim that the name must remain retrievable forever — the person is
-- entitled to leave, and the audit log records the decision separately and is
-- not nulled by their departure.
--
-- So it becomes a write-time guard. Deciding without a reviewer is still
-- impossible; a reviewer disappearing years later is no longer retroactively
-- illegal.
-- ===========================================================================

alter table public.moderation_cases
  drop constraint if exists moderation_cases_resolved_has_reviewer;

create or replace function public.guard_case_disposition()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Only the transition into a closed state is guarded. An already-resolved
  -- case being touched by a cascade is not somebody making a decision.
  if new.status in ('resolved', 'dismissed')
     and (tg_op = 'INSERT' or old.status is distinct from new.status)
     and new.reviewed_by is null then
    raise exception 'a case cannot be closed without naming who closed it'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists guard_case_disposition on public.moderation_cases;
create trigger guard_case_disposition
  before insert or update on public.moderation_cases
  for each row execute function public.guard_case_disposition();

comment on function public.guard_case_disposition is
  'An anonymous disposition is not a disposition — checked when the decision '
  'is made, not for the rest of the row''s life. Written as a trigger rather '
  'than a check constraint precisely so that erasing the reviewer''s account '
  'later cannot fail on a decision they already made and already signed.';
