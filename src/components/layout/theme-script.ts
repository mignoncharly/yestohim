/**
 * Theme persistence, kept outside the client component on purpose.
 *
 * The root layout is a Server Component and needs `THEME_INIT_SCRIPT`; every
 * export of a `'use client'` module becomes a client reference when imported
 * from the server, so these two constants live in a plain module that both
 * sides can read.
 */

export const THEME_STORAGE_KEY = 'impact-network:theme';

/**
 * Inline script that applies the stored theme before the first paint.
 *
 * Rendered in `<head>`; without it the page flashes light before React
 * hydrates. Kept deliberately tiny and dependency-free. When nothing is
 * stored, no attribute is written and the CSS media query decides — an
 * explicit choice is the only thing that overrides the system preference.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem('${THEME_STORAGE_KEY}');if(t==='dark'||t==='light'){document.documentElement.dataset.theme=t;}}catch(e){}})();`;
