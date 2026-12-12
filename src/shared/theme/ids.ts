/** Theme ids: lowercase letters, digits and hyphens, starting with a letter or digit, at most 64 characters. */
export const THEME_ID_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;

const SLUG_MAX = 56;

export function isValidThemeId(id: unknown): id is string {
  return typeof id === 'string' && THEME_ID_RE.test(id);
}

/**
 * Turns a display name into a theme id that is not in `taken`.
 * "Dracula (Pro)!" -> "dracula-pro". Adds -2, -3 ... on collision.
 * Pass built-in ids in `taken` so they are never reused.
 */
export function slugifyThemeId(name: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  let base = name
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .join('-')
    .slice(0, SLUG_MAX);
  while (base.endsWith('-')) base = base.slice(0, -1);
  if (base.length === 0) base = 'theme';
  if (!used.has(base)) return base;
  let n = 2;
  while (used.has(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}
