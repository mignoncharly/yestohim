# Consolidated Implementation Roadmap — 15 Phases

## Purpose

This document consolidates the complete original roadmap (releases/phases 0–65) into **15 implementation phases** without deleting any product idea, requirement, technical constraint, trust principle, launch criterion, monetization concept, or future capability.

The goal is not merely to rename the old releases. The goal is to make the roadmap **implementation-ready**: dependencies are ordered correctly, cross-cutting engineering work is moved to the point where it is technically needed, and every phase has a clear scope and exit gate.

The original “Phase 0” is absorbed into Phase 1 so that the final delivery plan contains exactly **15 phases numbered 1–15**.

---

# Product vision — immutable throughout implementation

The central product loop remains:

**I need help**  
→ **Someone helps**  
→ **Impact happens**  
→ **Beneficiary recognizes it**  
→ **Others discover it**  
→ **Someone replicates it**  
→ **Impact spreads**

The platform must optimize for:

- resolved needs;
- people directly helped;
- recognitions received;
- initiatives completed;
- initiatives replicated;
- people indirectly reached;
- communities involved;
- Impact Chains generated.

It must **not** optimize its identity around:

- follower counts;
- like counts;
- raw popularity;
- rage bait;
- controversy;
- engagement maximization.

Product principle:

> **Make impact visible.**

## Seven non-negotiable product principles

1. **Impact over popularity** — reward usefulness, not celebrity.
2. **Recognition over self-promotion** — reputation should be substantially grounded in what others confirm.
3. **Needs are first-class content** — asking for help is not inferior to giving help.
4. **Everyone can give and receive** — no fixed “helper” and “beneficiary” castes.
5. **Replication matters** — an action that inspires more actions is a major form of impact.
6. **Privacy before virality** — human stories must never be exploited at the beneficiary’s expense.
7. **Communities before followers** — strengthen real human relationships around mutual help.

The strategic distinction remains:

- Facebook documents relationships.
- Instagram documents moments.
- LinkedIn documents careers.
- Strava documents performance.
- This platform documents **the positive difference people make in other people’s lives**.

---

# Global implementation rules

These rules apply to every phase.

## Technology baseline

- Next.js
- React
- TypeScript
- App Router
- Server Components where they genuinely help
- Server Actions and/or API Routes where appropriate
- Supabase as the main backend
- PostgreSQL
- Supabase Auth
- Supabase Storage
- Row Level Security
- Edge Functions where useful
- Realtime only where necessary
- Cron only when a concrete feature requires it
- No Docker requirement

## Code organization baseline

```text
src/
├── app/
├── components/
│   ├── ui/
│   ├── profile/
│   ├── impact/
│   ├── needs/
│   ├── communities/
│   ├── recognition/
│   └── ripple/
├── features/
│   ├── auth/
│   ├── profiles/
│   ├── impact/
│   ├── needs/
│   ├── help/
│   ├── communities/
│   └── moderation/
├── lib/
│   ├── supabase/
│   ├── permissions/
│   ├── validation/
│   ├── analytics/
│   └── i18n/
├── hooks/
├── types/
└── locales/
```

## Internationalization baseline

The application is multilingual from the beginning:

- DE
- FR
- EN

This applies not only to interface copy, but also to product taxonomies and categories. Business concepts must use translation keys rather than hardcoded language strings.

Example:

```json
{
  "impact.categories.education": "...",
  "impact.categories.community": "...",
  "impact.categories.integration": "..."
}
```

## Responsive baseline

**Mobile-first does not mean mobile-only.**

Three intentional experiences are required:

- Mobile: bottom navigation.
- Tablet: hybrid navigation.
- Desktop: sidebar + central content + contextual panel.

The desktop application must never look like an enlarged phone UI.

## Design baseline

Direction:

**warm + human + minimal + modern**

Use:

- gently rounded cards;
- generous spacing;
- human photography;
- soft illustrations;
- restrained micro-animations;
- modern typography;
- extremely subtle gradients;
- natural colors;
- bright interface;
- secondary dark mode.

Avoid:

- cold corporate dashboards;
- banking-dashboard aesthetics;
- thousands of vanity statistics;
- LinkedIn-like visual hierarchy.

## Security baseline

Security is never postponed to a “later security phase.”

From the first database migration:

- RLS protects sensitive/user-owned tables;
- authorization is enforced server-side/database-side, not only in UI;
- browser input is untrusted;
- validation exists on client and server;
- file uploads use MIME allowlists, maximum sizes, random filenames, and storage policies;
- private content is inaccessible without an explicit policy;
- sensitive state transitions create audit events where appropriate.

## Environments and CI baseline

Minimum environments:

- development;
- staging;
- production.

Production should ideally use its own Supabase project.

CI/CD with GitHub Actions:

```text
push
  ↓
lint
  ↓
typecheck
  ↓
tests
  ↓
build
  ↓
preview deployment
  ↓
production only after validation
```

## Global Definition of Done

A feature is not complete until all applicable items are satisfied:

- schema/migration exists;
- RLS policies exist and are tested;
- server authorization exists;
- validation exists;
- DE/FR/EN strings exist;
- responsive states exist;
- loading, empty, success, error and permission-denied states exist;
- analytics event exists when the event is product-significant;
- accessibility basics are covered;
- unit/integration/E2E coverage exists for critical logic;
- no sensitive data is leaked into logs, URLs, public metadata, or analytics;
- acceptance criteria pass in staging.

---

# PHASE 1 — Product, architecture & engineering foundation

**Absorbs original releases:** 0, 1, 2, 5, 6, 7, 40, 41, 42, 45, 53, 55, 57, 58.

## Objective

Create the product and engineering foundation once, so later phases implement vertical product capabilities instead of repeatedly rebuilding architecture, security, localization, responsive behavior, and database conventions.

## Product domain model

Core entities:

```text
User
Profile
ImpactStory
Recognition
Need
HelpOffer
Community
ImpactChain
```

Planned entities that must already be accounted for in naming and extensibility:

```text
Organization
Initiative
Event
Challenge
Municipality
ImpactMetric
ModerationCase
TrustSignal
```

## Initial database domain

Create the initial schema/migrations for:

```text
profiles
impact_categories
impacts
impact_beneficiaries
recognitions
needs
help_offers
communities
community_members
impact_reactions
impact_replications
impact_relations
notifications
reports
audit_logs
```

Plan later migrations for:

```text
organizations
organization_members
initiatives
events
impact_metrics
moderation_cases
trust_signals
```

Do not create speculative complexity simply because a later entity is listed. Preserve naming and extension points, but implement tables only when required unless they are foundational to current flows.

## Recommended shared technical columns

For mutable product entities, standardize where applicable:

```text
id
created_at
updated_at
created_by
status
visibility
deleted_at
```

Use explicit enums/check constraints for workflow state instead of arbitrary strings.

## Authorization and RLS

RLS must be active from day one for at least:

- profiles;
- private stories;
- messages/conversation data;
- notifications;
- communities;
- memberships;
- moderation-related data.

Add automated tests proving both positive and negative access cases.

## Validation

Use a shared validation layer such as Zod for:

- client forms;
- server actions/routes;
- workflow transitions;
- URL/query parameters where user-controlled.

Never trust browser-side validation alone.

## Upload security

For photos and later attachments:

- allow only approved MIME types;
- enforce file-size limits;
- generate random/non-guessable filenames;
- use correct private/public buckets;
- enforce Storage policies;
- store only metadata necessary for rendering and moderation.

Later-capability hooks must remain possible for:

- malware scanning;
- image moderation.

## GDPR architecture

Build the data model so the platform can support:

- export my data;
- delete my account;
- withdraw consent;
- privacy settings;
- communication preferences;
- retention policies;
- Data Processing Agreements;
- subprocessor list.

The legal documents themselves may evolve later, but the architecture must not make these rights difficult to implement.

## Audit trail

Create `audit_logs` early for trust-sensitive transitions such as:

- impact confirmation;
- need resolution;
- community moderation;
- organization verification.

Audit logs must not become a second copy of sensitive user content. Store event type, actor, entity reference, transition metadata, timestamp, and only necessary context.

## i18n

Implement DE/FR/EN route/copy infrastructure before feature UI expands.

Acceptance:

- no business taxonomy hardcoded in one language;
- missing translation keys fail visibly in development;
- localized metadata is possible later for public SEO pages.

## Design system

Create reusable primitives for:

- buttons;
- inputs;
- text areas;
- selects;
- dialogs/drawers;
- cards;
- badges/tags;
- avatars;
- status states;
- privacy indicators;
- empty states;
- skeletons;
- toast/feedback;
- navigation;
- form errors.

The system must support the warm/human visual direction and a secondary dark mode.

## Responsive shells

Implement real shells for:

### Mobile

```text
Home
Discover
+
Needs
Profile
```

### Tablet

Hybrid navigation.

### Desktop

```text
------------------------------------------------
| Sidebar | Main content          | Contextual |
|         |                       | Panel      |
| Home    | Impact Feed           | Community  |
| Needs   |                       | Trends     |
| People  |                       |            |
| Groups  |                       |            |
------------------------------------------------
```

## CI/CD and environments

Create:

- lint command;
- typecheck command;
- unit test command;
- integration test command;
- production build command;
- GitHub Actions workflow;
- preview/staging deployment path;
- environment-variable documentation.

Never allow production secrets in the repository.

## Phase 1 exit criteria

- application boots in dev/staging/production configuration;
- Supabase connection and migrations work;
- RLS is enabled and tested on foundational tables;
- DE/FR/EN shell works;
- responsive application shell works on mobile/tablet/desktop;
- design primitives are reusable;
- secure upload path is proven with a sample private asset;
- audit logging pattern exists;
- CI blocks lint/type/test/build failures;
- the domain vocabulary above is documented and frozen enough for Phase 2.

---

# PHASE 2 — Identity, onboarding, profile & location

**Absorbs original releases:** 3, 4, 9, 30.

## Objective

Create a human identity model that immediately expresses the central philosophy: the same person can need help and offer help.

## Authentication

Implement first:

- email/password;
- Google.

Keep compatibility for:

- magic link;
- Apple later when PWA/mobile adoption justifies it.

Required flows:

- sign up;
- sign in;
- sign out;
- email verification if enabled;
- forgot/reset password;
- session restoration;
- protected routes;
- account-deactivated state.

## Human onboarding

Do **not** lead with “What is your job?”

### Step 1 — What matters to you?

Initial interest areas include:

- Family
- Community
- Education
- Environment
- Integration
- Elderly
- Children
- Faith & Community
- Open Knowledge
- Digital Inclusion
- Health
- Mentoring
- Local Life

### Step 2 — How would you like to contribute?

```text
Give time
Share knowledge
Mentor
Donate things
Organize
Volunteer
Support locally
```

### Step 3 — What kind of help could you use?

This must be represented as a normal part of onboarding, not as a stigmatized secondary role.

## Profile V1

Profile hierarchy:

1. identity/avatar/name;
2. human mission/short description;
3. impact areas;
4. Impact Stories;
5. people who recognized my impact;
6. communities;
7. Impact Ripple;
8. secondary summary metrics.

Example secondary metrics:

```text
12 people helped
4 initiatives
3 replicated actions
```

Do not visually transform these into a popularity scoreboard.

## Location

Location must be voluntary.

Prefer storing:

```text
city
region
country
```

Do **not** require personal street address.

Content such as a Need may reference:

```text
Mainz
Herzberg
Berlin
Remote
```

Location precision should be appropriate to the feature and privacy setting.

## Data implementation

At minimum, profiles must support:

- auth user reference;
- display name;
- bio/mission;
- avatar;
- languages where needed later for matching;
- selected impact/interests;
- contribution preferences;
- help-interest preferences;
- optional city/region/country;
- profile visibility;
- onboarding completion state.

Use relational/join tables for taxonomies that will be queried or matched rather than storing uncontrolled comma-separated strings.

## Phase 2 exit criteria

A new user can:

- create an account;
- complete onboarding in DE/FR/EN;
- explicitly express both “I can contribute” and “I may need help” dimensions;
- optionally set location without sharing an address;
- view/edit a responsive profile;
- sign back in and see persisted state;
- access is correctly protected by RLS and server authorization.

---

# PHASE 3 — Impact Stories, Recognition & confirmation

**Absorbs original releases:** 10, 11, 12, 13.

## Objective

Implement the first core product proof: an action can be documented, safely associated with beneficiaries, and recognized/confirmed by another person.

## Impact Story creation

Required input flow:

### What happened?

Human narrative of the action.

### Who benefited?

Options:

- individual;
- family;
- group;
- organization;
- community;
- unknown/private.

### Additional fields

- impact category;
- location;
- date;
- participants;
- photos;
- optional confirmation request.

Prompt:

> Would you like someone to confirm this impact?

## Privacy levels

Impact Stories must support:

```text
Public
Community only
Connections
Private
Anonymous beneficiary
```

Privacy must be enforced in database policies and server queries, not only by hiding UI.

The design must explicitly account for sensitive situations involving:

- health;
- immigration;
- unemployment;
- family difficulties;
- poverty;
- children.

Beneficiaries must never be exposed without consent.

## Recognition

A person can express:

> Someone helped me.

Recognition can contain a short human statement and evidence dimensions such as:

- Helpfulness
- Reliability
- Kindness
- Knowledge
- Mentoring
- Community spirit

Do **not** implement star ratings such as `4.8 / 5`.

## Confirmation state

Impact Stories can carry trust state:

```text
Self-reported
Community-confirmed
Beneficiary-confirmed
Organization-confirmed
```

Every state transition must have explicit authorization rules and an audit event.

## Implementation rules

- A recognition must reference the relevant user and optionally the related Impact Story/Need/help flow.
- Confirmation cannot be performed by arbitrary unauthorized users.
- Revocation/withdrawal behavior must be defined for consent-sensitive confirmation.
- Anonymous beneficiary mode must never leak beneficiary identity in page HTML, metadata, URLs, analytics, notifications, or public APIs.
- Photo visibility must follow the story’s privacy model.

## Phase 3 exit criteria

- users can create/edit/view Impact Stories;
- all five privacy modes are enforced;
- a beneficiary/community/organization confirmation state can be represented safely;
- Recognition can be created without ratings;
- confirmation events are auditable;
- private/anonymous data cannot be fetched by unauthorized clients;
- core flow is covered by unit/integration/E2E tests.

---

# PHASE 4 — Needs, Help workflow & scoped conversations

**Absorbs original releases:** 14, 15, 28.

## Objective

Complete the second core product pillar and connect it directly to impact creation.

## Need creation

Primary CTA:

# I need help

Required fields:

```text
Category
Location
Language
Urgency
Remote / Local
Individual / Community
```

Privacy:

```text
Public
Community only
Anonymous
```

## Help Offer

Primary action:

# I can help

A response creates a `HelpOffer`.

Required lifecycle:

```text
Need
↓
Help Offer
↓
Accepted
↓
In progress
↓
Resolved
↓
Impact Story
↓
Recognition
```

This lifecycle is a core business workflow and must be represented with explicit state transitions.

## Transition rules

Examples:

- only an eligible user can create a Help Offer;
- Need owner/authorized manager accepts or declines;
- accepted offer can move to in-progress;
- resolution requires an authorized participant;
- resolution can trigger creation/linking of an Impact Story;
- recognition can follow resolution;
- cancellation and withdrawal states must be handled without corrupting history.

## Need conversation

Do **not** build a full social messaging platform yet.

Each Need gets a scoped conversation/thread sufficient to coordinate help.

The data model must support future direct messages, but Phase 4 should implement only what the Need workflow requires.

Later full DM capability must be able to include:

- block;
- report;
- mute;
- attachments;
- abuse protection.

## Privacy

Anonymous Needs must not leak requester identity through:

- thread metadata;
- notification copy;
- page source;
- attachments;
- analytics;
- public activity feed.

## Phase 4 exit criteria

An E2E test proves:

```text
signup
→ create Need
→ another user offers help
→ offer accepted
→ help in progress
→ Need resolved
→ Impact Story created/linked
→ Recognition created
```

The full loop must persist correctly and obey privacy/RLS rules.

---

# PHASE 5 — Feed, Discover, reactions & local discovery

**Absorbs original releases:** 16, 17, 22, 31, 54.

## Objective

Make meaningful activity discoverable without reproducing an engagement-maximizing social feed.

## Event-driven feed architecture

Use domain events such as:

```text
impact.created
need.created
need.resolved
recognition.created
impact.replicated
community.created
```

Build an `activity_feed` projection/read model when helpful rather than duplicating core business logic inside feed records.

## Feed V1 content

The feed may mix:

- Impact Stories;
- Needs;
- Recognitions;
- Community actions;
- Replicated initiatives.

Ranking/relevance should favor:

- local relevance;
- shared interests;
- impact areas;
- communities;
- Needs matching abilities.

Explicitly avoid optimization for:

- rage bait;
- engagement maximization;
- controversy.

## Reactions without a traditional Like model

Supported reactions:

```text
❤️ This helped someone
🌱 This inspired me
🤝 I want to help too
🔁 I replicated this
```

Even the heart must not become a dominant popularity counter.

Reaction semantics should be stored explicitly so later analytics can distinguish inspiration, willingness to help, and replication.

## Discover

Sections:

```text
Needs near you
People creating impact
Ideas worth replicating
Communities near you
Invisible heroes
Impact spreading now
```

## Local discovery

Location support from Phase 2 enables:

```text
Needs near me
Impact near me
Communities near me
Activities near me
```

Avoid pretending to know exact distance if the platform stores only city/region-level location.

## Phase 5 exit criteria

- feed is built from domain activity, not hand-copied feature logic;
- Discover contains the required sections;
- reaction types are not collapsed into generic likes;
- local discovery respects voluntary/coarse location;
- feed ranking has documented non-vanity principles;
- privacy filters prevent private/community-only content from leaking.

---

# PHASE 6 — Communities & Invisible Heroes

**Absorbs original releases:** 18, 19, 23.

## Objective

Shift the product from individual activity toward community-centered impact without introducing follower-centric social mechanics.

## Community types

Support a taxonomy that can represent:

- Local community
- Association
- Parent community
- Cultural community
- Faith community
- Professional civic community
- School
- University
- Municipality

Examples include:

```text
Parents in Herzberg
Cameroonian Families Mainz
Open Data Brandenburg
```

## Community pages

Each Community provides:

```text
About
Members
Needs
Impact Stories
Initiatives
Upcoming activities
Impact
```

Mini impact summary may include:

```text
43 actions
719 people reached
18 replicated initiatives
```

These numbers must remain accompanied by human stories rather than becoming a sterile dashboard.

## Membership model

At minimum plan roles for:

- member;
- moderator/admin.

Later organization-specific admin roles can expand this model.

Membership privacy and approval behavior must be configurable where needed.

## Invisible Heroes

Primary CTA:

# Someone deserves recognition

Flow:

1. identify or invite the person;
2. answer “What did they do?”;
3. person receives an invitation such as “Someone recognized something positive you've done.”;
4. only after consent can the story/profile association become public.

This must work even when the recognized person did not already have an account, without exposing them publicly before consent.

## Phase 6 exit criteria

- users can create/join permitted Community types;
- Community page aggregates required content;
- membership permissions work;
- Invisible Heroes invitation/consent flow works;
- no unconsented public profile/story is created;
- Community metrics remain impact-oriented.

---

# PHASE 7 — Replication, Impact Chain & Ripple

**Absorbs original releases:** 20, 21.

## Objective

Implement the strongest differentiator: the platform should show not only that an action happened, but how it inspired further action.

## Replication

A user can explicitly mark that they replicated an action/initiative.

The replicated action must become its own legitimate action, not merely a reaction counter.

## Impact Chain

Represent relationships such as:

```text
Karl creates initiative A
↓
User B replicates it in Hamburg
↓
User C replicates the Hamburg action
```

Core relationship:

```text
parent_impact_id
child_impact_id
```

Use `impact_relations`/`impact_replications` to preserve lineage.

Example chain:

```text
Karl
  ↓
Hamburg
  ↓
Berlin
  ↓
Munich
```

Prevent invalid cycles in replication lineage.

## Ripple

On an Impact Story show:

# Your Ripple

Example:

```text
1 original action
↓
7 people reached
↓
3 people inspired
↓
4 replicated initiatives
↓
31 additional people reached
```

Possible visual forms:

- branches;
- circles;
- network graph;
- map later.

The visualization must remain usable without a graph database.

## Data integrity

Ripple calculations must distinguish:

- direct beneficiaries;
- inspired users;
- replicated initiatives;
- additional/indirect beneficiaries.

Do not double-count the same entity merely because it appears through multiple feed events.

## Phase 7 exit criteria

- a user can replicate an eligible Impact/Initiative;
- parent-child lineage is stored;
- chains can be traversed safely;
- cycle creation is rejected;
- direct vs indirect reach is calculable;
- Ripple renders on mobile/tablet/desktop;
- replication produces appropriate activity/feed events.

---

# PHASE 8 — Notifications, PWA, sharing & public SEO

**Absorbs original releases:** 8, 29, 38, 39.

## Objective

Make the validated core loop returnable, installable, shareable, and discoverable without adding manipulative engagement mechanics.

## Notifications

Required notification types:

```text
Someone offered help
Your help was accepted
Someone recognized your impact
Your initiative was replicated
Someone joined your community
A relevant Need appeared near you
```

Channels:

```text
in-app
push
email
```

Users must have granular notification preferences.

No notification should expose sensitive/anonymous content on lock screens or email subjects by default.

## PWA

MVP PWA baseline:

- web manifest;
- icons;
- standalone mode;
- custom install prompt;
- offline fallback;
- intelligent caching;
- service worker.

Later/when technically justified:

- push notifications;
- background sync.

Use human copy such as:

> Add this community to your home screen.

Avoid aggressive install popups.

## External sharing

Impact Cards can be shared to:

- WhatsApp;
- LinkedIn;
- Instagram;
- Facebook;
- X.

Cards promote **the action** more than the author.

Example emphasis:

> 18 families received school-registration assistance this month.

Secondary attribution can say:

> initiated by Karl.

Never generate public cards for content that is not shareable under its privacy/consent state.

## SEO

Public pages may include:

```text
/impact/...
/communities/...
/initiatives/...
/cities/...
```

Implement:

- dynamic metadata;
- Schema.org where appropriate;
- OpenGraph;
- sitemap;
- canonical URLs;
- robots configuration.

Private, anonymous-sensitive and community-restricted pages must not become indexable.

## Phase 8 exit criteria

- in-app notification center works;
- preferences are respected;
- PWA is installable and has an offline fallback;
- eligible Impact Cards can be shared;
- private content never receives public OG/SEO payloads;
- public routes have canonical/metadata/sitemap behavior.

---

# PHASE 9 — Trust, moderation, privacy & human reputation

**Absorbs original releases:** 24, 27, 43, 44, plus completion of privacy/GDPR/upload safeguards established in Phase 1.

## Objective

Add human-scale trust and abuse controls without turning trust into a gamified universal score.

## Human Reputation / Trust Signals

Possible evidence-based labels:

```text
Recognized for mentoring
Often helps newcomers
Community builder
Trusted by parents
Frequently shares knowledge
```

Labels must be derived from evidence, not bought badges.

Do not introduce star ratings or a universal leaderboard.

## Anti-abuse

Implement:

```text
rate limiting
report
block
mute
shadow moderation
spam detection
account restrictions
```

“Shadow moderation” must be an internal moderation control, not arbitrary invisible punishment without documented policy/auditability.

## AI moderation

AI may flag risks such as:

- scams;
- fake charities;
- exploitation;
- harassment;
- spam;
- fake impact;
- political manipulation;
- discriminatory content.

Decision model:

```text
AI flag
↓
Human review
```

Serious enforcement decisions require human review.

## Moderation cases

Create/activate `moderation_cases` when needed with:

- reported entity;
- reporter;
- reason/category;
- evidence references;
- status;
- reviewer;
- resolution;
- timestamps;
- audit trail.

## Protection of children

Do not support child accounts in MVP.

Baseline:

```text
16+ / applicable legal age
```

Adults may discuss family activities without publicly profiling children.

Photos involving children require stricter policy and control.

## GDPR/user controls completion

Expose user-facing capability for:

- data export;
- account deletion;
- consent withdrawal;
- privacy settings;
- communication preferences.

Operationally document:

- retention rules;
- subprocessors;
- DPA handling where applicable.

## Phase 9 exit criteria

- report/block/mute/rate-limit flows work;
- moderation cases and audit trail work;
- serious AI flags require human disposition;
- trust signals are evidence-based;
- underage/child-safety rules are documented and enforced;
- user can execute privacy/data-right workflows;
- no universal Impact Score/leaderboard is introduced here.

---

# PHASE 10 — MVP hardening, analytics, closed beta & validation

**Absorbs original releases:** 46, 47, 48, 56, 59, 60, 61, 62.

## Objective

Stop adding breadth long enough to prove that the core human behavior actually occurs.

## Privacy-respectful analytics

Track product events such as:

```text
signup_completed
impact_created
need_created
help_offered
need_resolved
recognition_created
impact_replicated
community_joined
```

Do not start with massive advertising tracking.

## North Star metrics

Candidate top metric:

# Resolved Needs

Broader metric:

# Meaningful Impact Actions

An action can qualify when, for example:

```text
Impact published
+
beneficiary confirmation
```

or

```text
Need resolved
+
help confirmed
```

or

```text
initiative replicated
```

## Healthy growth loop

Desired loop:

```text
Someone receives help
↓
Recognizes helper
↓
Helper receives recognition
↓
Story shared
↓
Someone discovers platform
↓
New person joins
↓
New impact
```

Avoid optimizing for:

```text
viral post
↓
followers
↓
more viral content
```

## Testing

### Unit tests

At minimum:

- permissions;
- matching logic where already deterministic;
- impact calculations;
- validation.

### Integration tests

Supabase/database/service integration.

### E2E

Playwright for critical flows:

```text
signup
create need
offer help
resolve need
create recognition
replicate impact
```

Also add regression coverage for privacy boundaries and unauthorized access.

## Public MVP feature set

The launchable MVP contains:

- Auth
- Onboarding
- Profiles
- Impact Stories
- Recognition
- Needs
- Help Offers
- Communities
- Basic feed
- Replication
- Impact Ripple
- Search / Discover
- Notifications
- PWA
- DE / FR / EN
- Moderation

Do not expand the MVP simply because later phases are already planned.

## Closed Beta

Start with approximately:

```text
30–50 people
```

Prefer one real pre-existing community, for example:

- parents;
- diaspora;
- local community;
- association.

The product depends on real human relationships; density matters more than vanity signup volume.

## Beta questions

Do **not** primarily ask:

> Do you like the app?

Validate behavior:

- Do people actually publish Needs?
- Does another person actually offer help?
- Does the Need get resolved?
- Does the beneficiary leave Recognition?
- Does anyone replicate an initiative?
- Do users return without artificial notifications?

## MVP success criteria

Strong validation signals include:

```text
30%+ users perform one impact interaction
20%+ needs receive at least one offer
meaningful percentage of completed help
recognitions occur organically
some initiatives get replicated
```

Qualitative behavior remains important; do not treat these percentages as sufficient in isolation.

## Phase 10 exit gate

Do not proceed as if product-market fit exists merely because the software works.

Proceed to heavy AI/organization expansion only when the beta shows meaningful evidence that the central cycle works:

```text
Need → Help → Impact → Recognition → Ripple
```

---

# PHASE 11 — AI Impact Assistant & AI matching

**Absorbs original releases:** 25, 26.

## Objective

Use AI only after the core product works without AI. AI assists users; it does not redefine truth or publish on their behalf.

## AI Impact Assistant

Example user input:

> J'ai aidé une famille camerounaise arrivée récemment en Allemagne à inscrire leur enfant à l'école.

AI may suggest:

```text
Impact type:
Integration

Secondary category:
Education

Beneficiary:
Family

Activity:
Administrative guidance
```

The user always reviews/edits/confirms before publication.

## Assistant responsibilities

AI may help with:

- structuring free text;
- suggesting category;
- suggesting secondary category;
- suggesting beneficiary type;
- suggesting activity type;
- improving clarity while preserving meaning.

AI must not:

- invent beneficiaries;
- invent outcomes;
- change privacy state;
- auto-confirm impact;
- fabricate Recognition;
- publish without user confirmation.

## AI Matching

Target capability:

```text
Need ↔ person
```

Example Need:

> Someone needs help with Ausbildung applications.

Relevant signals might include:

```text
speaks French
speaks German
knows German administration
previously helped with applications
```

Recommendation copy:

> You may be able to help.

Do not expose all private internal signals used by the matcher.

## Matching safeguards

- use only data legally/permissibly available for matching;
- allow users to control relevant preference/availability signals;
- avoid inferring sensitive traits unnecessarily;
- do not automatically contact a person;
- provide dismiss/not-interested controls;
- measure whether matches lead to accepted, completed help rather than clicks.

## Phase 11 exit criteria

- AI suggestions are editable and require confirmation;
- no unsupported impact facts are silently generated;
- Need↔person recommendations work with privacy-safe signals;
- matching can be disabled or preferences adjusted;
- AI failures degrade to normal manual product flows.

---

# -> skip/deferr for now
# PHASE 12 — Organizations, municipalities & civic micro-actions -> skip/deferr for now

**Absorbs original releases:** 32, 33, 34.

## Objective

Extend the proven person/community model to public-sector and institutional use without changing the free human core.

## Municipality mode

A city can become a verified organization.

Example:

```text
City of Herzberg
```

It may publish:

# Community Needs

Example:

> 2 volunteers needed to help seniors with smartphones.

## Civic micro-actions

Support intentionally small action durations such as:

```text
30 minutes
1 hour
2 hours
```

Examples:

- Help digitize local historical records
- Teach basic smartphone skills
- Participate in park cleanup
- Help translate city information
- Check accessibility information

This is a key GovTech/social-tech capability.

## Organization dashboard

Dashboard modes can include:

```text
Municipality Dashboard
Association Dashboard
University Dashboard
```

Impact metrics:

```text
Needs solved
Volunteers active
People reached
Volunteer hours
Initiatives
Replication
Impact categories
```

These metrics must link back to explainable underlying activity and respect privacy.

## Verification

Organization verification must be:

- explicit;
- auditable;
- revocable;
- role-based.

Use `organizations` and `organization_members`.

Support multiple administrators later without sharing one account.

## Phase 12 exit criteria

- verified organization model exists;
- municipality can publish a Community Need;
- civic micro-action duration is represented;
- organization roles/permissions work;
- dashboard aggregates the required impact measures;
- individual user functionality remains free and intact.

---

# PHASE 13 — Impact Graph, Impact Footprint & Year of Impact 

**Absorbs original releases:** 35, 36, 37.

## Objective

Turn accumulated trustworthy activity into meaningful longitudinal understanding without producing a single gamifiable status number.

## Impact Graph

Conceptual structure:

```text
Person
↓
Action
↓
Beneficiary
↓
Community
↓
Replication
↓
New Action
↓
New Beneficiary
```

PostgreSQL is sufficient for a long time.

Do **not** adopt Neo4j merely because the product uses graph-shaped concepts. Move only if measured query/scale needs justify it.

## Impact Footprint

Avoid:

```text
Impact Score: 8,473
```

Prefer a multidimensional:

# Impact Footprint

Dimensions can include:

```text
Direct impact
Community contribution
Replication
Consistency
Recognition
```

No universal ranking.

## Your Year of Impact

Annual shareable summary, e.g.:

# Your 2027 Impact

Possible content:

```text
23 people directly helped
6 people recognized your contribution
4 initiatives inspired by your actions
38 people reached indirectly
3 communities involved
```

And especially:

# Your most meaningful stories

Year summaries must obey the original privacy/consent state of included stories.

## Phase 13 exit criteria

- graph traversal can answer core lineage questions with PostgreSQL;
- footprint is multidimensional rather than a universal score;
- no leaderboard exists;
- annual impact summary can be generated from trustworthy data;
- direct/indirect impact is not double-counted;
- private stories are excluded from external share artifacts unless explicitly allowed.

---

# -> skip/deferr for now
# PHASE 14 — Business model, SaaS organizations & Open Impact Data -> skip/deferr for now

**Absorbs original releases:** 49, 50, 51, 52.

## Objective

Monetize institutional value while keeping the ability for individuals to help and receive help free.

## B2C

Individuals remain:

```text
Free
```

Possible later option:

```text
Supporter subscription
```

A supporter subscription must not limit or unlock the fundamental ability to help.

## B2B / B2G

Primary monetization paths:

### Associations
Impact dashboard.

### Companies
Corporate volunteering.

### Universities
Student civic engagement.

### Municipalities
Citizen engagement.

### Foundations
Program impact tracking.

## SaaS organization tiers/concepts

Examples:

```text
Community
Organization Pro
Municipality
Enterprise
```

Premium capabilities may include:

```text
advanced analytics
custom reports
impact exports
API
verified organization
multiple administrators
custom branding
SSO
```

Individual users remain free.

## Open Data

Aggregated data can provide public value such as:

```text
Most common community needs
Volunteer activity
Local participation
Impact categories
Needs solved by area
```

Only expose it as:

```text
aggregated
anonymous
privacy-preserving
```

## Open Impact Data API

Potential endpoint family:

```text
/api/public/impact
```

Use cases for cities/researchers:

```text
community needs
citizen engagement
impact trends
```

Never expose people through the public API.

The strategic concept remains:

# Open Civic Impact Data

## Privacy threshold rules

Before publishing open aggregates:

- define minimum aggregation thresholds;
- suppress small cohorts where re-identification is plausible;
- exclude private/community-only content;
- document metric semantics;
- version the API;
- rate-limit public endpoints;
- separate public aggregate DTOs from internal database records.

## Phase 14 exit criteria

- institutional plans/entitlements can be represented;
- individual core capabilities stay free;
- organization billing/entitlement boundaries do not leak into personal help flows;
- aggregated open-data views are privacy-preserving;
- public API exposes aggregates only;
- API documentation defines metric meaning and versioning.

---

# -> skip/deferr for now
# PHASE 15 — Public expansion & native mobile if justified -> skip/deferr for now

**Absorbs original releases:** 63, 64, 65.

## Objective

Scale density and repeatability after the core behavior has been validated, then decide whether native mobile is actually warranted.

## Local public launch

Do not begin with an abstract target such as:

> Germany.

Choose one dense launch zone, for example:

```text
Mainz
```

or:

```text
Herzberg
```

or one strong cultural/community network.

Local density is more valuable than a large but disconnected global user count.

## City expansion model

Repeatable model:

```text
City A
↓
Community leaders
↓
Needs
↓
Impact
↓
Local stories
↓
City B
```

For each expansion, measure:

- active local communities;
- Needs created;
- Help Offers;
- resolution rate;
- Recognitions;
- replications;
- returning participants;
- community leaders able to seed the next locality.

## Native mobile decision

Do **not** build React Native first.

PWA remains the first mobile delivery.

If usage proves native capabilities are needed:

```text
Expo / React Native
```

Reuse the Supabase backend.

The decision should be driven by demonstrated needs such as push reliability, native media/device capabilities, app-store distribution, retention or UX constraints—not by a desire to “have an app.”

## Phase 15 exit criteria

- one local launch model is reproducible;
- expansion playbook is documented;
- City B is entered through community density rather than indiscriminate acquisition;
- native-app decision is based on measured product need;
- if approved, Expo/React Native shares the existing Supabase backend and product rules.

---

# Explicit MVP exclusions — preserved, not deleted

The following ideas are intentionally **not part of the initial MVP**, even though they remain in the complete roadmap where applicable:

```text
complex AI
full messaging platform
native apps
organization billing
municipality dashboards
advanced graph database
public API
complex gamification
Impact Score
leaderboards
crypto/token system
advertising
```

Reason: none of them should consume months before proving the essential question:

> **Do humans want to document, recognize and transmit the positive impact they create?**

Specific treatment in this 15-phase roadmap:

- complex AI → Phase 11, only after MVP validation;
- full messaging → only scoped Need conversations in Phase 4; full DM remains future;
- native app → Phase 15, only if justified;
- organization billing → Phase 14;
- municipality dashboards → Phase 12;
- advanced graph database → explicitly avoided in Phase 13 until justified;
- public API → Phase 14;
- complex gamification → not recommended;
- Impact Score → explicitly replaced by multidimensional Impact Footprint;
- leaderboards → not recommended;
- crypto/token system → not planned;
- advertising → not planned.

---

# Phase dependency map

```text
1 Foundation
  ↓
2 Identity / Onboarding / Profile
  ↓
3 Impact / Recognition
  ↓
4 Needs / Help
  ↓
5 Feed / Discover
  ↓
6 Communities
  ↓
7 Replication / Chain / Ripple
  ↓
8 Notifications / PWA / Sharing / SEO
  ↓
9 Trust / Moderation / Privacy
  ↓
10 MVP / Beta / Validation
  ↓
11 AI
  ↓
12 Organizations / Municipality
  ↓
13 Impact Graph / Footprint
  ↓
14 Monetization / Open Data / API
  ↓
15 Expansion / Native Mobile
```

Cross-cutting security, RLS, validation, i18n, auditability, CI/CD and GDPR architecture begin in **Phase 1** and remain active in every later phase.

---

# Milestone gates

## Gate A — Core human loop implemented

After Phase 4:

```text
Need
→ Help Offer
→ Accepted
→ In progress
→ Resolved
→ Impact Story
→ Recognition
```

Do not proceed while this flow is fragile.

## Gate B — Impact can spread

After Phase 7:

```text
Impact
→ discovery
→ replication
→ Impact Chain
→ Ripple
```

## Gate C — MVP ready for real humans

After Phase 9:

- safe;
- private by design;
- installable;
- discoverable;
- moderated;
- notification-capable.

## Gate D — Product behavior validated

After Phase 10:

The team has evidence that users genuinely:

- publish Needs;
- offer help;
- complete help;
- recognize impact;
- replicate actions;
- return.

## Gate E — Institutional scale

Phases 11–14 may deepen the product only after Gate D gives enough evidence that the core loop deserves scaling.

---

# Implementation order inside each phase

For every phase use this sequence:

1. Freeze acceptance criteria.
2. Define/adjust schema.
3. Write migrations.
4. Write RLS policies.
5. Add server/domain logic.
6. Add validation.
7. Add UI.
8. Add DE/FR/EN copy.
9. Add analytics event(s).
10. Add unit tests.
11. Add integration tests.
12. Add/extend Playwright critical flow.
13. Verify responsive behavior.
14. Verify privacy/security edge cases.
15. Deploy to staging.
16. Pass phase exit gate.
17. Merge/release.

No phase is “done” because screens merely render.

---

# Original release preservation matrix

Every original release from 0 through 65 is mapped below. This is the traceability check proving that consolidation did not remove a release.

| Original release | Original title | New implementation phase |
|---:|---|---:|
| 0 | Product foundation | 1 — Product, architecture & engineering foundation |
| 1 | Architecture technique | 1 — Product, architecture & engineering foundation |
| 2 | Supabase foundation | 1 — Product, architecture & engineering foundation |
| 3 | Authentication | 2 — Identity, onboarding, profile & location |
| 4 | Onboarding humain | 2 — Identity, onboarding, profile & location |
| 5 | Internationalisation dès le départ | 1 — Product, architecture & engineering foundation |
| 6 | Design system | 1 — Product, architecture & engineering foundation |
| 7 | Responsive architecture | 1 — Product, architecture & engineering foundation |
| 8 | PWA | 8 — Notifications, PWA, sharing & public SEO |
| 9 | Profile V1 | 2 — Identity, onboarding, profile & location |
| 10 | Impact Story | 3 — Impact Stories, Recognition & confirmation |
| 11 | Privacy des Impact Stories | 3 — Impact Stories, Recognition & confirmation |
| 12 | Recognition | 3 — Impact Stories, Recognition & confirmation |
| 13 | Beneficiary confirmation | 3 — Impact Stories, Recognition & confirmation |
| 14 | Needs | 4 — Needs, Help workflow & scoped conversations |
| 15 | I can help | 4 — Needs, Help workflow & scoped conversations |
| 16 | Feed V1 | 5 — Feed, Discover, reactions & local discovery |
| 17 | Reactions sans Like | 5 — Feed, Discover, reactions & local discovery |
| 18 | Communities | 6 — Communities & Invisible Heroes |
| 19 | Community pages | 6 — Communities & Invisible Heroes |
| 20 | Impact Chain | 7 — Replication, Impact Chain & Ripple |
| 21 | Ripple visualization | 7 — Replication, Impact Chain & Ripple |
| 22 | Discover | 5 — Feed, Discover, reactions & local discovery |
| 23 | Invisible Heroes | 6 — Communities & Invisible Heroes |
| 24 | Human Reputation | 9 — Trust, moderation, privacy & human reputation |
| 25 | AI Impact Assistant | 11 — AI Impact Assistant & AI matching |
| 26 | AI Matching | 11 — AI Impact Assistant & AI matching |
| 27 | AI moderation | 9 — Trust, moderation, privacy & human reputation |
| 28 | Messaging | 4 — Needs, Help workflow & scoped conversations |
| 29 | Notifications | 8 — Notifications, PWA, sharing & public SEO |
| 30 | Location | 2 — Identity, onboarding, profile & location |
| 31 | Local discovery | 5 — Feed, Discover, reactions & local discovery |
| 32 | Municipality mode | 12 — Organizations, municipalities & civic micro-actions |
| 33 | Civic micro-actions | 12 — Organizations, municipalities & civic micro-actions |
| 34 | Organisation dashboard | 12 — Organizations, municipalities & civic micro-actions |
| 35 | Impact Graph | 13 — Impact Graph, Impact Footprint & Year of Impact |
| 36 | Impact Score | 13 — Impact Graph, Impact Footprint & Year of Impact |
| 37 | Your Year of Impact | 13 — Impact Graph, Impact Footprint & Year of Impact |
| 38 | Sharing externe | 8 — Notifications, PWA, sharing & public SEO |
| 39 | SEO | 8 — Notifications, PWA, sharing & public SEO |
| 40 | Security | 1 — Product, architecture & engineering foundation |
| 41 | Validation | 1 — Product, architecture & engineering foundation |
| 42 | Upload security | 1 — Product, architecture & engineering foundation |
| 43 | Anti-abuse | 9 — Trust, moderation, privacy & human reputation |
| 44 | Protection des enfants | 9 — Trust, moderation, privacy & human reputation |
| 45 | GDPR | 1 — Product, architecture & engineering foundation |
| 46 | Analytics respectueuses | 10 — MVP hardening, analytics, closed beta & validation |
| 47 | North Star Metrics | 10 — MVP hardening, analytics, closed beta & validation |
| 48 | Growth loop | 10 — MVP hardening, analytics, closed beta & validation |
| 49 | Business model | 14 — Business model, SaaS organizations & Open Impact Data |
| 50 | SaaS Organizations | 14 — Business model, SaaS organizations & Open Impact Data |
| 51 | Open Data | 14 — Business model, SaaS organizations & Open Impact Data |
| 52 | Open Impact Data API | 14 — Business model, SaaS organizations & Open Impact Data |
| 53 | Architecture DB initiale | 1 — Product, architecture & engineering foundation |
| 54 | Feed architecture | 5 — Feed, Discover, reactions & local discovery |
| 55 | Audit trail | 1 — Product, architecture & engineering foundation |
| 56 | Testing | 10 — MVP hardening, analytics, closed beta & validation |
| 57 | CI/CD | 1 — Product, architecture & engineering foundation |
| 58 | Environments | 1 — Product, architecture & engineering foundation |
| 59 | Launch MVP | 10 — MVP hardening, analytics, closed beta & validation |
| 60 | Beta fermée | 10 — MVP hardening, analytics, closed beta & validation |
| 61 | Les questions à valider pendant la bêta | 10 — MVP hardening, analytics, closed beta & validation |
| 62 | MVP success criteria | 10 — MVP hardening, analytics, closed beta & validation |
| 63 | Phase publique locale | 15 — Public expansion & native mobile if justified |
| 64 | City expansion model | 15 — Public expansion & native mobile if justified |
| 65 | Future native application | 15 — Public expansion & native mobile if justified |


---

# Final implementation target

The platform must ultimately be able to show not merely profiles, posts or volunteer tasks, but:

```text
who needed help
who helped
what changed
who recognized it
what was replicated
how the effect spread
which communities were involved
what institutions enabled it
what aggregate civic patterns emerged
```

If **Impact Chain**, **Impact Graph**, **Needs**, **Recognitions** and **Replication** are implemented correctly, the product becomes more than a social network. It becomes infrastructure for showing **how mutual help circulates through a society**.

That remains the architectural and product constraint against which every implementation decision should be judged.

---

# Preservation appendix — exact original requirements regrouped into the 15 phases

This appendix intentionally retains the original source wording for every numbered release. It exists so implementation teams can verify that no example, constraint, deferred idea, or product nuance was lost when the roadmap was consolidated. The implementation sections above are normative for execution; the preserved source below is the complete requirement reference.

## Original product vision and introduction

Karl, je garderais **toutes les idées retenues telles quelles** et je structurerais le développement de manière à éviter un piège fréquent : essayer de construire immédiatement un réseau social complet. Le produit doit d'abord prouver que le cycle **Need → Help → Impact → Recognition → Ripple** fonctionne réellement.

Je te propose donc une roadmap complète allant de l'architecture jusqu'à une plateforme capable ensuite d'accueillir associations, villes, universités et organisations.

# Vision produit à conserver pendant tout le développement

La plateforme repose sur cette boucle centrale :

**I need help**
→ **Someone helps**
→ **Impact happens**
→ **Beneficiary recognizes it**
→ **Others discover it**
→ **Someone replicates it**
→ **Impact spreads**

Et les métriques principales ne seront jamais :

- nombre de followers ;
- nombre de likes ;
- popularité brute.

Mais plutôt :

- besoins résolus ;
- personnes directement aidées ;
- reconnaissances reçues ;
- initiatives réalisées ;
- initiatives reproduites ;
- personnes indirectement touchées ;
- communautés impliquées ;
- Impact Chains générées.

Le principe produit reste :

> **Make impact visible.**

---

## Consolidated Phase 1 — Product, architecture & engineering foundation

**Original releases preserved here:** 0, 1, 2, 5, 6, 7, 40, 41, 42, 45, 53, 55, 57, 58

# PHASE 0 — Product foundation

## Objectif

Avant de coder, fixer les règles du produit pour éviter que l'application ne dérive vers LinkedIn, Facebook ou une plateforme de bénévolat classique.

### Définir les concepts principaux

Les entités métier fondamentales seront :

```
User
Profile
ImpactStory
Recognition
Need
HelpOffer
Community
ImpactChain
```

Et plus tard :

```
Organization
Initiative
Event
Challenge
Municipality
ImpactMetric
ModerationCase
TrustSignal
```

---

# PHASE 1 — Architecture technique

Je partirais sur une architecture très proche de ce que tu utilises déjà sur tes projets modernes.

## Frontend

### Next.js

Avec :

- TypeScript
- React
- App Router
- Server Components quand cela apporte réellement quelque chose
- Server Actions / API Routes selon les besoins

Structure approximative :

```
src/
├── app/
│
├── components/
│   ├── ui/
│   ├── profile/
│   ├── impact/
│   ├── needs/
│   ├── communities/
│   ├── recognition/
│   └── ripple/
│
├── features/
│   ├── auth/
│   ├── profiles/
│   ├── impact/
│   ├── needs/
│   ├── help/
│   ├── communities/
│   └── moderation/
│
├── lib/
│   ├── supabase/
│   ├── permissions/
│   ├── validation/
│   ├── analytics/
│   └── i18n/
│
├── hooks/
├── types/
└── locales/
```

---

# PHASE 2 — Supabase foundation

Supabase devient le backend principal.

Utiliser :

- PostgreSQL
- Supabase Auth
- Storage
- Realtime uniquement lorsque nécessaire
- Row Level Security
- Edge Functions pour certains traitements
- éventuellement Cron plus tard

Pas de Docker nécessaire.

---

# PHASE 5 — Internationalisation dès le départ

Très important.

Je construirais immédiatement l'application en :

```
DE
FR
EN
```

Pas seulement l'interface.

Les catégories aussi doivent utiliser des clés :

```
{
  "impact.categories.education": "...",
  "impact.categories.community": "...",
  "impact.categories.integration": "..."
}
```

Ainsi aucune traduction métier n'est hardcodée.

---

# PHASE 6 — Design system

L'identité doit être différente du SaaS corporate.

Direction :

**warm + human + minimal + modern**

Je verrais :

- cartes légèrement arrondies ;
- beaucoup d'espace ;
- photographie humaine ;
- illustrations douces ;
- micro-animations ;
- typographie moderne ;
- gradients extrêmement subtils ;
- couleurs naturelles ;
- interface lumineuse ;
- dark mode secondaire.

Pas :

- dashboard bancaire ;
- milliers de statistiques ;
- cartes froides ;
- interface LinkedIn.

---

# PHASE 7 — Responsive architecture

Comme pour Kinavela :

**mobile-first ≠ mobile-only.**

Il faut trois véritables expériences.

### Mobile

Navigation basse :

```
Home
Discover
+
Needs
Profile
```

### Tablet

Navigation hybride.

### Desktop

Sidebar + content central + contextual panel.

Par exemple :

```
----------------------------------------------
| Sidebar | Main content        | Contextual |
|         |                     | Panel      |
| Home    | Impact Feed         | Community  |
| Needs   |                     | Trends     |
| People  |                     |            |
| Groups  |                     |            |
----------------------------------------------
```

Le desktop ne doit jamais ressembler à un téléphone agrandi.

---

# PHASE 40 — Security

Dès le jour 1 :

### Supabase RLS

Aucune table utilisateur sensible ne doit dépendre uniquement du frontend.

Utiliser :

```
RLS
```

pour :

- profiles ;
- private stories ;
- messages ;
- notifications ;
- communities ;
- memberships ;
- moderation.

---

# PHASE 41 — Validation

Avec par exemple :

```
Zod
```

Client + serveur.

Ne jamais faire confiance aux données venant du navigateur.

---

# PHASE 42 — Upload security

Pour photos :

```
allowed MIME types

max file size

random filenames

storage policies
```

Plus tard :

- malware scanning ;
- image moderation.

---

# PHASE 45 — GDPR

Vu que le marché initial pourrait être européen :

prévoir dès l'architecture :

```
export my data

delete my account

withdraw consent

privacy settings

communication preferences
```

Plus :

```
Data Processing Agreements

subprocessors list

retention policies
```

---

# PHASE 53 — Architecture DB initiale

Je partirais approximativement sur :

```
profiles

impact_categories

impacts

impact_beneficiaries

recognitions

needs

help_offers

communities

community_members

impact_reactions

impact_replications

impact_relations

notifications

reports
```

Puis plus tard :

```
organizations

organization_members

initiatives

events

impact_metrics

moderation_cases

trust_signals
```

---

# PHASE 55 — Audit trail

Pour une application basée sur la confiance :

je créerais tôt une table :

```
audit_logs
```

pour certains événements :

```
impact confirmation

community moderation

need resolution

organization verification
```

---

# PHASE 57 — CI/CD

GitHub Actions.

Par exemple :

```
push
↓
lint
↓
typecheck
↓
tests
↓
build
```

Puis preview deployment.

Et seulement ensuite production.

---

# PHASE 58 — Environments

Minimum :

```
development

staging

production
```

Avec Supabase séparé idéalement pour production.

---

## Consolidated Phase 2 — Identity, onboarding, profile & location

**Original releases preserved here:** 3, 4, 9, 30

# PHASE 3 — Authentication

Commencer simplement.

Options :

- email + password ;
- magic link ;
- Google ;
- Apple éventuellement.

Je recommanderais dès le début :

```
email/password
Google
```

Puis Apple lorsque l'application mobile/PWA commence à prendre.

---

# PHASE 4 — Onboarding humain

L'onboarding ne commence surtout pas par :

> What is your job?

Il commence par :

# What matters to you?

Exemple :

- Family
- Community
- Education
- Environment
- Integration
- Elderly
- Children
- Faith & Community
- Open Knowledge
- Digital Inclusion
- Health
- Mentoring
- Local Life

Ensuite :

# How would you like to contribute?

```
Give time
Share knowledge
Mentor
Donate things
Organize
Volunteer
Support locally
```

Puis :

# What kind of help could you use?

Cela permet immédiatement d'éviter la séparation artificielle entre :

```
Helper
```

et

```
Person needing help
```

La même personne peut être les deux.

---

# PHASE 9 — Profile V1

Le profil doit immédiatement montrer la philosophie du produit.

Exemple :

```
Karl

Helping communities use technology
and data to make everyday life better.
```

Puis :

```
Impact areas
```

Et ensuite :

```
Impact Stories

People who recognized my impact

Communities

Impact Ripple
```

Les chiffres peuvent apparaître mais secondairement :

```
12 people helped
4 initiatives
3 replicated actions
```

---

# PHASE 30 — Location

La localisation doit être volontaire.

On stocke idéalement :

```
city
region
country
```

et pas l'adresse personnelle.

Une Need peut indiquer :

```
Mainz
Herzberg
Berlin
Remote
```

---

## Consolidated Phase 3 — Impact Stories, Recognition & confirmation

**Original releases preserved here:** 10, 11, 12, 13

# PHASE 10 — Impact Story

C'est probablement la fonctionnalité la plus importante du MVP.

Création :

```
What happened?
```

Puis :

```
Who benefited?
```

Options :

- individual ;
- family ;
- group ;
- organization ;
- community ;
- unknown/private.

Ensuite :

```
Impact category
Location
Date
Participants
Photos
```

Puis :

```
Would you like someone to confirm this impact?
```

---

# PHASE 11 — Privacy des Impact Stories

Il faut prévoir plusieurs niveaux.

```
Public
Community only
Connections
Private
Anonymous beneficiary
```

Parce qu'une histoire d'aide peut concerner :

- santé ;
- immigration ;
- chômage ;
- difficultés familiales ;
- pauvreté ;
- enfants.

Les bénéficiaires ne doivent jamais être exposés sans consentement.

---

# PHASE 12 — Recognition

Très important.

Une personne peut recevoir :

> Someone helped me.

Elle peut alors créer une reconnaissance :

```
Karl helped me understand
the German school registration process.
```

Elle peut associer :

```
Helpfulness
Reliability
Kindness
Knowledge
Mentoring
Community spirit
```

Mais pas de note :

```
4.8 / 5
```

Je l'éviterais.

---

# PHASE 13 — Beneficiary confirmation

Une Impact Story peut avoir :

```
Self-reported
Community-confirmed
Beneficiary-confirmed
Organization-confirmed
```

Cela devient une première couche du futur système de confiance.

---

## Consolidated Phase 4 — Needs, Help workflow & scoped conversations

**Original releases preserved here:** 14, 15, 28

# PHASE 14 — Needs

Ensuite arrive le deuxième pilier.

Créer :

# I need help

Exemple :

```
Need help understanding Kita registration
```

Informations :

```
Category
Location
Language
Urgency
Remote / Local
Individual / Community
```

Privacy :

```
Public
Community only
Anonymous
```

---

# PHASE 15 — I can help

Un utilisateur peut répondre :

```
I can help
```

Cela crée :

```
HelpOffer
```

Cycle :

```
Need
↓
Help Offer
↓
Accepted
↓
In progress
↓
Resolved
↓
Impact Story
↓
Recognition
```

Et ce workflow est extrêmement important.

---

# PHASE 28 — Messaging

Je ne mettrais pas une messagerie complète au tout début.

D'abord :

```
Need conversation
```

Chaque Need possède un thread.

Plus tard :

```
Direct Messages
```

Avec :

- block ;
- report ;
- mute ;
- attachments ;
- abuse protection.

---

## Consolidated Phase 5 — Feed, Discover, reactions & local discovery

**Original releases preserved here:** 16, 17, 22, 31, 54

# PHASE 16 — Feed V1

Je ne construirais surtout pas un feed purement chronologique.

Le feed mélange :

```
Impact Stories
Needs
Recognitions
Community actions
Replicated initiatives
```

Mais l'algorithme privilégie :

```
local relevance
shared interests
impact areas
communities
needs matching abilities
```

Pas :

```
rage bait
engagement maximization
controversy
```

---

# PHASE 17 — Reactions sans Like

On supprime le Like traditionnel.

Réactions :

```
❤️ This helped someone

🌱 This inspired me

🤝 I want to help too

🔁 I replicated this
```

Mais même le cœur ❤️ ne devrait pas être présenté comme un compteur de popularité central.

---

# PHASE 22 — Discover

La page Discover serait beaucoup plus intéressante qu'une recherche classique.

Sections :

```
Needs near you

People creating impact

Ideas worth replicating

Communities near you

Invisible heroes

Impact spreading now
```

---

# PHASE 31 — Local discovery

Cela permet :

```
Needs near me

Impact near me

Communities near me

Activities near me
```

Cette dimension locale peut devenir l'un des moteurs de croissance les plus importants.

---

# PHASE 54 — Feed architecture

Le Feed devrait reposer sur des événements.

Exemple :

```
impact.created

need.created

need.resolved

recognition.created

impact.replicated

community.created
```

On peut ensuite construire :

```
activity_feed
```

sans dupliquer toute la logique.

---

## Consolidated Phase 6 — Communities & Invisible Heroes

**Original releases preserved here:** 18, 19, 23

# PHASE 18 — Communities

On introduit ensuite :

```
Community
```

Types :

```
Local community
Association
Parent community
Cultural community
Faith community
Professional civic community
School
University
Municipality
```

Exemples :

```
Parents in Herzberg

Cameroonian Families Mainz

Open Data Brandenburg
```

---

# PHASE 19 — Community pages

Chaque communauté possède :

```
About
Members
Needs
Impact Stories
Initiatives
Upcoming activities
Impact
```

Avec un mini dashboard :

```
43 actions

719 people reached

18 replicated initiatives
```

Mais toujours accompagné d'histoires humaines.

---

# PHASE 23 — Invisible Heroes

Cette fonctionnalité peut devenir très forte.

CTA :

# Someone deserves recognition

Puis :

```
Who?
```

et :

```
What did they do?
```

La personne reçoit ensuite une invitation :

> Someone recognized something positive you've done.

Après consentement :

l'histoire peut apparaître.

---

## Consolidated Phase 7 — Replication, Impact Chain & Ripple

**Original releases preserved here:** 20, 21

# PHASE 20 — Impact Chain

C'est probablement la fonctionnalité différenciante majeure.

Supposons :

```
Karl creates initiative A
```

Puis :

```
User B replicates it in Hamburg
```

Puis :

```
User C replicates the Hamburg action
```

Créer :

```
impact_chain
```

Relation :

```
parent_impact_id
child_impact_id
```

Cela permet :

```
Karl
  ↓
Hamburg
  ↓
Berlin
  ↓
Munich
```

---

# PHASE 21 — Ripple visualization

Sur une Impact Story :

```
Your Ripple
```

Exemple :

```
1 original action
↓
7 people reached
↓
3 people inspired
↓
4 replicated initiatives
↓
31 additional people reached
```

Visuellement, on peut avoir :

- branches ;
- circles ;
- network graph ;
- éventuellement map plus tard.

---

## Consolidated Phase 8 — Notifications, PWA, sharing & public SEO

**Original releases preserved here:** 8, 29, 38, 39

# PHASE 8 — PWA

Dès le MVP :

- manifest ;
- icons ;
- standalone mode ;
- install prompt personnalisé ;
- offline fallback ;
- caching intelligent ;
- service worker.

Plus tard :

- push notifications ;
- background sync.

Au lieu d'un popup agressif :

> Add this community to your home screen.

---

# PHASE 29 — Notifications

Types :

```
Someone offered help

Your help was accepted

Someone recognized your impact

Your initiative was replicated

Someone joined your community

A relevant Need appeared near you
```

Canaux :

```
in-app
push
email
```

Chaque utilisateur doit pouvoir gérer précisément ses notifications.

---

# PHASE 38 — Sharing externe

Les Impact Cards peuvent être partagées sur :

- WhatsApp ;
- LinkedIn ;
- Instagram ;
- Facebook ;
- X.

Mais les cards sont conçues pour promouvoir :

**l'action**

plus que :

**l'auteur.**

Exemple :

> 18 families received school-registration assistance this month.

Et petit :

> initiated by Karl.

---

# PHASE 39 — SEO

Les pages publiques doivent être indexables.

Exemple :

```
/impact/...
/communities/...
/initiatives/...
/cities/...
```

Metadata dynamique.

Schema.org lorsqu'approprié.

OpenGraph optimisé.

Sitemap.

Canonical URLs.

Robots configuration.

---

## Consolidated Phase 9 — Trust, moderation, privacy & human reputation

**Original releases preserved here:** 24, 27, 43, 44

# PHASE 24 — Human Reputation

Une fois suffisamment d'interactions disponibles :

```
Trust Signals
```

Exemple :

```
Recognized for mentoring

Often helps newcomers

Community builder

Trusted by parents

Frequently shares knowledge
```

Mais ces labels doivent être construits à partir de preuves.

Pas des badges achetés.

---

# PHASE 27 — AI moderation

Important pour éviter :

- scams ;
- fake charities ;
- exploitation ;
- harassment ;
- spam ;
- fake impact ;
- political manipulation ;
- discriminatory content.

Mais :

```
AI flag
↓
Human review
```

pour les décisions sérieuses.

---

# PHASE 43 — Anti-abuse

Prévoir :

```
rate limiting

report

block

mute

shadow moderation

spam detection

account restrictions
```

---

# PHASE 44 — Protection des enfants

Puisque des communautés familiales pourraient utiliser la plateforme :

Je déconseille les comptes enfants au MVP.

Minimum :

```
16+ / applicable legal age
```

et les adultes parlent des activités familiales sans profiler publiquement les enfants.

Photos d'enfants :

règles particulières et contrôle strict.

---

## Consolidated Phase 10 — MVP hardening, analytics, closed beta & validation

**Original releases preserved here:** 46, 47, 48, 56, 59, 60, 61, 62

# PHASE 46 — Analytics respectueuses

Je n'utiliserais pas immédiatement un tracking publicitaire massif.

Événements produit importants :

```
signup_completed

impact_created

need_created

help_offered

need_resolved

recognition_created

impact_replicated

community_joined
```

---

# PHASE 47 — North Star Metrics

La métrique principale pourrait être :

# Resolved Needs

mais je créerais une métrique plus large :

# Meaningful Impact Actions

Une action est meaningful lorsqu'il y a par exemple :

```
Impact published
+
beneficiary confirmation

or

Need resolved
+
help confirmed

or

initiative replicated
```

---

# PHASE 48 — Growth loop

Le meilleur growth loop serait :

```
Someone receives help
↓
Recognizes helper
↓
Helper receives recognition
↓
Story shared
↓
Someone discovers platform
↓
New person joins
↓
New impact
```

C'est beaucoup plus sain que :

```
viral post
↓
followers
↓
more viral content
```

---

# PHASE 56 — Testing

Minimum :

### Unit tests

pour :

```
permissions

matching

impact calculations

validation
```

### Integration tests

Supabase.

### E2E

Playwright.

Flows critiques :

```
signup

create need

offer help

resolve need

create recognition

replicate impact
```

---

# PHASE 59 — Launch MVP

Le MVP public que je lancerais réellement contiendrait :

### Auth

### Onboarding

### Profiles

### Impact Stories

### Recognition

### Needs

### Help Offers

### Communities

### Basic feed

### Replication

### Impact Ripple

### Search / Discover

### Notifications

### PWA

### DE / FR / EN

### Moderation

Et rien de beaucoup plus lourd.

---

# PHASE 60 — Beta fermée

Je commencerais avec environ :

```
30–50 personnes
```

Pas 5 000.

Idéalement une vraie communauté existante.

Par exemple :

```
parents

diaspora

local community

association
```

Parce que le produit dépend de véritables relations humaines.

---

# PHASE 61 — Les questions à valider pendant la bêta

Pas :

> Do you like the app?

Mais :

### Est-ce que les gens publient réellement leurs besoins ?

### Est-ce qu'une autre personne propose réellement son aide ?

### Est-ce que le Need est résolu ?

### Le bénéficiaire laisse-t-il une reconnaissance ?

### Est-ce que quelqu'un reproduit une initiative ?

### Les utilisateurs reviennent-ils sans notifications artificielles ?

---

# PHASE 62 — MVP success criteria

Je considérerais le concept sérieusement validé si l'on commence à voir :

```
30%+ users perform one impact interaction

20%+ needs receive at least one offer

meaningful percentage of completed help

recognitions occur organically

some initiatives get replicated
```

Je regarderais surtout les comportements qualitatifs.

---

## Consolidated Phase 11 — AI Impact Assistant & AI matching

**Original releases preserved here:** 25, 26

# PHASE 25 — AI Impact Assistant

Seulement après que le produit fonctionne sans AI.

Exemple utilisateur :

> J'ai aidé une famille camerounaise arrivée récemment en Allemagne à inscrire leur enfant à l'école.

L'IA suggère :

```
Impact type:
Integration

Secondary category:
Education

Beneficiary:
Family

Activity:
Administrative guidance
```

Et génère une structure propre.

Mais l'utilisateur valide toujours avant publication.

---

# PHASE 26 — AI Matching

L'IA peut ensuite faire :

```
Need ↔ person
```

Par exemple :

```
Someone needs help with Ausbildung applications.
```

La plateforme sait qu'un utilisateur :

```
speaks French
speaks German
knows German administration
previously helped with applications
```

Elle peut proposer :

> You may be able to help.

Pas besoin d'exposer toutes les données expliquant le matching.

---

## Consolidated Phase 12 — Organizations, municipalities & civic micro-actions

**Original releases preserved here:** 32, 33, 34

# PHASE 32 — Municipality mode

Ensuite seulement j'introduirais le cas public sector.

Une ville peut devenir une organization vérifiée.

Exemple :

```
City of Herzberg
```

Elle peut publier :

```
Community Needs
```

Exemple :

> 2 volunteers needed to help seniors with smartphones.

---

# PHASE 33 — Civic micro-actions

Très intéressant.

Format :

```
30 minutes

1 hour

2 hours
```

Exemple :

```
Help digitize local historical records

Teach basic smartphone skills

Participate in park cleanup

Help translate city information

Check accessibility information
```

Cela pourrait devenir une véritable innovation GovTech/social tech.

---

# PHASE 34 — Organisation dashboard

Plus tard :

```
Municipality Dashboard

Association Dashboard

University Dashboard
```

Métriques :

```
Needs solved

Volunteers active

People reached

Volunteer hours

Initiatives

Replication

Impact categories
```

---

## Consolidated Phase 13 — Impact Graph, Impact Footprint & Year of Impact

**Original releases preserved here:** 35, 36, 37

# PHASE 35 — Impact Graph

À ce stade seulement, la plateforme commence à construire réellement :

# Impact Graph

Structure :

```
Person
↓
Action
↓
Beneficiary
↓
Community
↓
Replication
↓
New Action
↓
New Beneficiary
```

Techniquement, PostgreSQL suffit très longtemps.

Pas besoin de Neo4j immédiatement.

---

# PHASE 36 — Impact Score

Je serais extrêmement prudent.

Je déconseille quelque chose comme :

```
Impact Score: 8,473
```

Cela deviendrait immédiatement gamifiable.

Je préférerais :

```
Impact Footprint
```

avec plusieurs dimensions.

Par exemple :

```
Direct impact

Community contribution

Replication

Consistency

Recognition
```

Sans classement universel.

---

# PHASE 37 — Your Year of Impact

Une fonctionnalité annuelle extrêmement partageable.

### Your 2027 Impact

Exemple :

```
23 people directly helped

6 people recognized your contribution

4 initiatives inspired by your actions

38 people reached indirectly

3 communities involved
```

Et surtout :

```
Your most meaningful stories
```

---

## Consolidated Phase 14 — Business model, SaaS organizations & Open Impact Data

**Original releases preserved here:** 49, 50, 51, 52

# PHASE 49 — Business model

Je garderais les individus gratuitement.

## B2C

```
Free
```

éventuellement plus tard :

```
Supporter subscription
```

mais sans limiter la capacité d'aider.

---

## B2B / B2G

C'est là que je vois le business model principal.

### Associations

Dashboard d'impact.

### Companies

Corporate volunteering.

### Universities

Student civic engagement.

### Municipalities

Citizen engagement.

### Foundations

Programme impact tracking.

---

# PHASE 50 — SaaS Organizations

Exemple :

```
Community

Organization Pro

Municipality

Enterprise
```

Fonctions premium :

```
advanced analytics

custom reports

impact exports

API

verified organization

multiple administrators

custom branding

SSO
```

Les utilisateurs restent gratuits.

---

# PHASE 51 — Open Data

Une partie des données agrégées pourrait devenir extrêmement intéressante.

Par exemple :

```
Most common community needs

Volunteer activity

Local participation

Impact categories

Needs solved by area
```

Mais uniquement sous forme :

```
aggregated

anonymous

privacy-preserving
```

---

# PHASE 52 — Open Impact Data API

Et là on arrive très directement dans ton univers.

Plus tard :

```
/api/public/impact
```

pour permettre aux villes et chercheurs d'analyser :

```
community needs

citizen engagement

impact trends
```

sans exposer les personnes.

Cela pourrait devenir une sorte de :

# Open Civic Impact Data

---

## Consolidated Phase 15 — Public expansion & native mobile if justified

**Original releases preserved here:** 63, 64, 65

# PHASE 63 — Phase publique locale

Une fois validé :

choisir une zone.

Pas :

> Germany.

Mais éventuellement :

```
Mainz
```

ou :

```
Herzberg
```

ou une communauté culturelle.

La densité locale vaut beaucoup plus que le nombre global d'utilisateurs.

---

# PHASE 64 — City expansion model

Puis :

```
City A
↓
Community leaders
↓
Needs
↓
Impact
↓
Local stories
↓
City B
```

Cela donne un modèle d'expansion reproductible.

---

# PHASE 65 — Future native application

Je ne construirais pas React Native immédiatement.

PWA d'abord.

Si l'usage valide la nécessité :

```
Expo / React Native
```

avec backend Supabase partagé.

---

## Original post-roadmap guidance, exclusions and principles

# Phasage que je recommande réellement

Si je transformais tout cela en plan opérationnel, je ne ferais pas 65 releases. Les phases fonctionnelles seraient plutôt :

| PhaseLivraison |                                                |
| -------------- | ---------------------------------------------- |
| **0**          | Product rules + UX foundation                  |
| **1**          | Architecture + Supabase + i18n + design system |
| **2**          | Auth + onboarding + profiles                   |
| **3**          | Impact Stories + Recognition                   |
| **4**          | Needs + Help workflow                          |
| **5**          | Feed + Discover + Communities                  |
| **6**          | Replication + Impact Chain + Ripple            |
| **7**          | Notifications + PWA + sharing                  |
| **8**          | Trust + moderation + privacy                   |
| **9**          | Closed Beta                                    |
| **10**         | AI assistance + matching                       |
| **11**         | Organizations + municipalities                 |
| **12**         | Analytics + Impact Graph                       |
| **13**         | B2B/B2G monetisation                           |
| **14**         | Open Impact Data / API                         |
| **15**         | Expansion + native mobile if justified         |

---

# Ce que je ne construirais surtout pas au MVP

Même si certaines idées sont excellentes, je reporterais :

```
complex AI

full messaging platform

native apps

organization billing

municipality dashboards

advanced graph database

public API

complex gamification

Impact Score

leaderboards

crypto/token system

advertising
```

Parce qu'elles peuvent faire perdre plusieurs mois sans avoir encore démontré la chose essentielle :

> **Est-ce que les humains veulent documenter, reconnaître et transmettre l'impact positif qu'ils créent ?**

---

# Et je préserverais 7 principes non négociables

**1. Impact over popularity**

L'application récompense l'utilité, pas la célébrité.

**2. Recognition over self-promotion**

Une partie importante de notre réputation vient des autres.

**3. Needs are first-class content**

Demander de l'aide n'est pas inférieur à donner de l'aide.

**4. Everyone can give and receive**

Pas de caste « helpers » / « beneficiaries ».

**5. Replication matters**

Une bonne action qui inspire 20 autres actions est extraordinairement importante.

**6. Privacy before virality**

Une histoire humaine ne doit jamais devenir du contenu exploité au détriment du bénéficiaire.

**7. Communities before followers**

L'objectif est de renforcer les relations humaines existantes et d'en créer de nouvelles autour de l'entraide.

---

Et surtout, Karl, je pense qu'il faut garder une distinction fondamentale avec presque tous les réseaux sociaux existants :

**Facebook documente nos relations.**
**Instagram documente nos moments.**
**LinkedIn documente nos carrières.**
**Strava documente nos performances.**

Cette plateforme documenterait :

# **the positive difference we make in other people's lives.**

Et si on construit correctement l'**Impact Chain**, l'**Impact Graph**, les **Needs**, les **Recognitions** et la **Replication**, ce n'est plus seulement un réseau social. Cela devient progressivement une infrastructure capable de montrer **comment l'entraide circule à travers une société**.

Je considère que c'est le cœur à ne surtout pas perdre pendant l'implémentation.
