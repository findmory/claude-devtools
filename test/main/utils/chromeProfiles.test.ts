import { describe, expect, it } from 'vitest';

import {
  buildChromeOpenArgs,
  findChromeProfile,
  parseChromeProfiles,
  parseOpenableUrl,
} from '../../../src/main/utils/chromeProfiles';

// Shape of Chrome's ~/Library/Application Support/Google/Chrome/Local State
const LOCAL_STATE = {
  browser: { last_redo_version: '1' },
  profile: {
    info_cache: {
      'Profile 2': { name: 'rev.com', active_time: 1 },
      Default: { name: 'Mike', active_time: 2 },
      'Profile 10': { name: 'Canela', active_time: 3 },
      'Profile 1': { name: 'goknowhere.com', active_time: 4 },
    },
  },
};

describe('parseChromeProfiles', () => {
  it('lists profiles with folder and display name, Default first then by folder number', () => {
    expect(parseChromeProfiles(LOCAL_STATE)).toEqual([
      { dir: 'Default', name: 'Mike' },
      { dir: 'Profile 1', name: 'goknowhere.com' },
      { dir: 'Profile 2', name: 'rev.com' },
      { dir: 'Profile 10', name: 'Canela' },
    ]);
  });

  it('uses the folder name when a profile has no display name', () => {
    const state = { profile: { info_cache: { 'Profile 3': {} } } };
    expect(parseChromeProfiles(state)).toEqual([{ dir: 'Profile 3', name: 'Profile 3' }]);
  });

  it('returns an empty list for missing or malformed data', () => {
    expect(parseChromeProfiles(null)).toEqual([]);
    expect(parseChromeProfiles('nope')).toEqual([]);
    expect(parseChromeProfiles({})).toEqual([]);
    expect(parseChromeProfiles({ profile: { info_cache: 'x' } })).toEqual([]);
  });

  it('skips folder names that could escape the Chrome user data folder', () => {
    const state = { profile: { info_cache: { '../evil': { name: 'x' }, 'a/b': { name: 'y' } } } };
    expect(parseChromeProfiles(state)).toEqual([]);
  });
});

describe('findChromeProfile', () => {
  const profiles = parseChromeProfiles(LOCAL_STATE);

  it('finds a profile by folder name', () => {
    expect(findChromeProfile(profiles, 'Profile 2')).toEqual({ dir: 'Profile 2', name: 'rev.com' });
  });

  it('returns null for a folder that is not listed', () => {
    expect(findChromeProfile(profiles, 'Profile 9')).toBeNull();
    expect(findChromeProfile(profiles, '../Default')).toBeNull();
  });
});

describe('buildChromeOpenArgs', () => {
  it('opens a new Chrome invocation so --args reaches a running Chrome', () => {
    expect(buildChromeOpenArgs('Profile 2', 'https://example.com/a?b=1')).toEqual([
      '-na',
      'Google Chrome',
      '--args',
      '--profile-directory=Profile 2',
      'https://example.com/a?b=1',
    ]);
  });
});

describe('parseOpenableUrl', () => {
  it('accepts http and https as browser links', () => {
    expect(parseOpenableUrl('https://example.com')).toEqual({
      url: 'https://example.com/',
      browser: true,
    });
    expect(parseOpenableUrl('HTTP://example.com/x')).toEqual({
      url: 'http://example.com/x',
      browser: true,
    });
  });

  it('accepts mailto but not as a browser link', () => {
    expect(parseOpenableUrl('mailto:a@b.com')).toEqual({ url: 'mailto:a@b.com', browser: false });
  });

  it('rejects other schemes and invalid input', () => {
    expect(parseOpenableUrl('file:///etc/passwd')).toBeNull();
    expect(parseOpenableUrl('javascript:alert(1)')).toBeNull();
    expect(parseOpenableUrl('not a url')).toBeNull();
    expect(parseOpenableUrl(42)).toBeNull();
  });
});
