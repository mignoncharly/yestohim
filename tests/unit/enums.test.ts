import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import de from '@/locales/de.json';
import en from '@/locales/en.json';
import fr from '@/locales/fr.json';
import * as enums from '@/lib/validation/enums';
import { LOCALES, TAXONOMY_NAMESPACES, type TaxonomyNamespace } from '@/lib/validation/enums';

/**
 * The enum mirror, checked against the migrations rather than against a list.
 *
 * `enums.ts` opens by claiming it is "mirrored 1:1 by PostgreSQL enums" and
 * that "`tests/unit/enums.test.ts` guards the mirror". That file did not
 * exist. `moderation_source` was consequently the one enum never mirrored, the
 * staff queue rendered `MISSING_MESSAGE: staff.source.automated` in every
 * language, and nothing was red.
 *
 * The important design choice here is that the migrations are the input. A
 * test written against a hand-maintained list of expected enums is a second
 * list to forget to update — it would have been written at the same time as
 * the first one and would have had the same hole in it. So this reads
 * `create type … as enum (…)` out of the SQL and asks the TypeScript to
 * account for every value it finds.
 */

const MIGRATIONS = resolve(import.meta.dirname, '../../supabase/migrations');

const CATALOGUES = { de, fr, en } as Record<string, unknown>;

interface PgEnum {
  name: string;
  values: string[];
  file: string;
}

/**
 * Every `create type … as enum` in the migration folder, plus any value added
 * later with `alter type … add value`.
 *
 * A regex over SQL is a blunt instrument and normally the wrong one. It earns
 * its place here because the alternative is a running PostgreSQL — which is
 * exactly what CI could not assume when this was needed, and the whole point
 * of this test is that it runs everywhere `npm test` does.
 */
function readPgEnums(): PgEnum[] {
  const found = new Map<string, PgEnum>();

  for (const file of readdirSync(MIGRATIONS).filter((name) => name.endsWith('.sql')).sort()) {
    const sql = readFileSync(join(MIGRATIONS, file), 'utf8');

    const creates = sql.matchAll(
      /create\s+type\s+public\.(\w+)\s+as\s+enum\s*\(([^)]*)\)/gis,
    );
    for (const match of creates) {
      found.set(match[1]!, {
        name: match[1]!,
        values: [...match[2]!.matchAll(/'([^']+)'/g)].map((value) => value[1]!),
        file,
      });
    }

    const alters = sql.matchAll(
      /alter\s+type\s+public\.(\w+)\s+add\s+value\s+(?:if\s+not\s+exists\s+)?'([^']+)'/gis,
    );
    for (const match of alters) {
      const existing = found.get(match[1]!);
      if (existing && !existing.values.includes(match[2]!)) {
        existing.values.push(match[2]!);
      }
    }
  }

  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
}

const PG_ENUMS = readPgEnums();

/**
 * The TypeScript twin of a PostgreSQL enum, by name.
 *
 * `need_status` → `NEED_STATUSES`, `moderation_source` → `MODERATION_SOURCES`.
 * Both the singular and the naive plural are tried, because English is not
 * consistent about it and neither is this vocabulary — `visibility_level`
 * becomes `VISIBILITY_LEVELS` but `beneficiary_disclosure` stays
 * `BENEFICIARY_DISCLOSURE`.
 */
function twinFor(pgName: string): readonly string[] | null {
  const base = pgName.toUpperCase();
  const candidates = [
    base,
    `${base}S`,
    `${base.replace(/Y$/, 'IE')}S`,
    `${base}ES`,
    // `app_locale` is exported as `LOCALES`: the `app_` prefix exists only to
    // keep the PostgreSQL type out of the way of a built-in name.
    base.replace(/^APP_/, ''),
    `${base.replace(/^APP_/, '')}S`,
  ];

  for (const name of candidates) {
    const value = (enums as Record<string, unknown>)[name];
    if (Array.isArray(value)) return value as readonly string[];
  }
  return null;
}

/**
 * Enums the application vocabulary deliberately does not mirror.
 *
 * The bar is high and the list is meant to stay near-empty: something is only
 * exempt if no code path in `src/` ever names one of its values.
 */
const NOT_MIRRORED: Record<string, string> = {};

function resolveKey(messages: unknown, key: string): unknown {
  return key
    .split('.')
    .reduce<unknown>(
      (node, segment) =>
        node && typeof node === 'object' ? (node as Record<string, unknown>)[segment] : undefined,
      messages,
    );
}

describe('the PostgreSQL ↔ TypeScript enum mirror', () => {
  it('found the migrations at all', () => {
    // A regex that silently matches nothing would make every test below pass.
    expect(PG_ENUMS.length).toBeGreaterThan(15);
  });

  it.each(PG_ENUMS.map((pg) => [pg.name, pg] as const))(
    '%s has a TypeScript twin',
    (name, pg) => {
      if (name in NOT_MIRRORED) return;
      expect(twinFor(name), `no exported constant mirrors public.${name} (${pg.file})`).not.toBe(
        null,
      );
    },
  );

  it.each(PG_ENUMS.map((pg) => [pg.name, pg] as const))(
    '%s has exactly the same values in both',
    (name, pg) => {
      if (name in NOT_MIRRORED) return;
      const twin = twinFor(name);
      if (!twin) return; // reported by the test above

      expect([...twin].sort(), `public.${name} (${pg.file})`).toEqual([...pg.values].sort());
    },
  );
});

/**
 * The second half of the rule, and the one that actually broke.
 *
 * A mirrored enum with no translation is still a `MISSING_MESSAGE` on
 * somebody's screen. `TAXONOMY_NAMESPACES` is where an enum declares that a
 * human reads it, so every namespace listed there must resolve in all three
 * languages — which `i18n.test.ts` also checks, from the other direction.
 * What this adds is the reverse question: a database enum whose values are
 * rendered anywhere must be in that table.
 */
describe('rendered enums are translated', () => {
  const rendered = Object.keys(TAXONOMY_NAMESPACES) as TaxonomyNamespace[];

  it.each(LOCALES)('every namespace resolves in %s', (locale) => {
    const missing: string[] = [];

    for (const namespace of rendered) {
      const node = resolveKey(CATALOGUES[locale], TAXONOMY_NAMESPACES[namespace]);
      if (!node || typeof node !== 'object') missing.push(TAXONOMY_NAMESPACES[namespace]);
    }

    expect(missing).toEqual([]);
  });

  /**
   * The regression guard for defect 2, stated as plainly as it can be.
   *
   * `moderation_source` is a database enum, its values are printed to a
   * moderator, and it was in neither the mirror nor any translation. If
   * somebody removes it from either, this fails.
   */
  it('moderation_source is mirrored and translated', () => {
    const pg = PG_ENUMS.find((candidate) => candidate.name === 'moderation_source');
    expect(pg, 'public.moderation_source is gone from the migrations').toBeDefined();

    for (const value of pg!.values) {
      expect(enums.MODERATION_SOURCES as readonly string[]).toContain(value);

      for (const locale of LOCALES) {
        const key = `${TAXONOMY_NAMESPACES.moderationSource}.${value}`;
        expect(typeof resolveKey(CATALOGUES[locale], key), `${key} (${locale})`).toBe('string');
      }
    }
  });

  /**
   * The reportable subset, checked against the SQL that enforces it.
   *
   * `entity_type` carries eight values and the moderation queue renders six.
   * Before Phase 21 `file_report` accepted all eight, so a report about a
   * `comment` or a `community_member` opened a case that showed a moderator
   * "this content no longer exists" over content that never existed.
   *
   * Two lists now say which six, one in SQL and one in TypeScript, and the
   * only thing worse than one list is two that disagree. So this reads the
   * guard out of the migration rather than restating it.
   */
  it('the six reportable types are the six the database accepts', () => {
    const entityType = PG_ENUMS.find((candidate) => candidate.name === 'entity_type');
    expect(entityType, 'public.entity_type is gone from the migrations').toBeDefined();

    const reportable = enums.REPORTABLE_ENTITY_TYPES as readonly string[];

    for (const value of reportable) {
      expect(entityType!.values, `${value} is not an entity_type`).toContain(value);
    }

    // Not a subset by accident: the two left out are left out on purpose.
    expect(entityType!.values.filter((value) => !reportable.includes(value)).sort()).toEqual([
      'comment',
      'community_member',
    ]);

    const guard = readdirSync(MIGRATIONS)
      .filter((name) => name.endsWith('.sql'))
      .map((name) => readFileSync(join(MIGRATIONS, name), 'utf8'))
      .join('\n')
      .match(/p_entity_type\s+not\s+in\s*\(([^)]*)\)/is);

    expect(guard, 'file_report no longer refuses anything').not.toBeNull();
    expect([...guard![1]!.matchAll(/'([^']+)'/g)].map((match) => match[1]!).sort()).toEqual(
      [...reportable].sort(),
    );
  });
});
