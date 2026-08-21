# Legal and data protection, operationally

Phase 9 asked for retention rules, a subprocessor list and a DPA position to be
documented **operationally** rather than as pages. The pages exist —
`/terms`, `/privacy`, `/impressum` — and this is the other half: what somebody
running this has to do, and what to do when something goes wrong.

> **Not legal advice, and not yet reviewed.** The documents in
> `src/locales/*.json` under `legal` are an accurate description of what this
> software does, written by the people who built it. They have **not** been
> reviewed by a lawyer. Before this is opened to the public, they should be —
> particularly the Terms' liability section and the Article 9 basis in the
> privacy notice, which are the two places where being approximately right is
> not good enough.

---

## Before launch

| | |
|---|---|
| Operator details set | `NEXT_PUBLIC_OPERATOR_NAME`, `_ADDRESS`, `_EMAIL` at minimum. `/impressum` says plainly when they are missing. |
| Legal review | Terms and privacy notice, in all three languages. The German text is the one that matters most: it is the primary market and §5 DDG applies. |
| Supervisory authority named | `NEXT_PUBLIC_SUPERVISORY_AUTHORITY`. Which one depends on where the operator is established. |
| DPO appointed, if required | Article 37 GDPR. See below — this platform's data makes it more likely than the size of it suggests. |
| DPAs signed | With every subprocessor in the table below. |
| Record of processing activities | Article 30. The privacy notice is most of the content; the register is the internal form of it. |
| Staging separated from production | See `docs/environments.md`. |

---

## Subprocessors

Every third party that touches personal data, what it receives, and why.

| Processor | Receives | Purpose | Where |
|---|---|---|---|
| **Supabase** | Everything: accounts, profiles, content, messages, storage objects | Hosting, database, authentication, file storage | The project's region. Set it in the EU unless there is a reason not to. |
| **Resend** | Email address, and a message that says what *kind* of thing happened plus a link | Transactional email | EU/US — covered by SCCs |
| **OpenAI** | Title and body of content that is already public or has been reported. No name, no id, no location, no community. | Moderation screening, and the optional writing assistant | US — covered by SCCs |
| **Application host** | IP addresses in transit, request metadata | Serving the application | Depends on deployment |

Three things about this list are load-bearing.

**It is short, and adding to it is a decision.** There is no analytics service,
no tag manager, no error-reporting service, no session recorder, no font CDN.
A dependency that phones home is a subprocessor, whatever the README calls it.

**OpenAI receives less than people assume.** `src/lib/moderation/scope.ts`
decides what may be sent and is unit-tested; `screeningPayload()` reduces it to
title and body. Private stories, drafts, community-only content and
conversations are never sent. That is the single most consequential decision in
the codebase and the one most worth disagreeing with if you are going to
disagree with any of it.

**Confirm the training-data position in writing.** The privacy notice says
content is not used to train models. That is true of OpenAI's API by default
today; it is a contractual fact, not a technical one, and it belongs in the
DPA rather than in a blog post somebody read once.

---

## Data protection officer

Article 37(1)(b) requires a DPO where core activities involve regular and
systematic monitoring on a large scale, and (c) where they involve large-scale
processing of special-category data.

This platform is small, and that is not the whole test. Impact stories and
requests here routinely concern health, immigration status, financial hardship,
religion and children — Article 9 data, processed as a *core activity* rather
than incidentally. Whether "large scale" is met depends on how many people use
it, but the honest position is that this is closer to the line than a product
of this size usually is, and the question should be answered deliberately
rather than assumed away.

If one is appointed, set `NEXT_PUBLIC_DPO_EMAIL` and the Impressum will show it.

---

## Data processing agreement position

**We are the controller** for everything described in the privacy notice. The
people using this service are data subjects, not processors and not joint
controllers.

**Each third party above is a processor**, acting only on our instructions
under an Article 28 agreement. Where processing happens outside the EEA it is
covered by the European Commission's standard contractual clauses, which each
of these providers offers as part of their standard terms.

**Communities are not separate controllers.** A community moderator can approve
and remove memberships, but they cannot read anything a non-member cannot, they
cannot export member data, and they have no relationship with the processors.
This matters because the alternative — treating each community as a joint
controller — would require an Article 26 arrangement with every one of them,
which would be unworkable and would not describe what actually happens.

**Platform staff are not a separate controller either.** A moderator reading a
case is the controller acting through a person, and every such reading is
written to `audit_logs` with their name against it.

---

## If something goes wrong

A personal data breach is any unauthorised disclosure, alteration, loss or
destruction — not only an attacker. A misconfigured RLS policy that made
private stories readable is a breach. So is an email sent to the wrong
recipient.

### The clock

**72 hours from becoming aware**, to the supervisory authority, unless the
breach is unlikely to result in a risk. Awareness starts at reasonable
certainty that a breach occurred, not at the end of the investigation — a
partial notification followed by an update is correct, and a late complete one
is not.

**Without undue delay**, to the people affected, where the risk to them is
high.

### The assessment starts pessimistic

Given what people write here, treat exposure as serious by default. A leaked
story about somebody's immigration case is not the same kind of incident as a
leaked shopping list, and the usual "low risk, no notification" reasoning does
not transfer.

The question is not "how many rows" but "what would somebody do with this".
Health, immigration status, and the identity of a person who asked for help
anonymously are all in the "high risk" column on their own.

### Steps

1. **Contain.** Rotate the service-role key and the database password
   (`docs/environments.md` says where they live). Revoke sessions if
   credentials are involved. If a policy is wrong, fix the policy — the
   application layer is not where access control lives here.
2. **Record.** Article 33(5) requires an internal record of every breach,
   including ones not notified, with the facts, the effects and the remedy.
   Start it at the beginning, not at the end.
3. **Establish scope.** `audit_logs` records trust-sensitive transitions;
   `notification_deliveries` records what was sent to whom;
   `service_incidents` records third-party failures. Supabase's own logs cover
   the rest. Write down what you can and cannot determine.
4. **Assess risk.** Special-category data involved? Anonymity broken? Contact
   details exposed? Any yes moves this to "notify the people affected".
5. **Notify.** The supervisory authority within 72 hours. The people affected
   directly, in their own language, where the risk is high — the product
   already knows everybody's `preferred_locale`.
6. **Afterwards.** A policy test in `supabase/tests/` that fails on the old
   behaviour. Every phase of this project has one of those; a breach without
   one is a breach that can happen twice.

### What not to do

Do not notify people through a feature of the product that may itself be
compromised. Do not describe the vulnerability in the notification in enough
detail to reproduce it before it is fixed. Do not delete anything that
establishes scope — including the logs that make you look bad.

---

## Rights requests

Most of these need no operator involvement, which is deliberate:

| Right | How |
|---|---|
| Access, portability (Art. 15, 20) | `/settings/privacy` → "Take a copy". Assembled in the browser; it does not pass through the logs. |
| Rectification (Art. 16) | The profile edit form. |
| Erasure (Art. 17) | `/settings/privacy` → delete account. Calls `delete_my_account()`. |
| Withdraw consent (Art. 7(3)) | `/settings/privacy` → withdraw every consent. Separate from leaving, on purpose. |
| Objection (Art. 21) | Needs a person. There is no self-service form for objecting to legitimate-interest processing, because the answer requires judgement. |
| Restriction (Art. 18) | Needs a person. |

A request that arrives by email and cannot be self-served has **one month**
under Article 12(3), extendable by two more for complex requests if the person
is told within the first month.

One thing survives an erasure and the Terms say so: the `audit_logs` record
that a change happened, by whom and when. It contains none of their words.
Keeping it is what lets somebody check a year later that a confirmation was
real, and it is the minimum necessary under Article 17(3)(e).

---

## Cookies and consent banners

There is no cookie banner, and that is correct rather than an omission.

The only cookie is the session cookie, which is strictly necessary under
§25(2) TTDSG — without it there is no signed-in state. Language and theme live
in `localStorage`, never leave the device, and are also strictly necessary for
the service the person asked for. The service worker caches static files and an
offline page and deliberately never caches a page of content.

No analytics, no advertising, no third-party scripts of any kind. **If any of
those are ever added, a consent mechanism becomes legally required** — and the
right response is to reconsider adding them.
