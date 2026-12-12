/**
 * Guard for values interpolated verbatim into a <style> element: pinned variables and fonts.
 * The app has no CSP, so a shared theme could otherwise load a remote URL as a tracking beacon.
 */

const FORBIDDEN_RE = /[{};<>\\@]|\/\*/;
const RESOURCE_FN_RE = /(?:url|image|image-set|cross-fade|element|src)\s*\(/i;

/** True when the value holds an ASCII control character (U+0000-U+001F or U+007F). */
function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

/** True when every quote closes and every paren closes in order. Parens inside quotes are ignored. */
function isBalanced(value: string): boolean {
  let quote: string | null = null;
  let depth = 0;
  for (const ch of value) {
    if (quote !== null) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '(') {
      depth++;
    } else if (ch === ')') {
      depth--;
      if (depth < 0) return false;
    }
  }
  return quote === null && depth === 0;
}

/**
 * Non-empty after trim, at most `max` characters, none of `{ } ; < > \ @` or `/*`,
 * no control characters, no resource-loading functions (`url(`, `image(`, `image-set(`,
 * `-webkit-image-set(`, `cross-fade(`, `element(`, `src(`), balanced quotes and parens.
 */
export function isSafeCssValue(value: string, max: number): boolean {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    value.length <= max &&
    !FORBIDDEN_RE.test(value) &&
    !hasControlChar(value) &&
    !RESOURCE_FN_RE.test(value) &&
    isBalanced(value)
  );
}
