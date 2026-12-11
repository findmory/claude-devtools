/**
 * Minimal CSS custom-property reader. Reads only innermost `selector { ... }`
 * blocks and only `--name: value` declarations. Used by scripts and tests.
 */
export function parseCssVarBlocks(css: string): Record<string, Record<string, string>> {
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const result: Record<string, Record<string, string>> = {};
  const blockRe = /([^{}]+)\{([^{}]*)\}/g;
  let match: RegExpExecArray | null;
  while ((match = blockRe.exec(withoutComments)) !== null) {
    const selector = match[1].trim().split('\n').pop()!.trim();
    const vars: Record<string, string> = {};
    for (const decl of match[2].split(';')) {
      const m = /^\s*(--[a-zA-Z0-9-]+)\s*:\s*([\s\S]+?)\s*$/.exec(decl);
      if (m) vars[m[1]] = m[2].replace(/\s+/g, ' ');
    }
    if (Object.keys(vars).length > 0) result[selector] = { ...result[selector], ...vars };
  }
  return result;
}
