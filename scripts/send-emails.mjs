#!/usr/bin/env node
/**
 * Drains the email outbox once, by invoking the `send-emails` Edge Function.
 *
 * The function is where the work happens — this is only a way to run it by
 * hand from a laptop or a CI step while Phase 19's scheduler does not exist
 * yet. Nothing here holds a service-role key or touches the queue directly:
 * one sender, one code path, one place a duplicate could come from.
 *
 * Usage:
 *   npm run email:send
 *
 * Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (or, when the
 * function was deployed with a sender secret, EMAIL_SENDER_SECRET) in the
 * environment. See docs/environments.md.
 */

import { readFileSync } from 'node:fs';

// Same minimal .env.local reader the live tests use: no dependency, and it
// leaves anything already in the environment alone.
try {
  for (const line of readFileSync('.env.local', 'utf8').split('\n')) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (match && !process.env[match[1]]) {
      process.env[match[1]] = match[2].replace(/^["']|["']$/g, '');
    }
  }
} catch {
  // No .env.local is fine — the values may come from the shell or from CI.
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url) {
  console.error('NEXT_PUBLIC_SUPABASE_URL is not set.');
  process.exit(1);
}

const headers = { 'Content-Type': 'application/json' };
if (serviceKey) headers.Authorization = `Bearer ${serviceKey}`;
if (process.env.EMAIL_SENDER_SECRET) {
  headers['x-sender-secret'] = process.env.EMAIL_SENDER_SECRET;
}

const response = await fetch(`${url.replace(/\/$/, '')}/functions/v1/send-emails`, {
  method: 'POST',
  headers,
});

const body = await response.text();

if (!response.ok) {
  console.error(`send-emails failed (${response.status}): ${body}`);
  process.exit(1);
}

console.log(body);
