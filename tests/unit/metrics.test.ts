import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  BETA_METRICS,
  NORTH_STAR_METRICS,
  findMetric,
  rate,
  type LoopStage,
  type MetricRow,
} from '@/lib/analytics';
import { ANALYTICS_EVENTS } from '@/lib/analytics/events';

const MIGRATION = readFileSync(
  'supabase/migrations/20260820130000_staff_beta_metrics.sql',
  'utf8',
);

/**
 * Just the body of `product_metrics`.
 *
 * Scoped deliberately: the same file defines the moderation queue, and
 * `reviewed_by` contains the substring "view". Checking the whole migration
 * for attention-measuring words would fail on the word "review", which is the
 * one place in this product where looking at something is the job.
 */
const METRICS_BODY = (() => {
  const start = MIGRATION.indexOf('function public.product_metrics');
  const end = MIGRATION.indexOf('function public.loop_health');
  expect(start, 'product_metrics moved or was renamed').toBeGreaterThan(-1);
  expect(end, 'loop_health moved or was renamed').toBeGreaterThan(start);
  return MIGRATION.slice(start, end);
})();

/**
 * The analytics registry is the contract; `product_metrics()` is the
 * implementation. They live in different languages in different files, which
 * is exactly the arrangement that drifts silently — an event gets added to the
 * registry, nobody counts it, and the metrics page shows a confident zero.
 */
describe('the metric registry and the SQL function agree', () => {
  const metricNames = [...METRICS_BODY.matchAll(/select '([a-z_]+)'(?:\s+as\s+metric)?,/g)].map(
    (match) => match[1],
  );

  it('emits every event in the registry', () => {
    for (const event of Object.keys(ANALYTICS_EVENTS)) {
      expect(metricNames, `product_metrics() never returns '${event}'`).toContain(event);
    }
  });

  it('emits both North Star metrics', () => {
    for (const metric of NORTH_STAR_METRICS) {
      expect(metricNames).toContain(metric);
    }
  });

  it('emits the beta reach counts', () => {
    for (const metric of BETA_METRICS) {
      expect(metricNames).toContain(metric);
    }
  });

  it('returns nothing the registry has not declared', () => {
    const declared = new Set<string>([
      ...Object.keys(ANALYTICS_EVENTS),
      ...NORTH_STAR_METRICS,
      ...BETA_METRICS,
    ]);
    for (const name of metricNames) {
      expect(declared, `'${name}' is counted but not declared`).toContain(name);
    }
  });
});

/**
 * The prohibition, checked in the one file most likely to break it. A metrics
 * function is where `time_on_page` arrives, and it always arrives for a good
 * reason.
 */
describe('what is deliberately not measured', () => {
  it('counts nothing about attention', () => {
    const forbidden = [
      'viewed',
      'session',
      'scroll',
      'time_spent',
      'dwell',
      'impression',
      'click',
      'visit',
    ];
    const sql = METRICS_BODY.replace(/--[^\n]*/g, '').toLowerCase();
    for (const word of forbidden) {
      expect(sql, `product_metrics() mentions '${word}'`).not.toContain(word);
    }
  });

  it('stores no metric anywhere', () => {
    // Every count is derived at read time. A `create table` holding numbers is
    // the first step to a column somebody sorts people by.
    expect(MIGRATION).not.toMatch(/create table[\s\S]{0,200}(score|metric_value|counter)/i);
  });
});

describe('findMetric', () => {
  const rows: MetricRow[] = [
    { metric: 'resolved_needs', value: 7 },
    { metric: 'need_created', value: 21 },
  ];

  it('reads a metric that is present', () => {
    expect(findMetric(rows, 'resolved_needs')).toBe(7);
  });

  it('reads a missing metric as zero rather than undefined', () => {
    // A non-administrator gets an empty array, and every card on the page has
    // to render something. Zero is the honest answer to "how many, that you
    // are allowed to know about".
    expect(findMetric([], 'resolved_needs')).toBe(0);
  });
});

/**
 * The floor is the guard against the exit trap the roadmap warns about:
 * concluding there is product-market fit because three of four requests went
 * well.
 */
describe('rate', () => {
  const stage = (numerator: number, denominator: number): LoopStage => ({
    stage: 'needs_receiving_help',
    numerator,
    denominator,
  });

  it('refuses to make a percentage out of four requests', () => {
    expect(rate(stage(3, 4))).toBeNull();
  });

  it('reports a rate once there is enough to report', () => {
    expect(rate(stage(7, 10))).toBeCloseTo(0.7);
  });

  it('reports zero as a rate, not as too few', () => {
    // Nothing working is a finding. Hiding it behind "too few" would make the
    // floor a way of never showing bad news.
    expect(rate(stage(0, 40))).toBe(0);
  });

  it('never divides by zero', () => {
    expect(rate(stage(0, 0))).toBeNull();
  });
});
