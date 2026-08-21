# Connections

`visibility_level` carried a fifth value from the first migration, with a
comment saying the graph "does not exist yet" and every policy quietly treating
it as owner-only. Four of five privacy modes were usable. Phase 21 decided it.

---

## What a connection is

> **Two people who have actually helped each other, and who have both said so.**

Two conditions, both load-bearing.

**Eligibility is earned, never requested.** You may only acknowledge somebody
you have already been through something with. There is no way to ask, so there
is nothing to ask for and nobody to ask.

**It is mutual or it does not exist.** One acknowledgement is a row nobody else
can act on. The connection forms when the second arrives.

## What earns eligibility

Any one of these, in either direction:

| | |
|---|---|
| **Completed help** | A `help_offers` row that reached `completed`, on a Need one of them wrote. |
| **A live recognition** | A published, consented recognition from one about the other. |
| **A named beneficiary** | A story where one was the other's named, consenting beneficiary. |

All three are things that already happened between two specific people, and all
three left a row behind. `may_acknowledge_connection()` is the single
definition; the insert policy on `connection_acknowledgements` calls it, so
there is no eligibility check in application code to forget.

Anonymity is respected rather than worked around. An anonymous request still
has an `author_id` in the base table, and that function is the one place that
reads it — it returns a boolean about two people the caller already knows they
dealt with, and never reveals anybody's identity. Somebody who helped with an
anonymous request can only acknowledge the requester once the requester has
acknowledged them, which is itself the disclosure.

## The five states

`connection_status(other)` returns one word, because the states are mutually
exclusive and a screen reasoning about two booleans would eventually render
"acknowledge" next to "connected".

| | |
|---|---|
| `none` | Nothing between you. **No control is drawn at all.** |
| `eligible` | You have been through something together; either may act. |
| `awaiting_them` | You acknowledged; they have not. |
| `awaiting_you` | They acknowledged; you have not. |
| `connected` | Both. |

## How it ends

- **Withdrawal.** Delete your own acknowledgement. The other person's survives —
  it was theirs to make and is not yours to unmake — so if you acknowledge again
  later, the connection resumes without asking them a second time.
- **A block.** `are_connected()` consults `is_blocked_with`, so blocking severs
  the connection without deleting anything, and unblocking restores it.
- **Deactivation, suspension or deletion** of either account.

Notably **not**: the underlying help being undone afterwards. Eligibility is
checked when the acknowledgement is made. An offer moved out of `completed`
next month does not retroactively unmake the fact that two people worked
together and both said so.

---

## Why this is not following

Any single button on a profile looks like a Follow button from a distance. The
differences are in the schema, not in the label:

| | Following | This |
|---|---|---|
| Who can do it | anybody, about anybody | only after a completed interaction |
| Direction | one-way | mutual or nothing |
| Produces a count | yes, that is the point | **no column, no view, no aggregate** |
| Readable about others | yes, that is the point | **no query exists** |
| Grants | a place in somebody's feed | an audience for one privacy mode |

Three of those are enforced structurally and asserted in
`supabase/tests/B4_connections.sql`:

- No column anywhere is named for a follower, a following or a connection count.
- No table is named for following.
- `my_connections()` **takes no argument**, so there is no way to ask about
  somebody else's. A readable connection list on a profile is a follower list
  with a different word on it, and it is the shape every mechanic this product
  refuses gets built from.

The feed cannot see connections either. `activity_feed`'s relevance expression
references place, interests and community membership — being connected to
somebody does not push their content up anybody's feed, and there is no term it
could use if somebody wanted it to.

The product's principle is communities before followers. A connection here is a
fact about two people's shared history. The only thing it grants is an audience.

---

## The privacy mode

`visibility = 'connections'` means **the author's** connections — not the
reader's, which would be a different and much looser rule.

Every read path gained the same branch and nothing else changed:

| | |
|---|---|
| `can_read_profile()` | a connections-only profile |
| `impact_is_readable()` | and `can_read_impact()`, which calls it |
| the `needs` read policy | |
| the `recognitions` read policy | consent is still checked first |
| `is_readable_by_reporter()` | the moderation queue's own check |

`activity_feed`, `needs_public` and everything hanging off a story inherit it,
because they join the source table under the reader's own policies rather than
restating anything.

`src/lib/permissions/index.ts` mirrors all of it for the interface. It is not
the security boundary — if the two disagree, the database wins and that file is
the bug.

### Not for communities

A community cannot be connections-visible, and a check constraint enforces it.
"My connections" is not a coherent audience for a group that has its own
membership and outlives whoever created it — whose connections would it be?
Public or members-only are the two things a community can honestly be, and
`private` is the name the schema already has for the second.

---

## Where it appears

**Somebody else's profile.** One control, above the safety controls and
visually separate from them — "we know each other" and "this person is a
problem" are opposite statements and should not read as one row of options. It
renders nothing at all when the status is `none`.

**Your own profile.** Your connections as a list of people, and anybody waiting
for an answer. Never a count.

**Nowhere else.** No badge in the navigation, no notification, no stream. An
acknowledgement waiting for an answer is a small piece of unfinished business,
not an event to be interrupted by — and ignoring one is a perfectly good
answer, which the other person is not told about, the same asymmetry muting
has.
