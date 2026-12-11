// Pins every variable where derivation differs from today's snapshot, so the defaults are exact.
// Safe to rerun: existing pins are dropped and recomputed. Non-pin role overrides are kept.
import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

import { resolveTheme } from '../../src/shared/theme/resolve';
import type { ThemeFile } from '../../src/shared/theme/types';

const root = fileURLToPath(new URL('../..', import.meta.url));
const pairs = [
  ['src/shared/theme/builtins/default-dark.json', 'test/fixtures/theme/default-dark.vars.json'],
  ['src/shared/theme/builtins/default-light.json', 'test/fixtures/theme/default-light.vars.json'],
] as const;

for (const [themePath, snapshotPath] of pairs) {
  const theme = JSON.parse(fs.readFileSync(path.join(root, themePath), 'utf8')) as ThemeFile;
  const snapshot = JSON.parse(fs.readFileSync(path.join(root, snapshotPath), 'utf8')) as Record<
    string,
    string
  >;
  const roles = Object.fromEntries(
    Object.entries(theme.roles ?? {}).filter(([k]) => !k.startsWith('--'))
  );
  const derived = resolveTheme({ ...theme, roles }).vars;
  const pins = Object.fromEntries(
    Object.keys(snapshot)
      .sort()
      .filter((k) => derived[k] !== snapshot[k])
      .map((k) => [k, snapshot[k]])
  );
  theme.roles = { ...roles, ...pins };
  fs.writeFileSync(path.join(root, themePath), JSON.stringify(theme, null, 2) + '\n');
  console.log(`${theme.id}: ${Object.keys(pins).length} pinned of ${Object.keys(snapshot).length}`);
}
