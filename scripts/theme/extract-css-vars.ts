// One-off: snapshot today's theme variables. Run before index.css loses `:root.light` (Task 8).
import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

import { parseCssVarBlocks } from '../../src/shared/theme/cssVarParser';

const root = fileURLToPath(new URL('../..', import.meta.url));
const css = fs.readFileSync(path.join(root, 'src/renderer/index.css'), 'utf8');
const blocks = parseCssVarBlocks(css);
const dark = blocks[':root'];
const light = { ...dark, ...blocks[':root.light'] };
const outDir = path.join(root, 'test/fixtures/theme');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'default-dark.vars.json'), JSON.stringify(dark, null, 2) + '\n');
fs.writeFileSync(path.join(outDir, 'default-light.vars.json'), JSON.stringify(light, null, 2) + '\n');
console.log(`dark: ${Object.keys(dark).length} vars, light: ${Object.keys(light).length} vars`);
