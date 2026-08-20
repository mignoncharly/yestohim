# AI in this product

There are three places a model is used, and one place the roadmap asked for
one and did not get one. All four decisions are here because they are the kind
that get quietly reversed by whoever touches the code next.

## 1. Moderation screening (Phase 9)

`src/lib/moderation/` — two passes over content that is *about to be visible to
strangers*, or that somebody reported.

The scope rule is in `scope.ts` and is the part worth disagreeing with: private
stories, community-only stories, drafts and conversations are **never** sent.
The consequence is real — a scam conducted entirely inside a private
conversation is not caught by the machine. It is caught by the person on the
other end reporting it, which is how it would be caught in a café.

Nothing here removes anything. The highest consequence of a flag is that a case
opens and a human reads it sooner.

## 2. The Impact Assistant (Phase 11)

`src/lib/ai/` — suggests a category, a secondary category, a beneficiary type,
an activity phrase, and optionally a clearer version of the author's own text.

The roadmap's prohibitions are: do not invent beneficiaries, do not invent
outcomes, do not change privacy state, do not auto-confirm, do not fabricate
Recognition, do not publish. All but one of those are enforced **structurally**:
`suggestForDraft` returns data and has no write path. A function that returns an
object cannot publish anything, so none of those are prompt instructions the
model could ignore.

The exception is "do not invent outcomes", because the assistant does rewrite
prose, and a rewrite is exactly where an invented fact arrives. That one needed
a check, `addsClaims()`, which rejects a rewrite that:

- contains a number the original did not,
- contains an outcome word the original did not (in DE/FR/EN, matched on stems
  because a model told not to claim success in the past tense will claim it in
  the infinitive),
- or is more than 1.6× longer than a source of at least 120 characters.

It is blunt and will not catch every invention. It catches the two that matter
here — quantities, and the claim that something *worked* — and it fails towards
showing the person their own words back.

### On sending drafts to OpenAI

Phase 9 established that private content is never sent automatically. The
assistant is the deliberate exception, and the difference is the word
*automatically*: it runs on a draft, belonging to the person asking, at the
moment they press a button whose label says what it will do. No suggestion on
blur, no debounce, no enrichment on save.

Each suggestion is applied individually. There is no "apply all", because
accepting four suggestions with one click is how a category nobody read ends up
on a public story. The rewrite is shown *next to* the original, never in place
of it.

## 3. Matching (Phase 11) — where the AI is not

The roadmap calls this "AI matching". It is deterministic SQL, and that is a
decision rather than a shortcut.

Every safeguard the roadmap lists — use only data legally available, let people
control the signals, avoid inferring sensitive traits, never contact anyone
automatically, measure accepted help rather than clicks — pushes in the same
direction: match on what somebody **declared**, not on what a model **inferred
about them**. A neighbour matcher that infers religion from a name, or
immigration status from a language, would satisfy "AI matching" and violate the
product.

So `needs_for_me()` ranks over six signals, all chosen and changeable by the
person:

| Signal | Where it comes from |
| --- | --- |
| `language` | `profile_languages` — languages they said they speak |
| `help_interest` | `profile_help_interests` — areas they said they want to help in |
| `same_city` / `same_region` | their profile location |
| `remote` | the request says place does not matter |
| `experience` | *their own* completed help offers in that category |

`experience` is the only derived one, and it is derived entirely from work they
finished themselves — never from anything anybody said about them.

Two structural decisions carry most of the privacy weight:

1. **Needs are surfaced to helpers; people are never surfaced to requesters.**
   There is no `people_who_could_help(need)` and there must never be. Such a
   function is a ranked list of human beings by usefulness — the leaderboard
   this project has refused in every phase, arriving through the side door.
   There is a structural test in `supabase/tests/A0_matching.sql` that fails if
   one appears.

2. **The explanation only ever contains the viewer's own facts.** "You speak
   Turkish" is theirs to be told. Nothing about the requester enters the reason
   a match was shown — which matters most because half of all requests are
   anonymous.

The AI contribution to matching is one layer up and touches only text its own
author typed: the assistant maps a free-text draft onto the category taxonomy,
so a request written in prose can meet a helper who ticked that box. That is a
model reading one sentence, not a model reading a population.

### Measurement

`help_offers.from_match` is a single boolean, set from a query parameter the
recommendation link carries. It is the *only* thing matching records — not what
was shown, not what was scrolled past, not how long anybody looked.

`loop_health()` reports `matched_offers_accepted`: accepted offers over offers
that began from a match. A recommendation that produced an offer the requester
turned down did not work, and the number says so.

## Degradation

Every one of these returns "unavailable" rather than throwing, and every
surface works without it:

- Screening unavailable → a case opens for manual review anyway. Failing towards
  a human is the safe direction.
- Assistant unavailable → the form is the form. It was never broken.
- Matching has no AI dependency at all, so it cannot degrade.

`OPENAI_API_KEY` absent is a supported configuration, not a broken one.
