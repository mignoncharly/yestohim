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

### They must be separate Supabase projects

Not separate schemas, not separate row prefixes, not a `staging` flag on a
column. **Separate projects, with separate keys.**

The reason is not tidiness. The live and browser suites create accounts, count
rows, assert on totals and then delete everything they made — `cleanUp()` in
`tests/e2e/fixtures.ts` deletes users by id, and `safety.mjs` deletes
moderation cases by entity. Pointed at production, that suite deletes real
people's accounts and real moderation history, and it does it fast enough that
nobody would stop it in time.

A shared project with a `staging` column would leave exactly one thing between
somebody's account and `auth.admin.deleteUser` — a `where` clause in a test
fixture. That is not a boundary.

**How to set it up:**

1. Two Supabase projects. Name them so nobody has to check which is which; if
   the dashboard shows them side by side, the production one should be
   obviously the production one.
2. Apply migrations to both. `supabase db push --db-url "$SUPABASE_DB_URL"`.
3. Staging keys go in GitHub Actions secrets as `STAGING_*` and nowhere else.
   Production keys go in the deployment platform and nowhere else — **not in
   CI**, because nothing in CI has any business writing to production.
4. `NEXT_PUBLIC_APP_ENV=staging` on the staging deployment. That alone empties
   the sitemap and sets `noindex` on every page, which is what stops staging
   competing with production in search results.
5. Set `.env.local` to staging. A developer's laptop should never hold a
   production service-role key; if it does, the first `npm run test:e2e` after
   a bad copy-paste is an incident.

**How to check:** the two `NEXT_PUBLIC_SUPABASE_URL` values must have different
hostnames. If they do not, stop.

| | staging | production |
|---|---|---|
| Supabase project | its own | its own |
| Service-role key | GitHub Actions secrets | deployment platform only |
| `NEXT_PUBLIC_APP_ENV` | `staging` | `production` |
| Indexed | no — empty sitemap, `noindex` | yes |
| Data | throwaway; **the suites delete it** | real people |
| Who may point a test at it | anybody | nobody |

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
| `NEXT_PUBLIC_OPERATOR_NAME`, `_ADDRESS`, `_EMAIL` | before launch | Rendered on `/impressum`, which §5 DDG requires. The page says plainly when they are missing rather than inventing them. See `docs/legal.md`. |
| `NEXT_PUBLIC_OPERATOR_REPRESENTATIVE`, `_REGISTER`, `_VAT_ID`, `NEXT_PUBLIC_DPO_EMAIL`, `NEXT_PUBLIC_SUPERVISORY_AUTHORITY` | depends | Shown on the Impressum when set. Which apply depends on the legal form. |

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
| `CSP_REPORT_ONLY` | no | `true` sends `Content-Security-Policy-Report-Only` instead of enforcing, for measuring a new surface. Unset means enforced, which is the shipped state. |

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

### The Content-Security-Policy

Set per-response in `src/proxy.ts`, because it carries a nonce and
`next.config.ts`'s `headers()` runs once at build time. The static headers
stayed there.

It is enforced, not report-only. `tests/e2e/csp.spec.ts` walks every route in
all three languages with the console attached and fails on anything the browser
refused — which is the only way to check a CSP, because a violation is a
runtime event and a policy can be perfectly well-formed while blocking the
theme script.

`connect-src` names this origin and the Supabase project, and nothing else.
That is a claim about the product: no analytics, no tag manager, no font CDN,
no error reporter. The spec asserts it, so adding one is an argument rather
than a dependency bump.

Reading the nonce makes the root layout dynamic, so nothing under it is
statically rendered. Most of this product already was — the shell reads a
session cookie — and the pages that were not are a sign-in form and a password
reset.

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
