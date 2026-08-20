/**
 * Environment configuration.
 *
 * Two deliberate properties:
 *
 *  1. The application boots without Supabase credentials. A developer who has
 *     just cloned the repository gets a working, localized, responsive shell
 *     instead of a crash — data-backed features check `isSupabaseConfigured()`
 *     and degrade to an explanatory empty state.
 *  2. Server-only secrets are read through `serverEnv()`, which is never
 *     reachable from a Client Component. `NEXT_PUBLIC_*` values are read
 *     statically so that Next can inline them.
 */

import { z } from 'zod';

const publicSchema = z.object({
  NEXT_PUBLIC_SITE_URL: z.url().default('http://localhost:3000'),
  NEXT_PUBLIC_APP_ENV: z.enum(['development', 'staging', 'production']).default('development'),
  NEXT_PUBLIC_SUPABASE_URL: z.url().optional(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(20).optional(),
});

/**
 * Statically referenced so the Next compiler can inline the values. Do not
 * rewrite this as a loop over `process.env`.
 */
const parsedPublic = publicSchema.safeParse({
  NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
  NEXT_PUBLIC_APP_ENV: process.env.NEXT_PUBLIC_APP_ENV,
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
});

if (!parsedPublic.success) {
  // Fail loudly and early: a misconfigured public environment produces broken
  // canonical URLs and auth redirects, which are hard to diagnose later.
  throw new Error(
    `Invalid public environment configuration:\n${z.prettifyError(parsedPublic.error)}`,
  );
}

export const publicEnv = parsedPublic.data;

export const isProduction = publicEnv.NEXT_PUBLIC_APP_ENV === 'production';

/** True when the browser-side Supabase client can be constructed. */
export function isSupabaseConfigured(): boolean {
  return Boolean(publicEnv.NEXT_PUBLIC_SUPABASE_URL && publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

/** Narrowed accessor so call sites do not repeat the undefined checks. */
export function requireSupabasePublicConfig(): { url: string; anonKey: string } {
  const url = publicEnv.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error(
      'Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY (see .env.example).',
    );
  }
  return { url, anonKey };
}

const serverSchema = z.object({
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20),
});

/**
 * Server-only secrets. Throws if called where the secret is absent, which is
 * the correct behaviour: the caller is doing privileged work.
 */
export function serverEnv(): z.infer<typeof serverSchema> {
  const parsed = serverSchema.safeParse({
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  });
  if (!parsed.success) {
    throw new Error(
      `Missing server environment configuration:\n${z.prettifyError(parsed.error)}`,
    );
  }
  return parsed.data;
}

/**
 * The model provider's key, or null.
 *
 * Deliberately not part of `serverSchema`, and deliberately not a throw. Every
 * AI path in this product is optional by design: the assistant returns no
 * suggestions and the screener reports `unavailable`, which opens a case for a
 * human rather than recording a pass. A deployment without this key is a
 * deployment with less help and no less safety, and it should keep running.
 *
 * What it is not allowed to be is *invisible*. Until Phase 17 the key was read
 * straight from `process.env` in two modules and appeared in neither
 * `.env.example` nor here, so a deployment that had simply forgotten it
 * degraded silently and looked identical to one that had chosen to. This is
 * the single place that reads it, and `aiConfigured()` is how a caller — or an
 * operator, through the staff metrics — can ask.
 */
export function openAiKey(): string | null {
  const key = process.env.OPENAI_API_KEY?.trim();
  return key ? key : null;
}

/** Whether the AI paths can do anything at all. */
export function aiConfigured(): boolean {
  return openAiKey() !== null;
}

/** Absolute URL builder for canonical links, OG tags and auth redirects. */
export function absoluteUrl(path: string): string {
  const base = publicEnv.NEXT_PUBLIC_SITE_URL.replace(/\/$/, '');
  return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}
