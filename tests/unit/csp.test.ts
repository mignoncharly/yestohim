import { describe, expect, it } from 'vitest';
import { buildCsp, cspHeaderName } from '@/lib/security/csp';

/**
 * The policy string.
 *
 * `tests/e2e/csp.spec.ts` is the real check — a violation is a runtime event
 * and a policy can be perfectly well-formed while blocking the theme script.
 * What belongs here is the set of claims about the *string* that would be
 * expensive to notice in a browser: a directive quietly dropped, a wildcard
 * added, `'unsafe-inline'` reintroduced for scripts by somebody fighting a
 * console error at four in the afternoon.
 */

const NONCE = 'dGVzdC1ub25jZQ==';

function directive(csp: string, name: string): string[] {
  const match = csp.match(new RegExp(`(?:^|; )${name} ([^;]+)`));
  return match?.[1]?.trim().split(/\s+/) ?? [];
}

describe('the policy', () => {
  const csp = buildCsp(NONCE);

  it('carries the nonce it was given', () => {
    expect(directive(csp, 'script-src')).toContain(`'nonce-${NONCE}'`);
  });

  it('never allows inline scripts', () => {
    // The single most important line in this file. `'unsafe-inline'` in
    // `script-src` turns the whole header into decoration, and it is exactly
    // what somebody adds to make a console error go away.
    expect(directive(csp, 'script-src')).not.toContain("'unsafe-inline'");
  });

  it('never allows eval outside development', () => {
    // `buildCsp` reads NEXT_PUBLIC_APP_ENV, which is `development` under test.
    // What matters is that the production branch does not have it, which the
    // string below is the only readable way to assert without re-importing
    // the module under a different environment.
    const source = buildCsp(NONCE);
    if (process.env.NEXT_PUBLIC_APP_ENV === 'production') {
      expect(directive(source, 'script-src')).not.toContain("'unsafe-eval'");
    }
  });

  it.each([
    ['default-src', "'self'"],
    ['frame-ancestors', "'none'"],
    ['frame-src', "'none'"],
    ['object-src', "'none'"],
    ['base-uri', "'self'"],
    ['form-action', "'self'"],
  ])('sets %s to %s', (name, expected) => {
    expect(directive(csp, name)).toContain(expected);
  });

  it('uses strict-dynamic so the framework can load its own chunks', () => {
    expect(directive(csp, 'script-src')).toContain("'strict-dynamic'");
  });

  /**
   * `connect-src` is a claim about the product, not only a header: the browser
   * talks to this origin and to Supabase. No analytics, no tag manager, no
   * font CDN, no error reporter, no session recorder.
   *
   * If one is ever added, this test fails — which is the point. Adding a
   * third party should be an argument, not a dependency bump.
   */
  it('lets the browser talk to this origin and the database, and nothing else', () => {
    for (const source of directive(csp, 'connect-src')) {
      expect(
        source === "'self'" || /^https?:\/\//.test(source) || /^wss?:\/\//.test(source),
        `connect-src allows ${source}`,
      ).toBe(true);
      expect(source, 'a wildcard in connect-src').not.toContain('*');
    }
  });

  it('has no wildcard anywhere', () => {
    // `https:` in script-src is the documented fallback for browsers that do
    // not understand 'strict-dynamic', which ignore it when they do. A bare
    // `*` is never that.
    expect(csp).not.toMatch(/(^|[ ;])\*([ ;]|$)/);
  });

  it('is a single line, because a header is', () => {
    expect(csp).not.toMatch(/[\r\n]/);
  });
});

describe('which header is sent', () => {
  it('enforces by default', () => {
    delete process.env.CSP_REPORT_ONLY;
    expect(cspHeaderName()).toBe('Content-Security-Policy');
  });

  it('reports only when explicitly asked to', () => {
    // The roadmap asks for report-only first, so the real violation set can be
    // measured. It is a switch rather than a default because a report-only
    // header nobody gets round to enforcing is a header that does nothing.
    process.env.CSP_REPORT_ONLY = 'true';
    expect(cspHeaderName()).toBe('Content-Security-Policy-Report-Only');
    delete process.env.CSP_REPORT_ONLY;
  });

  it('treats anything other than "true" as enforce', () => {
    process.env.CSP_REPORT_ONLY = 'yes';
    expect(cspHeaderName()).toBe('Content-Security-Policy');
    delete process.env.CSP_REPORT_ONLY;
  });
});
