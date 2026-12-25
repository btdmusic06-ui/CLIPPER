import { useCallback, useEffect, useState } from 'react';

/** The Studio's colour mode: one choice for the Studio and its sign-in card. */
export type StudioTheme = 'dark' | 'light';

const THEME_KEY = 'clipex_theme';
/** The sign-in card kept its own choice under this key before the Studio had a light mode. */
const OLD_THEME_KEY = 'clipper_auth_theme';
const THEME_EVENT = 'clipex-theme-change';

export function readTheme(): StudioTheme {
  try {
    const saved = window.localStorage.getItem(THEME_KEY) ?? window.localStorage.getItem(OLD_THEME_KEY);
    return saved === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

/** The light colours hang off this attribute; see studio-ui.css and index.css. */
export function applyTheme(theme: StudioTheme): void {
  document.documentElement.dataset.studioTheme = theme;
}

function saveTheme(theme: StudioTheme): void {
  try {
    window.localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Storage is off: the choice lasts until the page closes.
  }
  applyTheme(theme);
  window.dispatchEvent(new CustomEvent<StudioTheme>(THEME_EVENT, { detail: theme }));
}

// Set the mode before the first paint, so a light Studio doesn't open dark and then flip.
if (typeof document !== 'undefined') {
  applyTheme(readTheme());
}

export function useStudioTheme(): [StudioTheme, (theme: StudioTheme) => void] {
  const [theme, setThemeState] = useState<StudioTheme>(() =>
    typeof window === 'undefined' ? 'dark' : readTheme(),
  );

  useEffect(() => {
    const onChange = (event: Event) => setThemeState((event as CustomEvent<StudioTheme>).detail);
    // Another window of the Studio changed it.
    const onStorage = (event: StorageEvent) => {
      if (event.key === THEME_KEY) {
        const next = readTheme();
        applyTheme(next);
        setThemeState(next);
      }
    };
    window.addEventListener(THEME_EVENT, onChange);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(THEME_EVENT, onChange);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const setTheme = useCallback((next: StudioTheme) => {
    setThemeState(next);
    saveTheme(next);
  }, []);

  return [theme, setTheme];
}
