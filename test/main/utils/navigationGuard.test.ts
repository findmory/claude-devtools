import { describe, expect, it } from 'vitest';

import { isAppNavigation } from '../../../src/main/utils/navigationGuard';

const APP_FILE = 'file:///Applications/App.app/Contents/Resources/renderer/index.html';
const APP_DEV = 'http://localhost:5173/';

describe('isAppNavigation', () => {
  it('allows the same file URL with a different hash', () => {
    expect(isAppNavigation(`${APP_FILE}#/settings`, APP_FILE)).toBe(true);
  });

  it('allows the dev server page with the same path', () => {
    expect(isAppNavigation('http://localhost:5173/?x=1#a', APP_DEV)).toBe(true);
  });

  it('blocks a different local file', () => {
    expect(isAppNavigation('file:///tmp/claude-1/x.html', APP_FILE)).toBe(false);
  });

  it('blocks external https URLs', () => {
    expect(isAppNavigation('https://example.com', APP_FILE)).toBe(false);
  });

  it('blocks invalid URLs', () => {
    expect(isAppNavigation('not a url', APP_FILE)).toBe(false);
    expect(isAppNavigation(APP_FILE, '')).toBe(false);
  });

  it('blocks the same host with a different path', () => {
    expect(isAppNavigation('http://localhost:5173/other.html', APP_DEV)).toBe(false);
  });
});
