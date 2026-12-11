/**
 * IPC Handlers for opening links in a Chrome profile chosen per repository.
 *
 * Handlers:
 * - links:get-state: Chrome profiles on this machine plus saved choices
 * - links:open: Open a URL in a target (system default or a Chrome profile)
 * - links:set-repo-choice: Save or clear a repository's choice
 * - links:set-last-profile: Remember the most recently picked profile
 *
 * The renderer decides whether to ask. Main validates everything it is handed:
 * only http, https and mailto open, and a Chrome profile is used only if it is
 * still listed in Chrome's Local State. Anything else opens the system default.
 */

import {
  listChromeProfiles,
  openInChromeProfile,
  parseOpenableUrl,
} from '@main/utils/chromeProfiles';
import { getErrorMessage } from '@shared/utils/errorHandling';
import { createLogger } from '@shared/utils/logger';
import { type IpcMain, type IpcMainInvokeEvent, shell } from 'electron';

import { ConfigManager } from '../services/infrastructure/ConfigManager';

import type { ChromeProfile, LinkProfilesState, LinkTarget } from '@shared/types/linkProfiles';

const logger = createLogger('IPC:links');

// Channel constants (mirrored in preload/constants/ipcChannels.ts)
const LINKS_GET_STATE = 'links:get-state';
const LINKS_OPEN = 'links:open';
const LINKS_SET_REPO_CHOICE = 'links:set-repo-choice';
const LINKS_SET_LAST_PROFILE = 'links:set-last-profile';

export interface OpenLinkDeps {
  listProfiles: () => Promise<ChromeProfile[]>;
  openInChrome: (profileDir: string, url: string) => Promise<void>;
  openDefault: (url: string) => Promise<void>;
}

const defaultDeps: OpenLinkDeps = {
  listProfiles: listChromeProfiles,
  openInChrome: openInChromeProfile,
  openDefault: (url) => shell.openExternal(url),
};

/** Validates a target sent by the renderer */
export function parseLinkTarget(raw: unknown): LinkTarget | null {
  if (!raw || typeof raw !== 'object') return null;
  const { kind, profileDir } = raw as { kind?: unknown; profileDir?: unknown };
  if (kind === 'system') return { kind: 'system' };
  if (kind === 'chrome' && typeof profileDir === 'string' && profileDir) {
    return { kind: 'chrome', profileDir };
  }
  return null;
}

/**
 * Opens url in target. Falls back to the system default when the target is
 * not a usable Chrome profile, or when launching Chrome fails.
 */
export async function openLinkWithTarget(
  rawUrl: unknown,
  target: LinkTarget,
  deps: OpenLinkDeps = defaultDeps
): Promise<{ success: boolean; error?: string }> {
  const parsed = parseOpenableUrl(rawUrl);
  if (!parsed) {
    logger.error(`links:open - refused URL: ${String(rawUrl)}`);
    return { success: false, error: 'Only http, https, and mailto URLs are allowed' };
  }

  try {
    if (parsed.browser && target.kind === 'chrome') {
      const profiles = await deps.listProfiles();
      if (profiles.some((p) => p.dir === target.profileDir)) {
        try {
          await deps.openInChrome(target.profileDir, parsed.url);
          return { success: true };
        } catch (error) {
          logger.error('links:open - Chrome launch failed, using system default:', error);
        }
      } else {
        logger.warn(
          `links:open - Chrome profile missing, using system default: ${target.profileDir}`
        );
      }
    }

    await deps.openDefault(parsed.url);
    return { success: true };
  } catch (error) {
    logger.error('Error in links:open:', error);
    return { success: false, error: getErrorMessage(error) };
  }
}

async function getLinkProfilesState(): Promise<LinkProfilesState> {
  const profiles = await listChromeProfiles();
  const { links } = ConfigManager.getInstance().getConfig();
  return {
    chromeAvailable: profiles.length > 0,
    profiles,
    repoChoices: links.repoChoices,
    lastProfileDir: links.lastProfileDir,
  };
}

async function handleGetState(): Promise<LinkProfilesState> {
  return getLinkProfilesState();
}

async function handleOpen(
  _event: IpcMainInvokeEvent,
  url: unknown,
  target: unknown
): Promise<{ success: boolean; error?: string }> {
  return openLinkWithTarget(url, parseLinkTarget(target) ?? { kind: 'system' });
}

async function handleSetRepoChoice(
  _event: IpcMainInvokeEvent,
  repositoryId: unknown,
  target: unknown
): Promise<LinkProfilesState> {
  if (typeof repositoryId === 'string' && repositoryId.trim()) {
    ConfigManager.getInstance().setRepoLinkChoice(
      repositoryId,
      target === null ? null : parseLinkTarget(target)
    );
  }
  return getLinkProfilesState();
}

async function handleSetLastProfile(
  _event: IpcMainInvokeEvent,
  profileDir: unknown
): Promise<void> {
  if (typeof profileDir === 'string' && profileDir) {
    ConfigManager.getInstance().setLastLinkProfile(profileDir);
  }
}

export function registerLinkHandlers(ipcMain: IpcMain): void {
  ipcMain.handle(LINKS_GET_STATE, handleGetState);
  ipcMain.handle(LINKS_OPEN, handleOpen);
  ipcMain.handle(LINKS_SET_REPO_CHOICE, handleSetRepoChoice);
  ipcMain.handle(LINKS_SET_LAST_PROFILE, handleSetLastProfile);
}

export function removeLinkHandlers(ipcMain: IpcMain): void {
  ipcMain.removeHandler(LINKS_GET_STATE);
  ipcMain.removeHandler(LINKS_OPEN);
  ipcMain.removeHandler(LINKS_SET_REPO_CHOICE);
  ipcMain.removeHandler(LINKS_SET_LAST_PROFILE);
}
