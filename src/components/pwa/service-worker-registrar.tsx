'use client';

import { useEffect } from 'react';

/**
 * Registers the service worker.
 *
 * Only in production: a worker caching build assets across a dev server's
 * recompiles is a debugging session nobody enjoys, and there is no offline
 * story worth having on localhost.
 *
 * Registration is deferred to after load so it never competes with the first
 * paint. Nothing depends on it succeeding — the worker's only jobs are
 * caching static files and serving an offline page, and the product works
 * exactly as well without either.
 */
export function ServiceWorkerRegistrar() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return;
    if (!('serviceWorker' in navigator)) return;

    const register = () => {
      navigator.serviceWorker.register('/service-worker.js').catch(() => {
        // A failed registration costs an offline page and nothing else.
      });
    };

    if (document.readyState === 'complete') {
      register();
    } else {
      window.addEventListener('load', register, { once: true });
      return () => window.removeEventListener('load', register);
    }
  }, []);

  return null;
}
