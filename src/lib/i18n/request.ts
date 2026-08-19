import { hasLocale, type IntlErrorCode } from 'next-intl';
import { getRequestConfig } from 'next-intl/server';
import { routing } from './routing';

/**
 * Request-scoped i18n configuration.
 *
 * Missing keys are a build-quality problem, not a runtime nicety: in
 * development an absent translation throws so it is impossible to ship a
 * screen that is only half translated. In production the same situation
 * degrades to the key name and a logged error, because a missing string must
 * never take a page down for a real user.
 */
export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;

  const messages = (await import(`../../locales/${locale}.json`)).default;

  return {
    locale,
    messages,
    // Europe/Berlin keeps server-rendered dates stable across deployments;
    // per-user time zones arrive with the profile in Phase 2.
    timeZone: 'Europe/Berlin',
    now: new Date(),
    onError(error: { code: IntlErrorCode; message?: string }) {
      if (process.env.NODE_ENV === 'development') {
        throw error;
      }
      console.error(`[i18n] ${error.code}: ${error.message ?? ''}`);
    },
    getMessageFallback({ key, namespace }: { key: string; namespace?: string }) {
      return [namespace, key].filter(Boolean).join('.');
    },
  };
});
