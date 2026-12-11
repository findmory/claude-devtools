import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({ shell: { openExternal: vi.fn() } }));

import { openLinkWithTarget, parseLinkTarget } from '../../../src/main/ipc/links';

import type { ChromeProfile } from '../../../src/shared/types/linkProfiles';

const PROFILES: ChromeProfile[] = [
  { dir: 'Default', name: 'Mike' },
  { dir: 'Profile 2', name: 'rev.com' },
];

function makeDeps(overrides: { chromeFails?: boolean } = {}) {
  return {
    listProfiles: vi.fn().mockResolvedValue(PROFILES),
    openInChrome: overrides.chromeFails
      ? vi.fn().mockRejectedValue(new Error('open failed'))
      : vi.fn().mockResolvedValue(undefined),
    openDefault: vi.fn().mockResolvedValue(undefined),
  };
}

describe('openLinkWithTarget', () => {
  it('opens an https link in the saved Chrome profile', async () => {
    const deps = makeDeps();
    const result = await openLinkWithTarget(
      'https://example.com',
      { kind: 'chrome', profileDir: 'Profile 2' },
      deps
    );
    expect(result).toEqual({ success: true });
    expect(deps.openInChrome).toHaveBeenCalledWith('Profile 2', 'https://example.com/');
    expect(deps.openDefault).not.toHaveBeenCalled();
  });

  it('opens in the system default when the target is system', async () => {
    const deps = makeDeps();
    await openLinkWithTarget('https://example.com', { kind: 'system' }, deps);
    expect(deps.openDefault).toHaveBeenCalledWith('https://example.com/');
    expect(deps.openInChrome).not.toHaveBeenCalled();
  });

  it('falls back to the system default when the profile no longer exists', async () => {
    const deps = makeDeps();
    await openLinkWithTarget(
      'https://example.com',
      { kind: 'chrome', profileDir: 'Profile 9' },
      deps
    );
    expect(deps.openInChrome).not.toHaveBeenCalled();
    expect(deps.openDefault).toHaveBeenCalledWith('https://example.com/');
    expect(console.warn).toHaveBeenCalledTimes(1);
    vi.mocked(console.warn).mockClear();
  });

  it('falls back to the system default when launching Chrome fails', async () => {
    const deps = makeDeps({ chromeFails: true });
    const result = await openLinkWithTarget(
      'https://example.com',
      { kind: 'chrome', profileDir: 'Default' },
      deps
    );
    expect(result).toEqual({ success: true });
    expect(deps.openDefault).toHaveBeenCalledWith('https://example.com/');
    expect(console.error).toHaveBeenCalledTimes(1);
    vi.mocked(console.error).mockClear();
  });

  it('sends mailto to the system default even with a Chrome target', async () => {
    const deps = makeDeps();
    await openLinkWithTarget('mailto:a@b.com', { kind: 'chrome', profileDir: 'Default' }, deps);
    expect(deps.openInChrome).not.toHaveBeenCalled();
    expect(deps.openDefault).toHaveBeenCalledWith('mailto:a@b.com');
  });

  it('refuses other schemes', async () => {
    const deps = makeDeps();
    const result = await openLinkWithTarget('file:///etc/passwd', { kind: 'system' }, deps);
    expect(result.success).toBe(false);
    expect(deps.openDefault).not.toHaveBeenCalled();
    expect(deps.openInChrome).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledTimes(1);
    vi.mocked(console.error).mockClear();
  });
});

describe('parseLinkTarget', () => {
  it('accepts system and chrome targets', () => {
    expect(parseLinkTarget({ kind: 'system' })).toEqual({ kind: 'system' });
    expect(parseLinkTarget({ kind: 'chrome', profileDir: 'Profile 2' })).toEqual({
      kind: 'chrome',
      profileDir: 'Profile 2',
    });
  });

  it('rejects malformed targets', () => {
    expect(parseLinkTarget(null)).toBeNull();
    expect(parseLinkTarget({ kind: 'chrome' })).toBeNull();
    expect(parseLinkTarget({ kind: 'chrome', profileDir: '' })).toBeNull();
    expect(parseLinkTarget({ kind: 'firefox' })).toBeNull();
  });
});
