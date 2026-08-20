#!/usr/bin/env node
/**
 * Loads the migrations into a throwaway local database and runs the policy
 * checks in `supabase/tests` against them.
 *
 * Why a real database: an RLS policy that grants too much looks identical to a
 * correct one until something is actually refused. The negative cases in
 * `10_rls.sql` cannot be expressed in a unit test, and mocking the database
 * would only assert that the mock behaves as expected.
 *
 * Why it skips rather than fails: the repository has no Docker requirement and
 * nobody should need PostgreSQL installed to run `npm run verify`. Set
 * `DB_TEST_URL` (or have a local server on the default port) to opt in.
 *
 * Usage:
 *   npm run db:test
 *   DB_TEST_URL=postgres://postgres:postgres@127.0.0.1:5433/postgres npm run db:test
 */

import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

const ADMIN_URL = process.env.DB_TEST_URL ?? 'postgres://postgres@127.0.0.1:5432/postgres';
const DATABASE = process.env.DB_TEST_NAME ?? 'impact_network_dbtest';

function psql(url, args, { capture = false } = {}) {
  return spawnSync('psql', [url, '-v', 'ON_ERROR_STOP=1', ...args], {
    encoding: 'utf8',
    stdio: capture ? 'pipe' : ['ignore', 'inherit', 'inherit'],
    env: { ...process.env, PGCLIENTENCODING: 'UTF8' },
  });
}

/**
 * No database: skip on a laptop, fail in CI.
 *
 * The skip is what keeps `npm run verify` runnable for somebody who has just
 * cloned the repository, and it is also how twelve suites of negative access
 * cases — the only place they are written down — went a whole release without
 * running while the summary said everything passed.
 *
 * `CI` is set by every runner there is. Where it is set, a policy suite that
 * cannot run is a failure, because the entire reason for running it there is
 * that nobody is watching the output.
 */
function skip(reason) {
  if (process.env.CI) {
    console.error(`db:test cannot run — ${reason}`);
    console.error(
      'CI is set, so this is a failure rather than a skip: the policy suites are ' +
        'the only place the negative access cases exist. Start a PostgreSQL service ' +
        'and set DB_TEST_URL. See .github/workflows/ci.yml.',
    );
    process.exit(1);
  }

  console.log(`db:test skipped — ${reason}`);
  console.log('Set DB_TEST_URL to a PostgreSQL server to run the policy checks.');
  process.exit(0);
}

const probe = psql(ADMIN_URL, ['-c', 'select 1'], { capture: true });
if (probe.error?.code === 'ENOENT') skip('psql is not on PATH');
if (probe.status !== 0) skip('no PostgreSQL server reachable');

// A throwaway database each run: the checks assert on counts, so leftovers
// from a previous run would make them pass or fail for the wrong reason.
const targetUrl = new URL(ADMIN_URL);
targetUrl.pathname = `/${DATABASE}`;

console.log(`db:test — rebuilding ${DATABASE}`);
for (const statement of [
  `drop database if exists ${DATABASE} with (force)`,
  `create database ${DATABASE}`,
]) {
  const result = psql(ADMIN_URL, ['-q', '-c', statement]);
  if (result.status !== 0) {
    console.error(`Failed: ${statement}`);
    process.exit(1);
  }
}

const files = [
  'supabase/tests/00_stubs.sql',
  ...readdirSync('supabase/migrations')
    .filter((name) => name.endsWith('.sql'))
    .sort()
    .map((name) => join('supabase/migrations', name)),
  ...readdirSync('supabase/tests')
    .filter((name) => name.endsWith('.sql') && name !== '00_stubs.sql')
    .sort()
    .map((name) => join('supabase/tests', name)),
];

/**
 * A check that came back false.
 *
 * The suites are written as `select 'claim' as check, <boolean> as passed`, so
 * a failure is a row whose second column is `f`. psql reports that as an
 * ordinary result and exits 0 — which meant, until Phase 18 found it, that a
 * **failing policy check did not fail `db:test`**. The run printed
 * "every policy check holds" underneath a row that said otherwise.
 *
 * That is worse than the skip Phase 17 fixed. A suite that is not run is at
 * least honest about it; one that runs, disagrees and reports success is how a
 * privacy regression ships.
 *
 * The `raise exception` style checks in the same files always did fail the
 * run, because psql aborts on those. This is the other half.
 */
function failedChecks(output) {
  return output
    .split('\n')
    .filter((line) => /\|\s*f\s*$/.test(line))
    .map((line) => line.trim());
}

let failures = 0;

for (const file of files) {
  // One transaction per file: the checks use `set local role` to switch
  // identity, which is only meaningful inside a transaction block.
  const result = psql(targetUrl.href, ['-q', '--single-transaction', '-f', file], {
    capture: true,
  });

  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
  process.stdout.write(output);

  if (result.status !== 0) {
    console.error(`\ndb:test FAILED in ${file}`);
    process.exit(1);
  }

  const failed = failedChecks(output);
  if (failed.length > 0) {
    failures += failed.length;
    console.error(`\n  FAIL  ${file}`);
    for (const line of failed) console.error(`        ${line}`);
  } else {
    console.log(`  ok  ${file}`);
  }
}

if (failures > 0) {
  console.error(`\ndb:test FAILED — ${failures} policy check(s) came back false.`);
  process.exit(1);
}

console.log('\ndb:test passed — migrations apply and every policy check holds.');
