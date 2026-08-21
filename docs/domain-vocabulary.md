# Domain vocabulary

A Phase 1 exit criterion, referenced by `src/lib/validation/enums.ts` since the
first commit and written here in Phase 17.

Its purpose is narrow and worth stating: **what each value in the frozen
vocabulary means**, so that adding one is a decision rather than a convenience,
and so nobody has to reverse-engineer intent from a migration.

The vocabulary lives in three places that must agree:

| | |
|---|---|
| `src/lib/validation/enums.ts` | the source of truth for the application |
| `supabase/migrations/*_enums.sql` | the same values, as PostgreSQL enums |
| `src/locales/{de,fr,en}.json` | the words a person reads, in three languages |

`tests/unit/enums.test.ts` reads the migrations and asserts the first two
agree. `tests/unit/i18n.test.ts` asserts the third. Adding a value therefore
takes a migration, a constant and three translations — and the build stays red
until all four exist. That friction is deliberate: it is what stops a taxonomy
from being invented in one language on a Friday afternoon.

---

## The seven objects

Everything else is vocabulary about these.

| Object | What it is |
|---|---|
| **Profile** | A person. Not a CV — no title, no employer, no follower count. |
| **Impact Story** | Something somebody did for somebody else. The fundamental content object; there is no generic "post". |
| **Recognition** | Somebody else saying what that meant. Worth more than a Like, and invisible until the person named agrees to it. |
| **Need** | "I need help." First-class content, equal in weight to a story. |
| **Offer to Help** | An answer to a Need, with its own lifecycle and its own private conversation. |
| **Community** | A group people already belong to: a street, a school, a congregation. |
| **Impact Chain** | Lineage between actions. Herzberg → Hamburg → Munich. |

---

## Privacy and consent

### `visibility_level`

| Value | Meaning |
|---|---|
| `public` | Anyone, signed in or not. Indexable. |
| `community` | Members of the community it belongs to. |
| `connections` | The people the **author** has a mutual acknowledgement with. Not the reader's connections, which would be a looser rule. |
| `private` | The author. |

All five are usable. `connections` was reserved for four phases with every
policy treating it as owner-only — the safe failure — and Phase 21 built the
graph behind it. Reserving the value from day one turned out to be the right
call: retro-fitting an enum value into live policies is a migration risk nobody
should take under pressure, and the eventual change was six read paths gaining
one branch each.

A **community** cannot be connections-visible, and a check constraint enforces
it. Its audience is its membership; "my connections" is not a coherent audience
for a group that outlives whoever created it.

### `beneficiary_disclosure`

`named` · `anonymous` · `not_applicable`

Deliberately **orthogonal** to visibility. A story can be public while its
beneficiary stays anonymous, and collapsing the two into one enum would make
that impossible to express — which is the exact case the product exists to
protect: health, immigration, poverty, children.

### `consent_state`

`not_required` · `pending` · `granted` · `withdrawn`

Anything that puts a named person in front of others passes through this: a
recognition, a beneficiary link, an Invisible Hero nomination. **Nothing is
visible on `pending`.** `withdrawn` is not a deletion — the other person's
story is theirs and it stays; it simply stops saying who.

---

## Impact

### `impact_trust_state`

`self_reported` · `community_confirmed` · `beneficiary_confirmed` ·
`organization_confirmed`

Evidence, not a score. There is no ranking between these — only a statement
about who stood behind a particular action. Nothing in this product ever writes
`trust_state` from application code; it is reachable only through
`confirm_impact()`, which authorises against the caller.

A story with no confirmation is not lesser. Many people cannot ask for one, and
a design that made them look worse for it would punish exactly the situations
that most need protecting.

### `beneficiary_type`

`individual` · `family` · `group` · `organization` · `community` · `unknown`

`unknown` is real and not a fallback for laziness: cleaning a park benefits
people you never meet.

### `content_status`

`draft` · `published` · `archived` · `removed`

`removed` is a moderator's decision; `archived` is the author's. They are
different facts and the schema keeps them apart.

---

## The help loop

### `need_status`

`open` → `in_progress` → `resolved`, or `closed` / `withdrawn`

`resolved` means somebody helped. `closed` means it stopped being needed.
Conflating them would make the one number this product actually cares about —
Needs resolved — a lie.

### `help_offer_status`

`offered` → `accepted` → `in_progress` → `completed`, or `declined` /
`withdrawn` / `cancelled`

`declined` is the requester's; `withdrawn` is the helper's; `cancelled` is
after acceptance. Who stepped back matters, and one word for all three would
lose it. A database trigger enforces the transitions, so a helper cannot accept
their own offer whatever the application does.

### `need_urgency`

`flexible` · `soon` · `urgent`

Sorts work. Never ranks people.

### `need_audience`

`individual` · `community`

---

## Reactions and reputation

### `reaction_type`

| Value | Reads as |
|---|---|
| `helped_someone` | ❤️ This helped someone |
| `inspired_me` | 🌱 This inspired me |
| `want_to_help` | 🤝 I want to help too |
| `replicated` | 🔁 I replicated this |

Consequences and intentions — never popularity. `replicated` is the important
one: it is what makes good spread.

**The feed cannot see any of them.** `activity_feed`'s relevance expression
references place, interests and community, and nothing else. That absence is
the design: a feed that rewards attention teaches people to write for
attention.

### `recognition_quality`

`helpfulness` · `reliability` · `kindness` · `knowledge` · `mentoring` ·
`community_spirit`

Human qualities, awarded by other people and never by yourself. No stars, no
averages, no 4.8/5.

`trust_signals()` turns these into labels with a floor — three independent
people, not one — and returns evidence counts rather than a score, because it
is a function and not a column, and a column is one `order by` away from the
leaderboard this product refuses.

### `contribution_mode`

`give_time` · `share_knowledge` · `mentor` · `donate_things` · `organize` ·
`volunteer` · `support_locally`

Asked during onboarding, after "what matters to you" and before anything about
a job. The product never asks what you do for a living.

---

## Communities

`community_type`: `local` · `association` · `parents` · `cultural` · `faith` ·
`civic` · `school` · `university` · `municipality`

`community_role`: `member` · `moderator` · `admin`

`membership_state`: `pending` · `active` · `banned` · `left`

`community_join_policy`: `open` · `request` · `invite`

`pending` is load-bearing. Somebody who has asked to join has not been let in,
and a member list is one of the things most worth protecting — a group of
parents at one school is a list of children by inference.

---

## Chains

`impact_relation_type`: `replication` · `inspiration` · `continuation`

`replication_status`: `intent` · `completed` · `abandoned`

The gap between `intent` and `completed` is the honest part of the feature.
Saying you will do something creates **no lineage**; pointing at the story you
actually wrote is what joins the chain. A chain full of good intentions would
be worth nothing.

---

## Connections

Not a PostgreSQL enum — `connection_status` is derived, computed by a function
from two people's history, and storing it would create a second place for it to
be wrong.

`none` · `eligible` · `awaiting_them` · `awaiting_you` · `connected`

A connection is **two people who have actually helped each other and have both
said so.** Eligibility is earned by a completed help offer, a live recognition
or a named beneficiary link; the connection forms on the second acknowledgement
and ends when either is withdrawn, either blocks the other, or either account
stops being active.

It is not following, and three of the reasons are structural rather than
stated: nothing counts these rows, no table is named for following, and
`my_connections()` takes no argument so there is no way to ask about somebody
else's. `docs/connections.md` has the full argument.

---

## Safety

`report_reason`: `spam` · `harassment` · `scam` · `privacy_violation` ·
`fake_impact` · `hate_speech` · `child_safety` · `other`

`report_status`: `open` · `reviewing` · `resolved` · `dismissed`

`moderation_source`: `report` · `automated` · `proactive`

- `report` — a person said "look at this".
- `automated` — the screener's suspicion, *including its own unavailability*.
  "We could not check this" is a different fact from "this is fine".
- `proactive` — a moderator opened a case with nobody having asked.

`staff_role`: `moderator` · `admin`. Not a product-visible role. Moderating a
queue and seeing how the product is doing are different jobs with different
reasons to be trusted, so they are different roles.

**Blocking and muting are deliberately asymmetric.** A block is mutual,
absolute and enforced in policy: neither person sees the other anywhere. A mute
is one-way, silent, never disclosed, and enforced in the *feed projection* and
in `notify()` rather than in policy — because a mute must not make a muted
person's request for help disappear from the product for whoever muted them.

---

## Generic

`entity_status`: `active` · `suspended` · `deactivated`

`entity_type`: `profile` · `impact` · `recognition` · `need` · `help_offer` ·
`community` · `community_member` · `comment`

`app_locale`: `de` · `fr` · `en` — interface *and* content languages, ordered
by product priority. Exported as `LOCALES`; the `app_` prefix exists only to
keep the PostgreSQL type out of the way of a built-in name.

---

## Impact categories

Not an enum. The authoritative list is the `impact_categories` table, so it is
queryable, orderable and extensible without a deployment.
`IMPACT_CATEGORY_SLUGS` is the seed set and keeps the translation keys
type-safe.

`education` · `community` · `environment` · `mentoring` · `family` · `elderly` ·
`children` · `integration` · `faith_community` · `health` · `knowledge` ·
`digital_inclusion` · `open_knowledge` · `local_life`

---

## Words this product does not have

Worth writing down, because the way a vocabulary rots is by acquiring one of
these for reasons that seem good at the time:

**follower** · **following** · **connection count** · **score** · **rank** ·
**level** · **points** · **streak** · **badge** · **top** · **trending** ·
**verified** (as a status) · **influencer** · **karma**

The middle two were added in Phase 21, when the connection graph was built.
That is the phase in which a `connections_count` column would have felt most
natural to add, which is exactly why `supabase/tests/B4_connections.sql` checks
the catalogue for one.

`supabase/tests/80_trust_safety.sql` checks the catalogue for several of these
structurally — against the schema, not against behaviour — because a
leaderboard does not arrive as a feature somebody argues for. It arrives as a
column somebody adds for convenience.

---

## Adding a value

1. A migration: `alter type public.<name> add value '<value>';`
2. The constant in `src/lib/validation/enums.ts`.
3. `de`, `fr` and `en` in `src/locales/`.
4. A row in the table above, saying what it means and why it is not one of the
   values that already exist.

`npm test` fails until 1–3 are done. Step 4 is the one that needs a person.
