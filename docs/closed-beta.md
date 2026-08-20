# The closed beta

Phase 10 of the roadmap says the point of this stage is to *"stop adding
breadth long enough to prove that the core human behaviour actually occurs."*
Everything below is in service of that one sentence.

## Why it is small

Thirty to fifty people, in **one real community that already existed before we
turned up**. Not thirty people who found us, not thirty people spread across
three countries — one group who already have reasons to help each other.

The reason is measurement, not caution. If forty strangers sign up and nobody
asks for anything, we learn nothing: we cannot tell whether the product failed
or whether forty strangers were never going to ask a stranger for help. In a
group that already has a shared context, "nobody asked" is a finding about the
product.

## How the gate works

The beta gates **access to the product**, not sign-up.

Someone uninvited can create an account and lands on `/waiting-list`, which
says there is a list, they are not on it, and their account will still be there
when we open. The alternative — refusing sign-up in Supabase Auth — turns a
decision we made into an error message that looks like a bug.

The check lives in `src/app/[locale]/(app)/layout.tsx`, the one layout every
in-product route passes through. It was originally on each page's
`requireProfile` guard, and an end-to-end test found the hole: browse pages do
not call `requireProfile` at all, because public Impact Stories are readable
signed out on purpose.

Signed-out visitors still read public stories. A beta does not change who a
published story was published to.

## Running it

```bash
node scripts/beta.mjs invite --file people.txt --cohort beta-1
node scripts/beta.mjs list                  # who arrived
node scripts/beta.mjs staff you@example.com admin
node scripts/beta.mjs metrics               # the numbers
node scripts/beta.mjs open                  # end the beta
```

Invitations and staff grants have no screen on purpose. A table that decides
who gets in, and a table that decides who can remove other people's writing,
should not be one XSS away from being writable.

## What is measured, and what is not

There is no analytics pipeline. `product_metrics()` counts rows the product
already holds, at the moment somebody asks. Nothing is collected, nothing is
sent anywhere, there is no analytics store to breach and nothing to opt out of
that is not simply the product itself.

The cost is real: no funnels, no session replay, no way to see where somebody
hesitated on a form. For a product whose first principle is that people are not
the raw material, that is the right trade — and it is the reason the beta is
small enough to just **ask people** the things a funnel would have told us.

### North Star

| Metric | Meaning |
| --- | --- |
| `resolved_needs` | Somebody asked, somebody helped, it worked. |
| `meaningful_impact_actions` | Confirmed impact, or a need resolved with completed help, or an initiative somebody actually copied. Every one requires two people, which is what stops it being a posting count. |

### The loop

`loop_health()` reports four ratios **with their denominators**, and refuses to
print a percentage below ten. Four requests of which three went well is 75% and
means nothing.

- `needs_receiving_help` — did asking get answered
- `helped_needs_resolved` — did answering turn into resolution
- `stories_replicated` — did anything spread
- `helpers_who_returned` — did helping once lead to helping again

## The questions to ask people

These are about behaviour, not satisfaction. "Would you recommend this" is
worthless here — people recommend things they never use.

1. Did you ask for something? If not, what stopped you? *(The answer we are
   most afraid of: "it felt like admitting something.")*
2. When you offered help, what made you click? The person, the request, or
   being nearby?
3. Did anything happen offline because of this? Who did you actually meet?
4. Did you write a story? Did it feel like reporting, or like bragging?
5. Somebody recognised you. How did it feel to be asked for consent first?
6. Show us the last thing you did here. *(Watch, do not ask.)*
7. If this disappeared tomorrow, what would you miss — and would you go back to
   the WhatsApp group?

Question 7 is the honest one. If the answer is "I would just use the group
again", the software works and the product does not.

## What would count as success

- At least **10 resolved needs** with confirmed help — not 10 posts, 10
  resolutions.
- At least **3 stories somebody else replicated**, because replication is the
  only mechanic here that has no equivalent in a group chat.
- More than **half** of participants both asked for something *and* offered
  something. A platform where the same five people do all the helping is a
  charity, not a network.
- At least one recognition of somebody who **had no account** and then arrived
  to claim it.

## The exit gate

The roadmap's warning, kept verbatim because it is the whole point:

> Do not proceed as if product-market fit exists merely because the software
> works.

Every automated check in this repository can be green while nobody asks anyone
for anything. Green tests mean the loop is *possible*. Only the beta tells us
whether it *happens*.
