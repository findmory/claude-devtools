import { describe, expect, it } from 'vitest';

import {
  buildPickerEntries,
  decideLinkAction,
  resolveRepositoryId,
} from '../../../src/renderer/utils/linkOpening';

import type { LinkProfilesState } from '../../../src/shared/types/linkProfiles';

const STATE: LinkProfilesState = {
  chromeAvailable: true,
  profiles: [
    { dir: 'Default', name: 'Mike' },
    { dir: 'Profile 2', name: 'rev.com' },
  ],
  repoChoices: {
    'repo-chrome': { kind: 'chrome', profileDir: 'Profile 2' },
    'repo-system': { kind: 'system' },
    'repo-missing': { kind: 'chrome', profileDir: 'Profile 9' },
  },
  lastProfileDir: 'Profile 2',
};

const URL = 'https://example.com';

describe('decideLinkAction', () => {
  it('asks when the repo has no saved choice', () => {
    expect(decideLinkAction({ url: URL, repositoryId: 'repo-new', state: STATE })).toEqual({
      type: 'ask',
    });
  });

  it('opens in the saved Chrome profile', () => {
    expect(decideLinkAction({ url: URL, repositoryId: 'repo-chrome', state: STATE })).toEqual({
      type: 'open',
      target: { kind: 'chrome', profileDir: 'Profile 2' },
    });
  });

  it('opens in the system default when that is the saved choice', () => {
    expect(decideLinkAction({ url: URL, repositoryId: 'repo-system', state: STATE })).toEqual({
      type: 'open',
      target: { kind: 'system' },
    });
  });

  it('falls back to the system default when the saved profile is missing', () => {
    expect(decideLinkAction({ url: URL, repositoryId: 'repo-missing', state: STATE })).toEqual({
      type: 'open',
      target: { kind: 'system' },
    });
  });

  it('asks on Option-click even with a saved choice', () => {
    expect(
      decideLinkAction({ url: URL, repositoryId: 'repo-chrome', state: STATE, forcePicker: true })
    ).toEqual({ type: 'ask' });
  });

  it('opens the system default without asking when there is no repo', () => {
    const expected = { type: 'open', target: { kind: 'system' } };
    expect(decideLinkAction({ url: URL, repositoryId: null, state: STATE })).toEqual(expected);
    expect(
      decideLinkAction({ url: URL, repositoryId: null, state: STATE, forcePicker: true })
    ).toEqual(expected);
  });

  it('opens the system default when Chrome is unavailable or state is not loaded', () => {
    const expected = { type: 'open', target: { kind: 'system' } };
    const noChrome = { ...STATE, chromeAvailable: false };
    expect(decideLinkAction({ url: URL, repositoryId: 'repo-new', state: noChrome })).toEqual(
      expected
    );
    expect(decideLinkAction({ url: URL, repositoryId: 'repo-new', state: null })).toEqual(expected);
  });

  it('never asks for mailto links', () => {
    expect(
      decideLinkAction({ url: 'mailto:a@b.com', repositoryId: 'repo-new', state: STATE })
    ).toEqual({ type: 'open', target: { kind: 'system' } });
  });
});

describe('resolveRepositoryId', () => {
  const groups = [
    { id: 'repo-a', worktrees: [{ id: '-Users-me-a' }, { id: '-Users-me-a-wt' }] },
    { id: 'repo-b', worktrees: [{ id: '-Users-me-b' }] },
  ];

  it('finds the repository that holds the project as a worktree', () => {
    expect(resolveRepositoryId('-Users-me-a-wt', groups)).toBe('repo-a');
    expect(resolveRepositoryId('-Users-me-b', groups)).toBe('repo-b');
  });

  it('matches a context-suffixed project ID by its base', () => {
    expect(resolveRepositoryId('-Users-me-b::ssh-1', groups)).toBe('repo-b');
  });

  it('returns null when nothing matches or there is no project', () => {
    expect(resolveRepositoryId('-Users-me-c', groups)).toBeNull();
    expect(resolveRepositoryId(undefined, groups)).toBeNull();
  });
});

describe('buildPickerEntries', () => {
  it('lists profiles then the system default, highlighting the last picked profile', () => {
    expect(buildPickerEntries(STATE)).toEqual({
      entries: [
        { label: 'Mike', target: { kind: 'chrome', profileDir: 'Default' } },
        { label: 'rev.com', target: { kind: 'chrome', profileDir: 'Profile 2' } },
        { label: 'System default', target: { kind: 'system' } },
      ],
      initialIndex: 1,
    });
  });

  it('highlights the first entry when the last profile is gone or unset', () => {
    expect(buildPickerEntries({ ...STATE, lastProfileDir: 'Profile 9' }).initialIndex).toBe(0);
    expect(buildPickerEntries({ ...STATE, lastProfileDir: null }).initialIndex).toBe(0);
  });
});
