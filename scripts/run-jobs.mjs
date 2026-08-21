#!/usr/bin/env node
/**
 * Runs the background jobs once, by calling the application's job endpoint.
 *
 * A scheduler is the real caller — `pg_cron` with `pg_net`, or whatever the
 * deployment platform offers. This is the way to run them by hand: after a
 * deploy, while watching a queue drain, or in a CI step.
 *
 * Usage:
 *   npm run jobs:run                  screening and retention
 *   npm run jobs:run -- screening     just that one
 *
 * Needs JOBS_SECRET, and an application to talk to. `APP_BASE_URL` points it
 * somewhere other than the local one — a preview deployment, say.
 */

import { loadEnv } from '../tests/setup/env.mjs';

const env = loadEnv();
const secret = env.JOBS_SECRET;
const base = (env.APP_BASE_URL ?? 'http://127.0.0.1:3000').replace(/\/$/, '');

if (!secret) {
  console.error('JOBS_SECRET is not set — the endpoint refuses every caller without it.');
  console.error('See docs/environments.md.');
  process.exit(1);
}

const job = process.argv[2];
const url = `${base}/api/jobs${job ? `?job=${encodeURIComponent(job)}` : ''}`;

const response = await fetch(url, {
  method: 'POST',
  headers: { 'x-jobs-secret': secret },
});

const body = await response.text();

if (!response.ok) {
  console.error(`jobs failed (${response.status}): ${body}`);
  process.exit(1);
}

console.log(body);
