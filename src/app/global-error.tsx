'use client';

import { useEffect } from 'react';
import { routing } from '@/lib/i18n/routing';

/**
 * Last-resort boundary: the root layout itself failed, so there is no locale,
 * no translations and no shell to render into.
 *
 * Everything here is therefore deliberately hardcoded, in the default
 * language, with inline styles rather than component imports — this file must
 * work when the rest of the application does not. It is the one place in the
 * codebase exempt from the "no hardcoded copy" rule, and the exemption ends at
 * this file.
 */
const FALLBACK_COPY = {
  de: {
    title: 'Etwas ist schiefgelaufen',
    description: 'Die Anwendung konnte nicht geladen werden. Bitte lade die Seite neu.',
    action: 'Neu laden',
  },
  fr: {
    title: "Quelque chose s'est mal passé",
    description: "L'application n'a pas pu se charger. Merci de recharger la page.",
    action: 'Recharger',
  },
  en: {
    title: 'Something went wrong',
    description: 'The application failed to load. Please reload the page.',
    action: 'Reload',
  },
} as const;

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[app] unhandled root error', error.digest ?? error.message);
  }, [error]);

  const copy = FALLBACK_COPY[routing.defaultLocale];

  return (
    <html lang={routing.defaultLocale}>
      <body>
        <main
          style={{
            minHeight: '100dvh',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.75rem',
            padding: '2rem',
            textAlign: 'center',
            fontFamily: 'system-ui, sans-serif',
          }}
        >
          <h1 style={{ fontSize: '1.25rem', fontWeight: 600 }}>{copy.title}</h1>
          <p style={{ maxWidth: '32rem' }}>{copy.description}</p>
          <button
            type="button"
            onClick={reset}
            style={{
              marginTop: '0.5rem',
              minHeight: '2.75rem',
              padding: '0 1rem',
              borderRadius: '0.625rem',
              border: '1px solid currentColor',
              background: 'transparent',
              font: 'inherit',
              cursor: 'pointer',
            }}
          >
            {copy.action}
          </button>
        </main>
      </body>
    </html>
  );
}
