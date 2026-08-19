'use client';

import { useSyncExternalStore } from 'react';
import { useTranslations } from 'next-intl';
import { IconButton } from '@/components/ui/button';
import { MoonIcon, SunIcon } from '@/components/ui/icons';
import { THEME_STORAGE_KEY } from './theme-script';

type Theme = 'light' | 'dark';

const DARK_QUERY = '(prefers-color-scheme: dark)';

/**
 * Fired when this component changes the theme. The system preference already
 * has an event; an explicit choice does not, so it gets one — that way a
 * single subscription covers both sources.
 */
const THEME_CHANGE_EVENT = 'impact-network:themechange';

function subscribe(onChange: () => void): () => void {
  const media = window.matchMedia(DARK_QUERY);
  media.addEventListener('change', onChange);
  window.addEventListener(THEME_CHANGE_EVENT, onChange);
  return () => {
    media.removeEventListener('change', onChange);
    window.removeEventListener(THEME_CHANGE_EVENT, onChange);
  };
}

/**
 * The theme actually in effect: an explicit choice if one was made (the inline
 * script in `<head>` has already written it to the document by the time this
 * runs), otherwise whatever the system asks for.
 */
function getSnapshot(): Theme {
  const explicit = document.documentElement.dataset.theme;
  if (explicit === 'dark' || explicit === 'light') return explicit;
  return window.matchMedia(DARK_QUERY).matches ? 'dark' : 'light';
}

/** The server cannot know; `null` keeps the button from claiming otherwise. */
function getServerSnapshot(): null {
  return null;
}

/**
 * Dark mode is the secondary theme: the bright interface is the product's
 * default voice. The toggle is an accommodation, not a headline feature, so it
 * lives quietly in the top bar.
 *
 * The document — not React state — holds the theme, because the inline script
 * sets it before React exists. Subscribing to it rather than copying it into
 * state is what keeps the two from disagreeing.
 */
export function ThemeToggle() {
  const t = useTranslations('theme');
  const theme = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  function toggle() {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Storage can be unavailable (private mode, blocked cookies). The theme
      // still applies for this session.
    }
    window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
  }

  // Before hydration the theme is unknown, so the button describes the light
  // default rather than claiming "switch to dark" while already dark.
  const label = theme === 'dark' ? t('switchToLight') : t('switchToDark');

  return (
    <IconButton
      variant="quiet"
      size="sm"
      label={label}
      onClick={toggle}
      suppressHydrationWarning
      icon={theme === 'dark' ? <SunIcon className="size-4" /> : <MoonIcon className="size-4" />}
    />
  );
}
