export const THEME_CSS_CACHE_KEY = 'claude-devtools-theme-css';
export const THEME_STYLE_ID = 'theme-vars';

let revision = 0;

export function applyThemeCss(
  css: string,
  isDarkBackground: boolean,
  doc: Document = document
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
    localStorage.setItem(THEME_CSS_CACHE_KEY, JSON.stringify({ css, appearance }));
  } catch {
    // Storage full or unavailable: first paint falls back to index.css defaults
  }
}
