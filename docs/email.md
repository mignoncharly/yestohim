# Email delivery

Phase 8 built the notification preferences grid and defaulted email **on**. It
was wired to nothing: no provider, no function, no queue, no delivery record.
Phase 16 closed that, and this is how the closed version works.

## The shape

```
something happens
  → a trigger calls notify()
      → in-app row       (if wants_notification(…, 'in_app'))
      → email_outbox row (if wants_notification(…, 'email'))
          deliver_after = now()            for email_frequency 'immediate'
          deliver_after = next 08:00       for 'daily'
          nothing at all                   for 'off'
      → a notification_deliveries row either way, saying what was decided
  → the send-emails Edge Function drains the outbox
      → immediate rows go one at a time
      → digest rows are grouped per person into one message
```

Phase 19 added the rate, the grouping and the delivery log.
`docs/background-work.md` covers all three; what follows is the email path
specifically.

`notify()` never talks to a mail provider. It runs inside the trigger of
somebody else's write — a person offering help must not wait on an SMTP round
trip, and must certainly not have their offer fail because a provider is down.

## What an email may contain

The outbox holds **ids and a type**. Not a title, not a name, not a sentence.
The same trigger that guards notification payloads guards this table, so a
content-shaped key is rejected at the database rather than caught in review.

The subject line is therefore chosen *from the notification type*, out of
`supabase/functions/send-emails/messages.json`. An email that arrives on a
shared laptop says "Someone offered to help with your request" and nothing
more; the link goes to a page behind the reader's own session and their own
policies, which is where the details belong.

`tests/unit/email-copy.test.ts` asserts that catalogue covers every
`NOTIFICATION_TYPE` in de, fr and en — and that no subject contains a
placeholder, because a placeholder is where a name gets interpolated in six
months by somebody who did not read this file.

## Muting

`notify()` returns early when the recipient has muted whoever acted. No in-app
row, no email, and the actor is never told. See the two-argument `has_muted()`
in `20260822090000_phase16_correctness.sql` for why the one-argument form could
not be used here.

## Deploying

```bash
supabase functions deploy send-emails --no-verify-jwt
supabase secrets set \
  RESEND_API_KEY=re_… \
  EMAIL_FROM="Impact <no-reply@example.org>" \
  SITE_URL=https://example.org \
  EMAIL_SENDER_SECRET=$(openssl rand -hex 24)
```

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are injected by the platform.

`--no-verify-jwt` is why `EMAIL_SENDER_SECRET` exists: the function holds a
service-role key, so it authenticates its caller itself rather than assuming
nobody can find it. Without the secret set, it accepts any request.

## Running it

```bash
npm run email:send
```

Drains one batch (50 rows) and prints `{claimed, messages, sent, failed}`.
`messages` is lower than `claimed` whenever a digest collapsed several events
into one email.

Scheduling is `pg_cron`, alongside the retention sweep — see
`docs/background-work.md`. A queue that is not drained shows up as pending rows
rather than as silence, which is the failure mode worth having.

With no `RESEND_API_KEY` the function refuses to start work and the queue
simply grows. Notifications still appear in the app; nothing is lost.

## Operating it

Everything below needs the service role — the table has RLS on and no policy at
all, so a client sees nothing.

```sql
-- What is waiting, and what went wrong
select status, count(*), max(last_error) from public.email_outbox group by status;

-- Rows a sender claimed and never resolved (the function does this itself first)
select public.requeue_stale_emails();
```

Every attempt also appends to `notification_deliveries`, with the provider's
own message id where there is one — so "we sent it" is a row rather than an
assumption, and a bounce can be traced.

```sql
select notification_type, channel, count(*)
from public.notification_deliveries
where outcome = 'failed' and attempted_at > now() - interval '7 days'
group by 1, 2;
```

A failed attempt returns the row to `pending` for the first five tries and then
stops. Five attempts at a mailbox that does not exist is a bounce; five hundred
is a reputation problem for every other email this product sends.

Resolved rows are deleted after ninety days by `purge_expired_data()`, which
also handles expired hero nominations and stale rate-limit history.

## Push

Not offered. There is no `push` handler in the service worker and no
subscription to send to, so the channel is hidden rather than shown as a switch
that changes nothing — see `OFFERED_CHANNELS` in
`src/lib/validation/notification.ts`. The column and the enum value stay, so
turning it on later is a UI change and not a migration.
