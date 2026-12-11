/**
 * Chrome profiles on macOS: list them from Chrome's Local State file and open
 * a URL in a chosen one.
 *
 * Chrome takes the profile as a launch flag. `open -n` starts a new invocation
 * so the flag still reaches Chrome when it is already running; Chrome hands the
 * URL to its existing process.
 */

import { execFile } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import type { ChromeProfile } from '@shared/types/linkProfiles';

const CHROME_APP_NAME = 'Google Chrome';
/** Absolute path so PATH cannot swap the binary */
const OPEN_BIN = '/usr/bin/open';
const CHROME_APP_PATHS = [
  '/Applications/Google Chrome.app',
  path.join(os.homedir(), 'Applications', 'Google Chrome.app'),
];
const LOCAL_STATE_PATH = path.join(
  os.homedir(),
  'Library',
  'Application Support',
  'Google',
  'Chrome',
  'Local State'
);

/** Chrome profile folders are plain names like "Default" or "Profile 2" */
const SAFE_PROFILE_DIR = /^[\w .-]+$/;

function isSafeProfileDir(dir: string): boolean {
  return SAFE_PROFILE_DIR.test(dir) && dir !== '.' && dir !== '..' && !dir.includes('..');
}

function profileSortKey(dir: string): number {
  if (dir === 'Default') return -1;
  const match = /^Profile (\d+)$/.exec(dir);
  return match ? Number(match[1]) : Number.MAX_SAFE_INTEGER;
}

/**
 * Lists profiles from parsed Local State JSON. Default comes first, then
 * "Profile N" by number. Malformed input returns an empty list.
 */
export function parseChromeProfiles(localState: unknown): ChromeProfile[] {
  if (!localState || typeof localState !== 'object') return [];
  const profile = (localState as { profile?: unknown }).profile;
  if (!profile || typeof profile !== 'object') return [];
  const infoCache = (profile as { info_cache?: unknown }).info_cache;
  if (!infoCache || typeof infoCache !== 'object') return [];

  const profiles: ChromeProfile[] = [];
  for (const [dir, info] of Object.entries(infoCache as Record<string, unknown>)) {
    if (!isSafeProfileDir(dir)) continue;
    const name =
      info && typeof info === 'object' && typeof (info as { name?: unknown }).name === 'string'
        ? (info as { name: string }).name.trim()
        : '';
    profiles.push({ dir, name: name || dir });
  }

  return profiles.sort(
    (a, b) => profileSortKey(a.dir) - profileSortKey(b.dir) || a.dir.localeCompare(b.dir)
  );
}

export function findChromeProfile(
  profiles: ChromeProfile[],
  profileDir: string
): ChromeProfile | null {
  return profiles.find((p) => p.dir === profileDir) ?? null;
}

/** Arguments for /usr/bin/open that open url in the given Chrome profile */
export function buildChromeOpenArgs(profileDir: string, url: string): string[] {
  return ['-na', CHROME_APP_NAME, '--args', `--profile-directory=${profileDir}`, url];
}

/**
 * Validates a URL the renderer asked to open. Returns the normalized URL and
 * whether it is a browser link (http/https), or null if it may not be opened.
 */
export function parseOpenableUrl(raw: unknown): { url: string; browser: boolean } | null {
  if (typeof raw !== 'string') return null;
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return null;
  }
  const protocol = parsed.protocol.toLowerCase();
  if (protocol === 'http:' || protocol === 'https:') {
    return { url: parsed.toString(), browser: true };
  }
  if (protocol === 'mailto:') {
    return { url: parsed.toString(), browser: false };
  }
  return null;
}

/**
 * Chrome profiles on this machine. Empty unless on macOS with Chrome installed.
 * Read fresh on every call so new or deleted profiles show up right away.
 */
export async function listChromeProfiles(): Promise<ChromeProfile[]> {
  if (process.platform !== 'darwin') return [];
  const installed = CHROME_APP_PATHS.some((p) => fs.existsSync(p));
  if (!installed) return [];
  try {
    const content = await fs.promises.readFile(LOCAL_STATE_PATH, 'utf8');
    return parseChromeProfiles(JSON.parse(content));
  } catch {
    return [];
  }
}

/** Opens url in a Chrome profile. Rejects if `open` fails. */
export function openInChromeProfile(profileDir: string, url: string): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(OPEN_BIN, buildChromeOpenArgs(profileDir, url), (error) => {
      if (error) reject(new Error(error.message));
      else resolve();
    });
  });
}
