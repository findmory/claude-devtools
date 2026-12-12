import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { ConfigManager } from '../../../../src/main/services/infrastructure/ConfigManager';

describe('ConfigManager link choices', () => {
  let dir: string;
  let configPath: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cfg-links-'));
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

  it('starts with no saved choices', async () => {
    const manager = await load();
    expect(manager.getConfig().links).toEqual({ repoChoices: {}, lastProfileDir: null });
  });

  it('fills in the links section for a config saved before it existed', async () => {
    fs.writeFileSync(configPath, JSON.stringify({ general: { launchAtLogin: true } }));
    const manager = await load();
    expect(manager.getConfig().links).toEqual({ repoChoices: {}, lastProfileDir: null });
    expect(manager.getConfig().general.launchAtLogin).toBe(true);
  });

  it('saves, replaces, and clears a repo choice, and persists it', async () => {
    const manager = await load();
    manager.setRepoLinkChoice('repo-a', { kind: 'chrome', profileDir: 'Profile 2' });
    manager.setRepoLinkChoice('repo-b', { kind: 'system' });
    expect(manager.getConfig().links.repoChoices).toEqual({
      'repo-a': { kind: 'chrome', profileDir: 'Profile 2' },
      'repo-b': { kind: 'system' },
    });

    manager.setRepoLinkChoice('repo-a', null);
    expect(manager.getConfig().links.repoChoices).toEqual({ 'repo-b': { kind: 'system' } });

    const reloaded = await load();
    expect(reloaded.getConfig().links.repoChoices).toEqual({ 'repo-b': { kind: 'system' } });
  });

  it('ignores an empty repo ID', async () => {
    const manager = await load();
    manager.setRepoLinkChoice('  ', { kind: 'system' });
    expect(manager.getConfig().links.repoChoices).toEqual({});
  });

  it('remembers the last picked profile', async () => {
    const manager = await load();
    manager.setLastLinkProfile('Profile 4');
    const reloaded = await load();
    expect(reloaded.getConfig().links.lastProfileDir).toBe('Profile 4');
  });
});
