const DECL_HEAD_RE = /^\s*(--[a-zA-Z0-9-]+)\s*:/;

// Returns [name, value] for a `--name: value` declaration, or null.
// Matches the previous anchored pattern: the value is the trimmed remainder,
// and a whitespace-only remainder yields its last character.
function parseDecl(decl: string): [string, string] | null {
  const head = DECL_HEAD_RE.exec(decl);
  if (!head) return null;
  const rest = decl.slice(head[0].length);
  const trimmed = rest.trim();
  if (trimmed.length > 0) return [head[1], trimmed];
  return rest.length > 0 ? [head[1], rest.slice(-1)] : null;
}

/**
 * Minimal CSS custom-property reader. Reads only innermost `selector { ... }`
 * blocks and only `--name: value` declarations. Used by scripts and tests.
 */
export function parseCssVarBlocks(css: string): Record<string, Record<string, string>> {
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const result: Record<string, Record<string, string>> = {};
  // Each block ends at a `}`. Its selector is the brace-free run before the
  // last `{` in that segment, and its body is everything after that `{`.
  const segments = withoutComments.split('}');
  segments.pop(); // text after the final `}` never closes a block
  for (const segment of segments) {
    const open = segment.lastIndexOf('{');
    if (open === -1) continue;
    const start = segment.slice(0, open).lastIndexOf('{') + 1;
    const rawSelector = segment.slice(start, open);
    if (rawSelector.length === 0) continue;
    const selector = rawSelector.trim().split('\n').pop()!.trim();
    const vars: Record<string, string> = {};
    for (const decl of segment.slice(open + 1).split(';')) {
      const m = parseDecl(decl);
      if (m) vars[m[0]] = m[1].replace(/\s+/g, ' ');
    }
    if (Object.keys(vars).length > 0) result[selector] = { ...result[selector], ...vars };
  }
  return result;
}
