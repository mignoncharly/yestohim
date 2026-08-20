/**
 * Runs every live suite against the configured Supabase project.
 *
 * `npm run test:live` used to run `loop.mjs` and nothing else, which was fine
 * when there was one suite and quietly misleading once there were eight — a
 * green run said far less than it appeared to.
 *
 * Serial on purpose. The suites create accounts, count rows and delete
 * everything they made; running two at once turns "three profiles exist" into
 * a race.
 *
 * Two of the suites — `app.mjs` and `seo.mjs` — drive the *rendered*
 * application rather than the API, and used to require somebody to have run
 * `next start` on port 3130 and another on 3140 beforehand. Nothing checked.
 * On a laptop where those servers had been left running weeks earlier they
 * passed against whatever was built weeks earlier; on a fresh machine or in CI
 * they would have failed for a reason that looked nothing like the cause. So
 * this starts one server, points both at it, and stops it again.
 *
 *   node scripts/run-live.mjs            all of them
 *   node scripts/run-live.mjs feed chain just those
 *
 * Set APP_BASE_URL to use an application that is already running — a deployed
 * preview, or a dev server you are watching — and nothing is started.
 */

import { spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { hasProject } from '../tests/setup/env.mjs';

const DIR = 'tests/live';

/** Suites that need the rendered application, not just the database. */
const NEEDS_APP = new Set(['app.mjs', 'seo.mjs']);

const PORT = Number(process.env.LIVE_APP_PORT ?? 3130);

// Credentials may come from `.env.local` or from the environment — CI has the
// second and never the first, which is why this no longer insists on the file.
if (!hasProject()) {
  console.error(
    'No Supabase project configured. Set NEXT_PUBLIC_SUPABASE_URL and ' +
      'SUPABASE_SERVICE_ROLE_KEY in .env.local or the environment.',
  );
  console.error('See docs/environments.md.');
  process.exit(1);
}

const requested = process.argv.slice(2);
const available = readdirSync(DIR)
  .filter((name) => name.endsWith('.mjs'))
  .sort();

const suites = requested.length
  ? requested.map((name) => (name.endsWith('.mjs') ? name : `${name}.mjs`))
  : available;

for (const suite of suites) {
  if (!available.includes(suite)) {
    console.error(`Unknown suite "${suite}". Available: ${available.join(', ')}`);
    process.exit(1);
  }
}

let server;
let baseUrl = process.env.APP_BASE_URL ?? '';

if (!baseUrl && suites.some((suite) => NEEDS_APP.has(suite))) {
  baseUrl = `http://127.0.0.1:${PORT}`;

  if (await isUp(baseUrl)) {
    console.log(`Using the application already listening on ${baseUrl}.`);
  } else {
    console.log(`Starting the application on ${baseUrl} …`);
    // Next's binary directly, rather than `npm run start`. Node 22 refuses to
    // spawn a `.cmd` without a shell (EINVAL), and reaching for `shell: true`
    // to work around that would put a string through a command interpreter for
    // no reason.
    server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--port', String(PORT)], {
      stdio: ['ignore', 'ignore', 'inherit'],
      env: process.env,
    });

    if (!(await waitUntilUp(baseUrl))) {
      console.error(
        `The application did not come up on ${baseUrl}. Run \`npm run build\` first.`,
      );
      server.kill();
      process.exit(1);
    }
  }
}

process.env.APP_BASE_URL = baseUrl;

const results = [];

try {
  for (const suite of suites) {
    console.log(`\n${'='.repeat(60)}\n${suite}\n${'='.repeat(60)}`);
    const code = await run(`${DIR}/${suite}`);
    results.push({ suite, code });
  }
} finally {
  server?.kill();
}

console.log(`\n${'='.repeat(60)}`);
for (const { suite, code } of results) {
  console.log(`  ${code === 0 ? 'PASS' : 'FAIL'}  ${suite}`);
}

const failed = results.filter((r) => r.code !== 0);
console.log(`\n${results.length - failed.length}/${results.length} suites passed`);
process.exit(failed.length === 0 ? 0 : 1);

function run(path) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path], { stdio: 'inherit', env: process.env });
    child.on('close', (code) => resolve(code ?? 1));
  });
}

async function isUp(url) {
  try {
    const response = await fetch(`${url}/de`, { redirect: 'manual' });
    return response.status < 500;
  } catch {
    return false;
  }
}

async function waitUntilUp(url, timeoutMs = 180_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await isUp(url)) return true;
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
  return false;
}
