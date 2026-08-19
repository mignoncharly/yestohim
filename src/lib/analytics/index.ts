import {
  ANALYTICS_EVENTS,
  type AnalyticsEvent,
  type AnalyticsProperties,
} from './events';

export * from './events';

export interface AnalyticsSink {
  track(event: AnalyticsEvent, properties?: AnalyticsProperties): void;
}

/**
 * Default sink: does nothing in production, logs in development.
 *
 * A real, privacy-respecting provider is chosen in Phase 10 once there is
 * behaviour worth measuring. Wiring the call sites now means that decision is a
 * one-line swap instead of an archaeology exercise across the codebase.
 */
const consoleSink: AnalyticsSink = {
  track(event, properties) {
    if (process.env.NODE_ENV === 'development') {
      console.info(`[analytics] ${event}`, properties ?? {});
    }
  },
};

let sink: AnalyticsSink = consoleSink;

export function setAnalyticsSink(next: AnalyticsSink): void {
  sink = next;
}

export function resetAnalyticsSink(): void {
  sink = consoleSink;
}

/**
 * Records a product-significant event.
 *
 * Unknown event names are dropped rather than forwarded: the registry is the
 * contract, and an ad-hoc event is how vanity metrics get in through the back
 * door.
 */
export function trackEvent(event: AnalyticsEvent, properties?: AnalyticsProperties): void {
  if (!(event in ANALYTICS_EVENTS)) return;
  sink.track(event, properties);
}
