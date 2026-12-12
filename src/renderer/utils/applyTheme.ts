export const THEME_CSS_CACHE_KEY = 'claude-devtools-theme-css';
export const THEME_STYLE_ID = 'theme-vars';
/** The index.html first-paint script ignores any other version */
export const THEME_CACHE_VERSION = 1;

/** Splash colors for first paint. Plain `#rrggbb` only; index.html checks again. */
export interface ThemeSplash {
  bg: string;
  text: string;
  logo: string;
}

export interface ThemeCacheEntry {
  v: typeof THEME_CACHE_VERSION;
  css: string;
  appearance: 'dark' | 'light';
  splash?: ThemeSplash;
}

const SPLASH_HEX_RE = /^#[0-9a-f]{6}$/;

/** index.html's own splash already matches these two */
const SPLASH_KEEPS_DEFAULT = new Set(['default-dark', 'default-light']);

/**
 * Splash colors from a resolved theme: background, secondary text and raised surface.
 * Undefined for Default Dark and Default Light, and when any value is not plain hex.
 */
export function splashColors(
  themeId: string,
  vars: Record<string, string>
): ThemeSplash | undefined {
  if (SPLASH_KEEPS_DEFAULT.has(themeId)) return undefined;
  const values = new Map(Object.entries(vars));
  const bg = values.get('--color-surface');
  const text = values.get('--color-text-secondary');
  const logo = values.get('--color-surface-raised');
  if (!bg || !text || !logo) return undefined;
  return [bg, text, logo].every((v) => SPLASH_HEX_RE.test(v)) ? { bg, text, logo } : undefined;
}

let revision = 0;

export function applyThemeCss(
  css: string,
  isDarkBackground: boolean,
  doc: Document = document,
  splash?: ThemeSplash
): void {
  let el = doc.getElementById(THEME_STYLE_ID) as HTMLStyleElement | null;
  if (!el) {
    el = doc.createElement('style');
    el.id = THEME_STYLE_ID;
    doc.head.appendChild(el);
  }
  if (el.textContent !== css) el.textContent = css;

  const appearance = isDarkBackground ? 'dark' : 'light';
  const root = doc.documentElement;
  root.dataset.appearance = appearance;
  revision = Math.max(revision, Number(root.dataset.themeRev ?? 0)) + 1;
  root.dataset.themeRev = String(revision);

  try {
    const entry: ThemeCacheEntry = {
      v: THEME_CACHE_VERSION,
      css,
      appearance,
      ...(splash ? { splash } : {}),
    };
    localStorage.setItem(THEME_CSS_CACHE_KEY, JSON.stringify(entry));
  } catch {
    // Storage full or unavailable: drop any stale entry so the next launch
    // does not paint the previous theme, then fall back to index.css defaults
    try {
      localStorage.removeItem(THEME_CSS_CACHE_KEY);
    } catch {
      // Nothing more to do
    }
  }
}
