# Implementation Plan — Phases 16 to 21

## Purpose 

This document continues `implementation-roadmap-15-phases.md`. It records two things:

1. **An audit** of what phases 1–11 and 13 actually delivered, judged against each
   phase's own exit criteria rather than against whether screens render.
2. **Six further phases**, numbered 16–21 so the two documents can sit side by side.

Phases 12, 14 and 15 are deferred by decision and were not assessed.

Audited against commit `aa57dd3` plus the working tree, on 2026-08-20.

---

# Part 1 — Audit

> **Read this part in the past tense.** It is the state of the codebase on
> 2026-08-20, before Phases 16–21 ran, and it is kept unedited because a plan that
> quietly rewrites the problem it solved cannot be checked. Every finding below is
> closed; the "Now" column above says by what, and Part 2 says how.

## Verification actually performed

Every test command in the repository was executed. Results:

| Layer | Command | Result |
|---|---|---|
| Lint | `npm run lint` | clean |
| Types | `npm run typecheck` | clean |
| Unit | `npm run test` | 191 / 191 |
| Policy (RLS) | `npm run db:test` | **skipped — no reachable PostgreSQL** |
| Live/integration | `npm run test:live` | 11 / 11 suites |
| Browser | `npm run test:e2e` | 22 / 22 |
| Build | `npm run build` | clean, 61 routes |

The suite is green. Green is not the same as complete — the sections below are the
things a green run does not tell you.

## Status per phase

The middle column is the finding from the audit that opened this document. The right
column is what closed it. Nothing in this table is still open — where a row is closed by
a decision rather than by code, the decision is written down and linked.

| Phase | Title | Audit finding | Now |
|---:|---|---|---|
| 1 | Product, architecture & engineering foundation | No CI, no environment docs, no domain-vocabulary doc | **Closed** — Phase 17 (CI), Phase 20 (`docs/environments.md`, `docs/domain-vocabulary.md`) |
| 2 | Identity, onboarding, profile & location | Met | **Met** |
| 3 | Impact Stories, Recognition & confirmation | `connections` reserved, not built | **Closed** — Phase 21 built the graph; see `docs/connections.md` |
| 4 | Needs, Help workflow & scoped conversations | Met | **Met** |
| 5 | Feed, Discover, reactions & local discovery | Dead sections, no search, community events dropped | **Closed** — Phase 18 (search, sections), Phase 21 (events removed with the Phase 12 seams) |
| 6 | Communities & Invisible Heroes | Met | **Met** |
| 7 | Replication, Impact Chain & Ripple | Met | **Met** |
| 8 | Notifications, PWA, sharing & public SEO | Email/push deliver nothing; sitemap/noindex conflict | **Closed** — Phase 16 (indexing), Phase 19 (delivery) |
| 9 | Trust, moderation, privacy & human reputation | Mute inert, no block/mute UI, age gate broken | **Closed** — Phase 16 |
| 10 | MVP hardening, analytics, closed beta & validation | No search, replication untested in browser | **Closed as software** — Phase 18, Phase 17. Its *exit gate* is deliberately still open: it can only be answered by real beta behaviour, which is the condition below for reopening 12, 14 and 15. |
| 11 | AI Impact Assistant & AI matching | Met | **Met** |
| 13 | Impact Graph, Impact Footprint & Year of Impact | Met | **Met** |
| 12, 14, 15 | Organizations · Business model · Public expansion | Not started | **Deferred by decision** — see Phase 21 §3 |

## Defects — reachable by a real person today

*All six were closed in Phase 16 and are covered by tests. Kept as written.*

### 1. Nobody can satisfy the age gate

`profiles.age_confirmed_at` starts null for every account, and
`guard_age_attestation` raises `42501` on any public publish until it is set.
Three failures compound:

- Onboarding never asks. Its four steps are `interests`, `contribute`, `help`, `about`.
- The server actions map the refusal to a generic `need.errors.saveFailed` /
  equivalent — no explanation, no route to the fix.
- The settings page that offers the checkbox reads `ageConfirmedAt` off a
  `ProfileDetail` that has no such field, through an `as unknown as` cast that hid
  the mistake from `tsc`. It reports "not confirmed" permanently.

The suite is silent because **every fixture writes `age_confirmed_at` directly with
the service role** before publishing. No test walks the path a real new user walks.

```
src/app/[locale]/(app)/settings/privacy/page.tsx:46   cast over a field that does not exist
src/features/profiles/queries.ts:118                  age_confirmed_at is not selected
supabase/migrations/20260820110000_trust_and_rights.sql:114   guard_age_attestation
tests/e2e/fixtures.ts:81  + 9 live suites             gate bypassed
```

### 2. AI-flagged cases render an error string in the moderation queue

The database enum is `('report','automated','proactive')`; the screener writes
`'automated'`; the locales define `report` and `ai_screening`. The browser run
surfaced it directly: `MISSING_MESSAGE: staff.source.automated (de)`.
`proactive` is missing too.

The i18n test cannot catch it because `moderation_source` is the one PostgreSQL enum
never mirrored into `src/lib/validation/enums.ts` — and `tests/unit/enums.test.ts`,
which that file's own header says guards the mirror, does not exist.

```
src/lib/moderation/index.ts:131                       writes source: 'automated'
supabase/migrations/20260820100000_moderation.sql:379 enum definition
src/app/[locale]/(app)/staff/page.tsx:65              render site
src/app/[locale]/(app)/staff/[caseId]/page.tsx:64     render site
src/lib/validation/enums.ts:6                         references a test that was never written
```

### 3. Muting is stored and then ignored

`profile_mutes`, its policy and `has_muted()` all exist and are correct.
`has_muted()` is then called from no policy, no view, no query and no notification
path. A muted person's stories stay in the feed and their notifications keep
arriving. Blocking, by contrast, is properly enforced inside the policies.

Phase 9's exit criterion is "report / block / mute / rate-limit flows work". Two of
the four do.

```
supabase/migrations/20260820100000_moderation.sql:106  has_muted(), never called
src/features/safety/actions.ts:167                     toggleMuteAction
```

### 4. Block and mute have no interface; reporting reaches one surface

`blockAction`, `unblockAction` and `toggleMuteAction` are exported and imported by
nothing. `ReportDialog` is mounted on exactly one page — a person's profile —
although `file_report` accepts eight entity types. A scam inside a Need, a fabricated
Impact Story or an abusive message in a conversation has no report control near it.

```
src/features/safety/actions.ts:122,144,167             three actions, zero call sites
src/app/[locale]/(app)/people/[id]/page.tsx:107        the only ReportDialog
```

### 5. Community pages are submitted to crawlers and told not to index

`sitemap.ts` lists every public, active community with its three language alternates.
The community page then returns `robots: { index: false, follow: false }`
unconditionally, with a comment calling indexing "a Phase 8 decision" — which is the
phase that shipped.

```
src/app/sitemap.ts:58                                          adds communities
src/app/[locale]/(app)/communities/[slug]/page.tsx:44           noindex
```

### 6. Email and push preferences deliver nothing

The preferences screen offers three channels per notification type and email is **on
by default**. There is no mail provider, no Edge Function, no delivery table, no
queue, and no `push` handler in the service worker. Push is explicitly deferrable
under the roadmap's PWA section; email is listed as a required channel and is not.

```
src/lib/validation/notification.ts:37                  email: true by default
public/service-worker.js                               no push / notificationclick listener
supabase/                                              no functions/ directory
```

## Shipped in the database, unreachable in the product

A pattern worth naming separately: several features were built correctly, tested, and
never wired into the surface that was supposed to display them. The placeholder copy
still says "arrives in the next phase" — for phases that arrived.

*Every item below is now connected: Phase 18 took the first seven, Phase 21 the last
one. No `PendingSection` remains anywhere in the codebase.*

- **Profile promises Communities and Ripple.** `ProfileView` renders two
  `PendingSection` cards for features that exist (`community_members` since Phase 6,
  `person_ripple()` since Phase 7 — already queried by the footprint feature).
  `src/features/profiles/components/profile-view.tsx:71`
- **Discover is missing two of six sections.** "Communities near you" and "Invisible
  heroes" render as cards saying they arrive "in the next phase, with communities".
  Communities shipped; `/heroes` is a working page with a consent gate.
  `src/app/[locale]/(app)/discover/page.tsx:137`
- **Community activity is emitted into the feed and dropped.** A trigger writes
  `community.created` into `activity_events`; `activity_feed` joins impacts, needs
  and recognitions only and closes with
  `where coalesce(i.id, n.id, rec.id) is not null`. Feed V1's content list names
  "Community actions" explicitly. The rows accumulate and are never read.
  `supabase/migrations/20260819140000_communities_heroes.sql:239` →
  `supabase/migrations/20260819130000_activity_feed.sql:389`
- **`/people` is still Phase 1 scaffolding.** It renders `ShellPlaceholder`, whose
  docstring says it "disappears with the last of them". It is the last of them.
  `/people/[id]` is fully built and Discover already runs `getActivePeople()`.
  `src/app/[locale]/(app)/people/page.tsx:16`
- **The desktop third column is a static explainer.** The roadmap reserves the
  contextual panel for Community and Trends; it renders six fixed cards with a comment
  saying so "until Phase 8 fills it". Phase 8 shipped without touching it.
  `src/components/layout/contextual-panel.tsx:18`
- **No search, no filters, no pagination.** No full-text index, no `pg_trgm`, no search
  entry point — although Phase 10's launchable MVP set lists "Search / Discover".
  `/needs` offers no filter by category, place, language, urgency or remote, though the
  form collects all five. Every list is a fixed `limit` with no continuation: feed 30,
  open Needs 30, communities and notifications 50. Past those, content is unreachable.
- **Local discovery covers Needs only.** `needs_near()` is the only proximity function.
  The roadmap asks for Needs, Impact, Communities and Activities near me.
- **No loading states.** No `loading.tsx` in any route segment, no `<Suspense>`
  anywhere, and the `Skeleton` primitive built in Phase 1 has zero importers. The story
  page awaits seven queries before a byte reaches the browser. `ToastProvider` is
  mounted in the root layout and `useToast()` is called nowhere.
- **The fifth privacy mode is reserved, not implemented.** `connections` is enforced
  owner-only by every policy (the safe failure) and offered by no form, so nothing is
  misleading today — but four of five modes are usable. This needs a decision, not a fix.
  *(Decided in Phase 21: built. See below.)*

## Security, delivery and documentation

The security work that was done is genuinely good: RLS on all 34 tables, every
`security definer` function pinned with `set search_path = ''`, every view
`security_invoker`, MIME allowlists mirrored in app and Storage, server-generated
object paths, 60-second signed URLs. What is missing sits at the edges.

*Closed since: CSP with a per-request nonce and CI in Phase 17; the policy suite made
to fail loudly and the empty test project removed in Phase 17; the four missing files
written in Phases 17 and 20; retention scheduled with `pg_cron` and screening moved to
a queue in Phase 19; the two unvalidated secrets pulled into the environment layer and
the legal surface — terms, privacy, retention, subprocessors, Impressum — written in
Phase 20; screening extended to community text, profile bios and recognitions in Phase 20. The
working tree is now committed per phase.*

- **No Content-Security-Policy.** `next.config.ts:34` sets nosniff, DENY, referrer
  policy, permissions policy and HSTS, then defers CSP because the third-party origin
  list is final in "Phase 8/10". Both shipped. Meanwhile
  `src/features/auth/components/google-button.tsx:34` inlines Google's mark with the
  note that "the CSP forbids loading it from their CDN" — the code assumes the header
  exists. Two inline scripts (theme script, Schema.org block) will need a nonce.
- **No CI, and one uncommitted commit.** There is no `.github/` directory; Phase 1's
  exit criteria require a workflow blocking on lint, type, test and build plus a
  preview deployment path. The repository has **one commit** with 37 modified and 58
  untracked files on top. Everything from Phase 8 onward — notifications, moderation,
  trust, beta, matching, footprint, Year of Impact, the whole `docs/` folder — exists
  only in an unsaved working tree.
- **The policy suite silently skips.** `supabase/tests/*.sql` holds twelve suites — the
  only place the negative access cases are expressed — and `db:test` exits 0 with
  "no PostgreSQL server reachable". It is also absent from `npm run verify`.
- **One test project is empty.** `npm run test:integration` matches
  `tests/integration/**`, a directory that does not exist. The real integration coverage
  lives in `tests/live/` under a different command. `vitest.config.mts:74`
- **Four referenced files were never written.** `docs/domain-vocabulary.md`,
  `docs/environments.md`, `tests/unit/enums.test.ts`,
  `tests/unit/notification-copy.test.ts`. The first is a Phase 1 exit criterion in its
  own right; the third would have caught defect 2.
- **Retention is written but never runs.** `purge_expired_data()` describes itself as
  "intended to run on a schedule". No `pg_cron` job, no Edge Function, no script and no
  workflow calls it.
- **Screening blocks the request.** `screenAndQueue()` is awaited inside the publish
  action — two OpenAI round trips between pressing Publish and the page returning, with
  no queue and no retry. `src/features/impact/actions.ts:265`
- **Two secrets bypass the validated environment layer.** `OPENAI_API_KEY` is read
  straight from `process.env` in two modules and appears in neither `.env.example` nor
  `serverEnv()`; `SUPABASE_DB_URL` is in `.env.local` and undocumented. A deployment
  missing the OpenAI key degrades silently.
- **The legal surface is explicitly draft.** `/terms` and `/privacy` open with "This
  document is still being written". Phase 9 asks for retention rules, a subprocessor
  list and DPA handling to be documented operationally; none exists. For a German
  launch there is also no Impressum.
- **Screening scope leaves three public surfaces unread.** Community names and
  descriptions, profile bios and hero nominations are public free text and unscreened.
  Conversations are excluded deliberately and that reasoning holds.

## What the test suite does not prove

| Layer | Result then | Not covered then | Result now |
|---|---|---|---|
| Unit | 191 / 191 | The TypeScript ↔ PostgreSQL enum mirror. `moderation_source` is absent from both the mirror and the test meant to guard it. | 366 / 366 — `enums.test.ts` reads the enums out of the migrations, so the mirror cannot silently drift |
| Policy | skipped | Everything. Twelve suites, no reachable server, exits 0. Not part of `verify`. | 17 suites, run against a real PostgreSQL, and `db:test` now fails on a failing check instead of exiting 0 |
| Live | 11 / 11 | Real signup semantics: every suite grants `age_confirmed_at` with the service role first. | 13 suites; real sign-up is asserted through the browser instead, which is where it actually happens |
| Browser | 22 / 22 | Replication — named in `loop.spec.ts`'s own header comment, never asserted. Also sign-up through the form, onboarding, community create/join, notifications. | 88 tests, replication included, plus an axe pass over every route |
| Build | clean | Nothing. | clean |

What no suite proves, and no suite can: whether people walk the loop. That is the
Phase 10 exit gate, and it is the one thing deliberately still open.

---

# Part 2 — The plan

The order is a dependency order, not a priority list: 16 fixes what is broken, 17
makes breakage visible again before more is built on top, 18 onward adds. Each phase
keeps the roadmap's own working method — schema, policy, server logic, validation, UI,
DE/FR/EN, tests, responsive check, privacy check, gate.

---

## PHASE 16 — Correctness: close the six live defects

**Objective:** no new capability. Everything here is something a beta participant
would hit.

- Add the age attestation to onboarding as a fifth step, or to the first publish as an
  inline confirmation. Select `age_confirmed_at` in `getProfileDetail`, add it to
  `ProfileDetail`, and delete the `as unknown as` cast that hid its absence.
- Map PostgreSQL `42501` from the age trigger to a real translated message with a link
  to the setting, in both the impact and need actions.
- Mirror `moderation_source` into `enums.ts`; add `automated` and `proactive` to
  `staff.source` in all three locales.
- Enforce mutes: add `has_muted()` to the feed projection and to
  `wants_notification()` — or drop the table and the action and state that the product
  has blocking only.
- Ship block and mute controls on the profile and in the Need conversation. Extend
  `ReportDialog` to Impact Stories, Needs, messages and communities.
- Resolve the community indexing contradiction — index them and remove the `noindex`,
  or drop them from the sitemap.
- Deliver email. A Supabase Edge Function plus one provider, reading
  `notification_preferences`, with subjects carrying no anonymous or sensitive content.
  If push stays deferred, hide the channel rather than offering a switch that does
  nothing.
- Remove the dead `Toast` provider and the `create.comingSoon` copy, or give them a
  consumer.

**Exit gate.** A brand-new account, created through the sign-up form with no
service-role assistance, can complete onboarding, publish a public Need, receive an
email about the first offer, block the sender, and report the offer — with no
untranslated string and no generic save error anywhere in that path.

---

## PHASE 17 — Verification: make the next regression visible

**Objective:** Phase 1's exit criteria, cashed. This comes second because every phase
after it benefits.

- `.github/workflows/ci.yml`: lint → typecheck → unit → build on every push, blocking.
  Add a `postgres` service container so `db:test` runs the twelve policy suites for
  real instead of skipping.
- Add `db:test` to `npm run verify`, and make it fail rather than skip when `CI` is set.
- A staging workflow that runs `test:live` and `test:e2e` against a disposable project,
  then a preview deployment; production only after it passes.
- Write `tests/unit/enums.test.ts` — parse the migration files, assert every PostgreSQL
  enum has a TypeScript twin and a key in de, fr and en. This is the test that would
  have caught defect 2.
- Write `tests/unit/notification-copy.test.ts`, and extend the i18n test to cover every
  dynamically constructed key, not only the taxonomy namespaces.
- E2E for replication, sign-up through the form, onboarding, and community create/join.
  Add one fixture path that does **not** pre-grant `age_confirmed_at`.
- Either populate `tests/integration/` or retire the script and point
  `test:integration` at `run-live.mjs`, so the command name matches what exists.
- Write `docs/environments.md` and `docs/domain-vocabulary.md`. Add `OPENAI_API_KEY`
  and `SUPABASE_DB_URL` to `.env.example` and route the first through `serverEnv()`.
- Commit. Branch. The entire product after Phase 7 currently exists in one unsaved
  working tree.

**Exit gate.** A pull request cannot merge with a failing lint, type, unit or policy
check; the RLS suites run on every push; and re-introducing the
`staff.source.automated` bug turns CI red.

---

## PHASE 18 — Completion: connect what is already built

**Objective:** almost no new schema. This phase is mostly wiring finished features to
the screens that promise them.

- Replace the two `PendingSection` cards on the profile with real Communities and
  Ripple sections, using `community_members` and `person_ripple()`.
- Fill Discover's last two sections with communities near the reader and open hero
  nominations. Delete the "arrives in the next phase" copy for phases that arrived.
- Build `/people` as a real directory — `getActivePeople()` already exists — and delete
  `ShellPlaceholder`, the last of its kind.
- Decide the contextual panel: community activity and local trends for a signed-in
  reader, or a deliberate statement that the third column stays static. Either way,
  stop citing a phase that has passed.
- Either extend `activity_feed` to join communities so `community.created` surfaces, or
  stop emitting an event nothing reads.
- Add `impacts_near()` and `communities_near()` alongside `needs_near()`, keeping the
  same city/region coarseness and the same refusal to imply distance.
- Search: a `tsvector` column on impacts, needs and communities in de/fr/en, exposed
  through a `security_invoker` view so results obey the reader's policies, with a single
  entry point in the header.
- Filters on `/needs` for category, place, language, urgency and remote — every one
  already collected by the form — as URL parameters validated with Zod.
- Keyset pagination on the feed, Needs, communities, notifications and profile stories.
  No infinite scroll: an explicit "show more", in keeping with the product's stance on
  attention.
- Loading states — `loading.tsx` per route segment and `<Suspense>` around the slower
  panels — finally using the `Skeleton` primitive built in Phase 1.

**Exit gate.** No screen describes a feature as belonging to a future phase unless that
phase is 12, 14 or 15. Every list can be read past its first page. Nothing in
`src/components/ui/` is unused.

---

## PHASE 19 — Background work: get slow and scheduled things off the request

**Objective:** the first phase that introduces infrastructure rather than screens.

- Move moderation screening off the publish path: write the case as pending, screen
  asynchronously in an Edge Function, and let a failed provider call leave the content
  published and unscreened rather than blocking the person.
- Schedule `purge_expired_data()` with `pg_cron`, log each sweep to `audit_logs`, and
  document the retention windows it enforces in the privacy notice.
- A durable delivery record for notifications — one row per channel attempt — so "we
  sent it" is auditable rather than assumed, and a bounce is visible.
- Digest sending, so email preferences can mean "at most once a day" instead of one
  message per event. This is the difference between email being useful and email being
  the reason someone leaves.
- Instrument the AI paths: when `OPENAI_API_KEY` is absent or the provider errors,
  record it rather than silently returning empty suggestions.

**Exit gate.** Publishing a story returns without waiting on a third party. A provider
outage degrades to unscreened-and-queued, never to a failed publish. The retention
sweep has run at least once on staging and left an audit record.

---

## PHASE 20 — Launch readiness: the header and the paperwork

**Objective:** the work that has to be finished before strangers arrive, rather than
before the beta does.

- Content-Security-Policy, nonce-based, covering the theme script and the Schema.org
  block, with `frame-ancestors 'none'`, a Supabase-only `connect-src`, and report-only
  first so the real violation set is measured before it is enforced.
- Extend screening scope to community names and descriptions, profile bios and hero
  nominations — the three public free-text surfaces currently unread.
- Real Terms and a real Privacy notice, replacing the draft copy: what is collected, the
  legal basis, retention windows matching what `purge_expired_data()` actually does, and
  the subprocessor list including the model provider.
- Impressum, and a cookie/storage statement covering the auth cookie and the service
  worker cache.
- A documented DPA position and an incident procedure — Phase 9 asks for these
  operationally, not as pages.
- An accessibility pass with an automated axe run in CI. The foundations are strong —
  skip link, `:focus-visible`, reduced-motion, `role="alert"` on form errors — so this
  is verification rather than construction.
- Staging and production as genuinely separate Supabase projects, with the split written
  down in `docs/environments.md`.

**Exit gate.** CSP enforced with no console violations on any route in any of the three
languages; no page says a legal document is still being written; staging and production
do not share a database.

---

## PHASE 21 — Decisions: answered

**Status: done.** Every item below is a decision that has been made and implemented,
not an option still open. This section is the record of what was decided and why.

### 1. Connections — built

A connection is **two people who have actually helped each other, and who have both
said so.** Not a follow.

- **Eligibility is earned, never requested.** A completed help offer, a live
  recognition, or a named beneficiary link between the two people. The insert policy
  calls `may_acknowledge_connection()`, so there is no eligibility check in application
  code to forget and nothing to ask for.
- **Mutual or nothing.** One acknowledgement is a row nobody else can act on. The
  connection exists when the second arrives, and ends when either is withdrawn, either
  blocks the other, or either account stops being active.
- **The fifth privacy mode is real.** `can_read_profile`, `impact_is_readable`, the
  `needs` and `recognitions` policies and the moderation reporter check each gained the
  same branch. `activity_feed` and `needs_public` inherit it.
- **No follower mechanic**, enforced structurally rather than promised: no column
  counts connections, no table is named for following, and `my_connections()` takes no
  argument so there is no way to ask about somebody else's. The feed's relevance
  expression cannot see connections at all.
- **A community cannot be connections-visible.** Its audience is its membership; "my
  connections" is not a coherent audience for a group that outlives whoever created it.
  A check constraint enforces it.

`docs/connections.md` is the full argument. `supabase/tests/B4_connections.sql` holds
it to all of the above, including the structural claims.

### 2. The Phase 12 seams — removed

Communities showed Initiatives and Upcoming activities as cards saying they arrive in a
later phase. They stood there for four phases.

**They are gone.** Not reworded, not collapsed, not marked "coming soon" — removed,
along with their translation keys. The community page has five sections and reads as
deliberately scoped rather than half-finished. A person who has never read this document
has no way to tell a deferred feature from an abandoned one, and a permanently pending
card tells them the wrong thing.

The concepts stay here, in the roadmap, where a deferral belongs.

### 3. Phases 12, 14 and 15 — deferred, and staying deferred

Not cancelled. Not started. **Deferred**, deliberately, and this is the written
decision that the exit gate asks for.

| Phase | | Why it stays closed |
|---|---|---|
| 12 | Organizations, municipalities and civic micro-actions | A municipality posting one-hour tasks only means something if neighbours are already answering each other. Initiatives and Upcoming activities belong here. |
| 14 | Business model, SaaS for organizations, Open Impact Data | Monetising a loop nobody has been shown to walk is monetising an assumption. The aggregated-data layer needs enough real activity to anonymise honestly. |
| 15 | Public expansion and native mobile | Opening the doors wider multiplies whatever is already happening — including nothing. The PWA is installable and the product is mobile-first; a native app buys reach, not evidence. |

**The condition for reopening is evidence, not readiness.** Phases 16 to 20 finished
the software; that is not the same fact.

> Working software is not evidence that the core product loop works.

Before any of the three is reopened, Phase 10's exit gate is re-read against **real beta
behaviour**, and the question is whether people actually perform the loop:

> Need → Help → Impact → Recognition → Replication / Ripple

Not whether each step is implemented — every step has been implemented and tested since
Phase 7. Whether strangers who owe each other nothing actually walk it. The staff
metrics page counts exactly these stages and refuses to print a percentage below ten,
which is the guard against reading product-market fit into four requests because three
of them went well.

Until that has been read against real people, no implementation work starts on 12, 14
or 15 — and specifically not because the phases before them are technically complete.

### 4. The last ambiguous enum

The gate says *no enum remains ambiguously "pending"*, and one did.

`entity_type` carries eight values. `file_report` accepted all eight. The moderation
queue — `moderation_case_subject` — renders six. A report about a `comment` or a
`community_member` therefore opened a case that showed a moderator *"this content no
longer exists"* over content that had never existed. That is the defect Phase 16 closed
for communities and offers, surviving in the two values nobody writes.

The decision, recorded in the migration and mirrored in `REPORTABLE_ENTITY_TYPES`:

* **`comment` is vestigial.** This product has no comments. Conversations are
  `need_messages`, scoped to one offer between two people, and deliberately never
  machine-read. Nothing writes this value and nothing will under the current design.
* **`community_member` is not a reportable thing.** A membership is not content. A
  person is, and reporting somebody in a community is reporting the person, which
  `profile` already covers.

Neither value is dropped — PostgreSQL cannot remove an enum member without rewriting
the type and every column using it, and that risk on a live database is out of all
proportion to two unused labels. What changed is that they can no longer be *submitted*:
`file_report` raises, the server action's schema refuses them, and the two components
that pass an entity type are typed to the six. `tests/unit/enums.test.ts` reads the
guard out of the SQL rather than restating it, so the two lists cannot drift apart.

**Exit gate — met.** No enum value, screen section or roadmap phase is in an undecided
state. Every deferral in the codebase is a written decision rather than an unfinished
task.

---

# Part 3 — What this codebase gets right

Worth stating plainly, because the above is necessarily a list of problems.

The product principles survived contact with the implementation. There is no follower
count, no score, no leaderboard, no star rating. The feed's ranking expression is
structurally incapable of seeing reactions — *"that absence is the design"*, as the
migration puts it. The analytics decision was to collect nothing and count rows
instead, and it is argued for in the source rather than assumed.

The privacy engineering is the strongest part. Anonymity is enforced by a view that
masks the author id before any query can see it, rather than by pages remembering to
hide a field. Media cannot be more public than the story it belongs to. Recognition
publishes nothing before the named person agrees. The Year of Impact share link returns
figures with no titles, no ids and no name — because, as the comment says, a number
cannot identify anybody and a list of story titles can.

The defects found above are the ordinary kind: a missing translation key, a field not
selected, a helper never called, a placeholder outliving its phase. They are cheap to
fix. What would have been expensive to fix is the architecture, and that part is sound.
