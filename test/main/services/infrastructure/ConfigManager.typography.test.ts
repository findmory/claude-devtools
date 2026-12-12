import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { ConfigManager } from '../../../../src/main/services/infrastructure/ConfigManager';

describe('ConfigManager typography', () => {
  let dir: string;
  let configPath: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cfg-typo-'));
    configPath = path.join(dir, 'config.json');
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  async function load(): Promise<ConfigManager> {
    const manager = new ConfigManager(configPath);
    await manager.initialize();
    return manager;
  }

  it('defaults to the built-in stacks', async () => {
    const manager = await load();
    expect(manager.getConfig().appearance).toEqual({
      themeId: 'default-dark',
      typography: { uiFont: null, codeFont: null },
    });
  });

  it('fills typography for a config saved before it existed and drops unsafe values', async () => {
    fs.writeFileSync(
      configPath,
      JSON.stringify({
        appearance: {
          themeId: 'dracula-classic',
          typography: { uiFont: 'Inter', codeFont: 'url(x)' },
        },
      })
    );
    const manager = await load();
    expect(manager.getConfig().appearance).toEqual({
      themeId: 'dracula-classic',
      typography: { uiFont: 'Inter', codeFont: null },
    });
  });

  it('keeps typography when only the theme changes', async () => {
    const manager = await load();
    manager.updateConfig('appearance', { typography: { uiFont: 'Inter', codeFont: 'Fira Code' } });
    manager.updateConfig('appearance', { themeId: 'light-2026' });
    expect(manager.getConfig().appearance.typography).toEqual({
      uiFont: 'Inter',
      codeFont: 'Fira Code',
    });
  });
});
