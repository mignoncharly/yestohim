import type { SupabaseClient } from '@supabase/supabase-js';
import {
  ANALYTICS_EVENTS,
  type AnalyticsEvent,
  type AnalyticsProperties,
} from './events';
import type { Database } from '@/types/database';

export * from './events';

/**
 * Phase 1 left this module holding a registry and a placeholder, with the note
 * that Phase 10 would choose "a real, privacy-respecting provider". This is
 * that decision, and it is to choose none.
 *
 * Every event in the registry describes something that already happened in a
 * table. A Need was created; there is a row. Help was accepted; the row has an
 * `accepted_at`. Somebody replicated an initiative; there is a link between two
 * stories. Shipping a tracking pipeline alongside that would not measure
 * anything new — it would only create a second, weaker copy of the same facts,
 * outside the policies protecting the first copy, on somebody else's servers.
 *
 * So measurement is `product_metrics()`: counting rows we already hold, at the
 * moment somebody asks. Nothing is collected, nothing is sent, there is no
 * analytics store to breach and nothing to opt out of that is not simply the
 * product itself. The cost is real and worth naming — no funnels, no session
 * replay, no way to see where somebody hesitated. For a product whose first
 * principle is that people are not the raw material, that is the right trade.
 *
 * The registry stays because it is still the contract: `product_metrics()`
 * emits one row per name below, and a unit test fails if the two drift apart.
 */

export const METRICS_FUNCTION = 'product_metrics' as const;
export const LOOP_HEALTH_FUNCTION = 'loop_health' as const;

/** The two headline numbers, reported alongside the registry's events. */
export const NORTH_STAR_METRICS = ['resolved_needs', 'meaningful_impact_actions'] as const;

/** Beta reach, so "did the people we invited arrive" is answerable. */
export const BETA_METRICS = ['beta_invited', 'beta_claimed'] as const;

export type MetricName =
  | AnalyticsEvent
  | (typeof NORTH_STAR_METRICS)[number]
  | (typeof BETA_METRICS)[number];

export interface MetricRow {
  metric: MetricName;
  value: number;
}

export interface LoopStage {
  stage: string;
  numerator: number;
  denominator: number;
}

export interface MetricsWindow {
  from: Date;
  to: Date;
}

/** The last 30 days, the window a beta is actually judged over. */
export function defaultWindow(now: Date = new Date()): MetricsWindow {
  const from = new Date(now);
  from.setDate(from.getDate() - 30);
  return { from, to: now };
}

/**
 * Reads the counts.
 *
 * Returns an empty array for anybody who is not an administrator — the
 * function filters rather than throws, so a non-administrator sees no numbers
 * instead of a message telling them numbers exist.
 */
export async function readProductMetrics(
  supabase: SupabaseClient<Database>,
  window: MetricsWindow = defaultWindow(),
): Promise<MetricRow[]> {
  const { data, error } = await supabase.rpc(METRICS_FUNCTION, {
    p_from: window.from.toISOString(),
    p_to: window.to.toISOString(),
  });
  if (error) return [];
  return (data ?? []) as MetricRow[];
}

export async function readLoopHealth(
  supabase: SupabaseClient<Database>,
  window: MetricsWindow = defaultWindow(),
): Promise<LoopStage[]> {
  const { data, error } = await supabase.rpc(LOOP_HEALTH_FUNCTION, {
    p_from: window.from.toISOString(),
    p_to: window.to.toISOString(),
  });
  if (error) return [];
  return (data ?? []) as LoopStage[];
}

/**
 * A ratio, with the denominator kept in view.
 *
 * Returns null rather than zero below a floor of ten, because a percentage
 * over four requests is not a rate, it is an anecdote wearing a percent sign —
 * and the whole point of the beta gate is to stop us reading traction into
 * numbers this small.
 */
export function rate(stage: LoopStage, floor = 10): number | null {
  if (stage.denominator < floor) return null;
  return stage.numerator / stage.denominator;
}

export function findMetric(rows: MetricRow[], metric: MetricName): number {
  return rows.find((row) => row.metric === metric)?.value ?? 0;
}

/**
 * Kept for the one thing counting rows cannot do: notice that somebody
 * abandoned a form. It sends nowhere in production, on purpose. If a call site
 * ever needs it, the decision above has to be reopened deliberately rather
 * than by importing a function that quietly already works.
 */
export function trackEvent(event: AnalyticsEvent, properties?: AnalyticsProperties): void {
  if (!(event in ANALYTICS_EVENTS)) return;
  if (process.env.NODE_ENV === 'development') {
    console.info(`[analytics] ${event}`, properties ?? {});
  }
}
