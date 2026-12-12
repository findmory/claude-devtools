// Regenerates the VS Code-derived built-ins from their committed sources.
// Run after changing the importer: pnpm tsx scripts/theme/generate-vscode-builtins.ts
import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

import { parseJsonc } from '../../src/shared/theme/importTheme';
import { VSCODE_BUILTINS } from '../../src/shared/theme/builtins/vscodeBuiltins';
import { importVscodeTheme } from '../../src/shared/theme/importers/vscode';

const root = fileURLToPath(new URL('../..', import.meta.url));
const dir = path.join(root, 'src/shared/theme/builtins');

for (const { id, name, source } of VSCODE_BUILTINS) {
  const text = fs.readFileSync(path.join(dir, 'sources', source), 'utf8');
  const { value, errors } = parseJsonc(text);
  if (errors.length > 0 || typeof value !== 'object' || value === null) {
    throw new Error(`${source}: ${errors.join('; ') || 'not an object'}`);
  }
  const result = importVscodeTheme(value as Record<string, unknown>, { id, name });
  fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify(result.theme, null, 2) + '\n');
  console.log(
    `${id}: ${result.usedKeys.length} keys used, ${result.unmappedCount} unmapped, ${result.warnings.length} warnings`
  );
}
