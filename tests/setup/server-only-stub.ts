/**
 * Stands in for the `server-only` package under Vitest.
 *
 * That package throws on import outside a React Server Component, which is
 * exactly what it is for — it is the guard that stops a module holding the
 * service-role key or the OpenAI key from being bundled into the browser.
 *
 * The guard must stay in the real build, so it is aliased here rather than
 * removed from the modules that carry it. Only the `live` project uses this
 * alias, and only to exercise code that would otherwise be untestable outside
 * a running Next server.
 */
export {};
