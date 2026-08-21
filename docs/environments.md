# Environments

Referenced by `.env.example`, by `next.config.ts` and by three phases of the
roadmap before it existed. This is the file they meant.

---

## The three environments

| | `development` | `staging` | `production` |
|---|---|---|---|
| `NEXT_PUBLIC_APP_ENV` | `development` | `staging` | `production` |
| Supabase project | your own, or none | disposable | the real one |
| Sitemap | empty | empty | full |
| Data | throwaway | **throwaway — suites delete accounts** | real people |
| Who may hold the service-role key | you | CI | as few as possible |

`NEXT_PUBLIC_APP_ENV` is not decoration. `src/app/sitemap.ts` returns an empty
sitemap for anything that is not `production`, which is what stops a staging
deployment from being crawled and indexed alongside the real one.

**Staging and production must not share a database.** The live and browser
suites create accounts, count rows and then delete everything they made; run
them against production and they will delete somebody. Separating the two
properly is Phase 20's exit gate, and until then the rule is that
`test:live` and `test:e2e` are pointed at a project you would be willing to
drop.

---

## The application boots without Supabase

A deliberate property, not an accident. Someone who has just cloned this
repository and run `npm install && npm run dev` gets a working, localized,
responsive shell — data-backed features check `isSupabaseConfigured()` and
degrade to an explanatory empty state rather than crashing.

That is also why `npm run build` needs no credentials and why `ci.yml` builds
with none.

---

## Variables

Everything below is documented in `.env.example`; this is what each one is
*for*.

### Public — inlined into the browser bundle

| Name | Required | Notes |
|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | yes | Canonical URLs, OG tags, auth redirects. Wrong here means broken sign-in links and OG images pointing at localhost. |
| `NEXT_PUBLIC_APP_ENV` | yes | `development` \| `staging` \| `production`. |
| `NEXT_PUBLIC_SUPABASE_URL` | no | Absent → the shell runs with no data. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | no | Safe in the browser: every table it can reach is behind Row Level Security. |

The public values are read statically in `src/lib/env.ts` so the Next compiler
can inline them. Do not rewrite that block as a loop over `process.env` — it
will silently produce `undefined` in the browser.

### Server only

| Name | Required | Notes |
|---|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` | for admin paths | **Bypasses every RLS policy.** Read through `serverEnv()`. Never `NEXT_PUBLIC_`, never imported into a Client Component — `eslint.config.mjs` enforces the second half. |
| `SUPABASE_DB_URL` | tooling | Direct connection (port 5432, not the pooler). `supabase db push`, and pointing the policy suites at a remote database. |
| `OPENAI_API_KEY` | no | Read through `openAiKey()` and nowhere else. Its absence is now recorded in `service_incidents` rather than being silent. |
| `JOBS_SECRET` | for background work | Shared secret for `POST /api/jobs`. Without it the endpoint refuses every caller. See `docs/background-work.md`. |

### Optional

| Name | Used by |
|---|---|
| `DB_TEST_URL` | `npm run db:test` — a PostgreSQL it may create and drop a database in. |
| `APP_BASE_URL` | `npm run test:live` and `npm run jobs:run` — an already-running application to use instead of starting one. |
| `LIVE_APP_PORT` | the port `run-live.mjs` starts one on (default 3130). |
| `E2E_BASE_URL` | `npm run test:e2e` — set it and Playwright will not start its own server. |
| `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_SENDER_SECRET` | the `send-emails` Edge Function. See `docs/email.md`. |

### Background work

Two schedulers, and neither is optional in production:

- `pg_cron` runs `purge_expired_data()` at 03:15 daily. The migration schedules
  it where the extension exists and says so when it does not.
- Something has to call `POST /api/jobs?job=screening`, or published content is
  never screened. `pg_cron` with `pg_net` is the intended answer;
  `docs/background-work.md` has the job definition.

A queue nobody drains is visible as pending rows rather than as silence, which
is the failure mode worth having — but somebody has to look.

### Without the model provider

Nothing breaks and nothing is silently accepted:

- the Impact Assistant returns no suggestions;
- the moderation screener reports `unavailable`, which **opens a case for a
  person** rather than recording a clean pass.

That asymmetry is the design. "We could not check this" and "this is fine" are
different facts, and only one of them may let content through unread.

---

## Secrets

`.gitignore` excludes `.env*` (except the template), `*_keys.md` and
`*.secrets.md`. `docs/supabase_and_co_keys.md` is ignored by name because it
holds a service-role key and a database password.

**Anything that reaches this repository must be assumed public.** A
service-role key bypasses every policy in `supabase/migrations` — rotate it
rather than reasoning about who might have seen it.

---

## Running the checks

| Command | Needs | Notes |
|---|---|---|
| `npm run lint` / `typecheck` / `test` | nothing | |
| `npm run db:test` | a PostgreSQL | Creates and drops `impact_network_dbtest`. Skips on a laptop with no server; **fails** when `CI` is set. |
| `npm run build` | nothing | |
| `npm run verify` | a PostgreSQL, optionally | All of the above in order. |
| `npm run test:live` | a disposable Supabase project | Starts its own copy of the application for the two suites that drive rendered pages. Run `npm run build` first. |
| `npm run test:e2e` | a disposable Supabase project | Playwright starts and stops its own server on 3100. |
| `npm run jobs:run` | `JOBS_SECRET`, a running app | Drains the screening queue and runs the retention sweep. |
| `npm run email:send` | a deployed Edge Function | Drains the email outbox. |

### `db:test` locally

```bash
# Whatever port your server is actually on — 5432 is not always it.
DB_TEST_URL=postgres://postgres:postgres@127.0.0.1:5433/postgres npm run db:test
```

It rebuilds a throwaway database from `supabase/migrations`, then runs every
file in `supabase/tests` in its own transaction. That folder is the only place
the negative access cases are written down — "this person may **not** read that
row" — so a skipped run is a much bigger gap than it looks.

---

## CI

`.github/workflows/ci.yml` — every push and pull request, no secrets:

- lint, types, unit tests
- the policy suites, against a `postgres:17` service container
- build

The single required status check is **CI**, which depends on the others, so
adding a job does not mean editing the branch protection rule.

`.github/workflows/staging.yml` — `main` and manual, needs secrets:

| Secret | |
|---|---|
| `STAGING_SUPABASE_URL` | required |
| `STAGING_SUPABASE_ANON_KEY` | required |
| `STAGING_SUPABASE_SERVICE_ROLE_KEY` | required |
| `STAGING_SUPABASE_DB_URL` | migrations |
| `STAGING_OPENAI_API_KEY` | optional — the AI suites skip without it |
| `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` | optional — preview deployment |

It applies migrations, builds, runs the live and browser suites, and only then
publishes a preview. Production is somebody deciding, not a branch merging.

When the secrets are absent the workflow says so with a warning rather than
passing. A check that goes green because its credentials were empty is the
exact failure this repository has already been caught having.

---

## Migrations

```bash
supabase link --project-ref <ref>     # once, per machine
npm run db:push                       # applies anything not yet applied
```

Without a link, `supabase db push --db-url "$SUPABASE_DB_URL"` does the same
thing.

> **Known state, as of Phase 17.** The migrations have been applied to the
> development project with `psql` rather than through the CLI, so
> `supabase_migrations.schema_migrations` on that project is empty and
> `db push` will try to replay everything from the beginning. Before the next
> push, either `supabase migration repair --status applied <version>` for each
> file, or accept that the project is disposable and rebuild it.

Never edit a migration that has been applied anywhere. Write another one — the
files are the history, and `20260822091000_moderation_reach.sql` exists
precisely because the migration before it had already been applied.
