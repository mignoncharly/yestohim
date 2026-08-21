# Background work

Everything that used to happen on somebody's request and should not have.

Phase 19. Before it: publishing a story made two OpenAI round trips before the
page came back, nothing recorded that an email had been attempted, email meant
one message per event, and `purge_expired_data()` described itself as "intended
to run on a schedule" while nothing scheduled it.

---

## The two mechanisms, and why there are two

| | Runs in | Because |
|---|---|---|
| **Email** | Supabase Edge Function `send-emails` | Its logic is a locale table and an HTTP POST. It holds no product rules, and it should keep working when this application is down — an outage is when somebody most needs to hear that their request was answered. |
| **Screening, retention** | `POST /api/jobs` in the application | Screening's rules are not trivial. `moderation/scope.ts` decides what may be sent to a third party at all; `screen.ts` holds a prompt written against this platform's false positives. Both are unit-tested. A Deno port would be a second copy of the most consequential decision in the pipeline, and copies drift. |

---

## Screening

```
somebody publishes
  → a trigger writes screening_queue
  → the action returns            ← nothing is awaited here
  ...
POST /api/jobs?job=screening
  → claim_screening_batch()
  → read the content (service role)
  → screenContent()  →  a moderation case, or nothing
  → mark_screening_result()
```

**The queue is written by triggers, not by the application.** That is the
point: a second publish path — an import, a fix applied by hand, a migration —
cannot forget to screen.

**What reaches the queue** is unchanged from Phase 9 and is the most
consequential decision here: content that is public *and* published, and
content somebody reported. Never a draft, never a private story, never a
community-only one, never a conversation.
`supabase/tests/B2_background_work.sql` holds the trigger to that.

**The queue holds a reference, never the words.** The text is read at screening
time and never stored twice.

### When the provider is down

A failed attempt returns the job to `pending`. After five, it is marked
`failed` **and a moderation case is opened anyway**.

That asymmetry is the whole design: "we could not check this" and "this is
fine" are different facts, and only one of them may let content through unread.

The consequence, stated plainly: **a provider outage leaves content published
and unscreened**, not unpublished. For a product whose alternative is refusing
to let somebody ask for help because a third party is slow, that is the correct
direction to fail in.

---

## Email

```
notify()
  → wants_notification(…, 'email')?
      → email_frequency = 'off'        → nothing queued, a 'skipped' delivery row
      → email_frequency = 'immediate'  → email_outbox, deliver_after = now()
      → email_frequency = 'daily'      → email_outbox, deliver_after = next 08:00 Berlin
  ...
send-emails
  → claim_email_batch()   (only rows whose deliver_after has passed)
  → immediate rows: one message each
  → digest rows: grouped per person into one message
  → mark_email_result()  →  a notification_deliveries row per attempt
```

### Digests

A digest is **counts by type and one link**. Not titles, not names, not
excerpts — the same rule as every other line on this path, because this arrives
on lock screens and in shared mailboxes. "Someone offered to help with your
request (3)" is the whole message.

08:00 Europe/Berlin, a fixed hour rather than "24 hours after the first event":
a predictable arrival is one somebody can decide to read at breakfast.

The default is `immediate`, deliberately. A digest is the kinder default for a
busy platform and the wrong one for a quiet account — somebody whose first
request is answered within the hour should hear about it within the hour.

### Delivery records

`email_outbox` is a queue: it says what is owed and disappears once it is paid.
`notification_deliveries` is the log — one row per attempt, per channel, with
the provider's own message id where there is one.

```sql
-- What failed, and how often
select notification_type, channel, count(*)
from public.notification_deliveries
where outcome = 'failed' and attempted_at > now() - interval '7 days'
group by 1, 2;
```

A message that eventually succeeded on the third try leaves three rows, which
is what makes a flaky provider visible before people start saying they never
heard from us.

---

## Retention

`purge_expired_data()` deletes, and writes one `audit_logs` row saying what it
did. The windows:

| What | Kept for |
|---|---|
| Unclaimed hero nominations | until `expires_at` — they hold a stranger's address on somebody else's say-so |
| Rate-limit history | 7 days |
| Resolved screening jobs | 30 days |
| Resolved outbox rows | 90 days |
| Service incidents | 90 days |
| Delivery records | 365 days |

Your own content is not on this list. It stays until you remove it or close
your account.

These are the windows the privacy notice describes, and
`legal.privacy.points.retention` in `src/locales/*.json` is where they are said
in three languages. **If you change one here, change it there.**

### Scheduling

The migration schedules it with `pg_cron` where the extension exists — 03:15
daily, off-peak and not on the hour where every scheduled job in the world
already is. On a bare PostgreSQL (which is what `npm run db:test` runs against)
it says so and skips.

```sql
select jobname, schedule, command from cron.job;
```

`POST /api/jobs?job=retention` runs the same function, so a deployment without
`pg_cron` has a way.

---

## Running the jobs

```bash
npm run jobs:run              # screening and retention
npm run jobs:run -- screening # just that one
npm run email:send            # the Edge Function
```

`JOBS_SECRET` must be set. **Without it the endpoint refuses every caller** —
the safe failure for something reachable by anybody who knows the URL. The
comparison is constant-time; see the note in `route.ts` for why that costs four
lines rather than nothing.

### From `pg_cron`

With `pg_net` available, the database can call the endpoint itself:

```sql
select cron.schedule(
  'drain-screening', '*/5 * * * *',
  $$select net.http_post(
      url := 'https://example.org/api/jobs?job=screening',
      headers := jsonb_build_object('x-jobs-secret', '…')
    );$$
);
```

Put the secret in `vault` rather than in the job body if the platform offers
one — `cron.job` is readable by anybody who can read the schedule.

---

## Watching it

Everything below needs the service role, except `service_health()` which any
admin can call and which the staff metrics page renders.

```sql
-- Screening: what is waiting and what gave up
select status, count(*), max(last_error) from public.screening_queue group by 1;

-- Email: the same question
select status, count(*), max(last_error) from public.email_outbox group by 1;

-- Third parties: a run of missing_key usually means a deployment forgot a key
select * from public.service_health(7);

-- When the retention sweep last ran, and what it removed
select occurred_at, context from public.audit_logs
where event_type = 'retention.swept' order by occurred_at desc limit 5;
```

A queue that is not being drained shows up as pending rows rather than as
silence, which is the failure mode worth having.
