import { readFileSync } from 'node:fs';

/**
 * Where the live suites get their credentials.
 *
 * Every suite used to inline its own eight-line `.env.local` reader, one of
 * them with an absolute Windows path baked in. That was fine while the only
 * place these ran was a laptop with that file on disk. It is the reason none
 * of them could run in CI: a workflow has secrets in the environment and no
 * `.env.local` at all, so the first `readFileSync` threw before a single
 * assertion ran.
 *
 * So: the file when it exists, the environment always, and **the environment
 * wins**. That order is deliberate — a developer with a `.env.local` pointing
 * at their own project can still aim a single run somewhere else without
 * editing the file, and CI never has to care that the file is missing.
 *
 * `.env.local` is gitignored and holds a service-role key. Nothing here prints
 * a value, and nothing here should ever start.
 *
 * @param {string} [path]
 * @returns {Record<string, string | undefined>}
 */
export function loadEnv(path = '.env.local') {
  /** @type {Record<string, string | undefined>} */
  const fromFile = {};

  try {
    for (const line of readFileSync(path, 'utf8').split('\n')) {
      if (!line.includes('=') || line.trimStart().startsWith('#')) continue;
      const index = line.indexOf('=');
      fromFile[line.slice(0, index).trim()] = line
        .slice(index + 1)
        .trim()
        .replace(/^["']|["']$/g, '');
    }
  } catch {
    // No file is a normal state in CI, not an error.
  }

  return { ...fromFile, ...withoutEmpty(process.env) };
}

/**
 * An empty environment variable is a variable that is not set.
 *
 * GitHub Actions writes `SUPABASE_SERVICE_ROLE_KEY=` for a secret that does
 * not exist on a fork's pull request, and an empty string that overrode a real
 * value from the file would be the worst of both.
 *
 * @param {Record<string, string | undefined>} source
 * @returns {Record<string, string | undefined>}
 */
function withoutEmpty(source) {
  return Object.fromEntries(Object.entries(source).filter(([, value]) => value !== ''));
}

/**
 * Reads a value the suite cannot run without, and says which one is missing
 * rather than failing later with `undefined is not a valid URL`.
 *
 * @param {Record<string, string | undefined>} env
 * @param {string} name
 * @returns {string}
 */
export function required(env, name) {
  const value = env[name];
  if (!value) {
    throw new Error(
      `${name} is not set. Put it in .env.local or the environment — see docs/environments.md.`,
    );
  }
  return value;
}

/**
 * True when there is a project to talk to at all.
 *
 * The live suites skip rather than fail without one, which is what lets
 * `npm run verify` stay runnable on a machine that has never been wired to a
 * Supabase project.
 *
 * @param {Record<string, string | undefined>} [env]
 * @returns {boolean}
 */
export function hasProject(env = loadEnv()) {
  return Boolean(env.NEXT_PUBLIC_SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY);
}
