/**
 * IPC Handlers for Utility Operations.
 *
 * Handlers:
 * - shell:openPath: Opens a folder or file in the system's default application
 * - read-claude-md-files: Reads all global CLAUDE.md files for a project
 * - read-directory-claude-md: Reads a specific directory's CLAUDE.md file
 * - read-mentioned-file: Validates mentioned files for context injection
 * - file:check-viewable: Which mentioned paths the file viewer can show
 * - file:read-text: Reads a viewable file as text
 * - file:watch / file:unwatch: Watch the file open in the viewer (events on file:changed)
 */

import { createLogger } from '@shared/utils/logger';
import { app, type IpcMain, type IpcMainInvokeEvent, shell } from 'electron';
import * as fs from 'fs';

import { type ClaudeMdFileInfo, readAgentConfigs, readAllClaudeMdFiles, readDirectoryClaudeMd } from '../services';
import { checkViewableMany, readTextFile, resolveViewerPath } from '../utils/fileViewer';
import { FileViewWatchRegistry } from '../utils/fileViewWatcher';
import { validateFilePath, validateOpenPath } from '../utils/pathValidation';
import { countTokens } from '../utils/tokenizer';

import type { AgentConfig, FileViewability, ReadTextFileResult } from '@shared/types/api';

const logger = createLogger('IPC:utility');

// Channel constants (mirrored from preload/constants/ipcChannels.ts to respect
// module boundaries; main process cannot import from preload).
const FILE_CHECK_VIEWABLE = 'file:check-viewable';
const FILE_READ_TEXT = 'file:read-text';
const FILE_WATCH = 'file:watch';
const FILE_UNWATCH = 'file:unwatch';
const FILE_CHANGED = 'file:changed';

/** Watchers for files open in the viewer pane */
const fileViewWatchers = new FileViewWatchRegistry();

/** Per watch id: removes its 'destroyed' listener from the window, so unwatch leaves nothing behind */
const fileWatchCleanups = new Map<string, () => void>();

function stopFileWatch(id: string): void {
  fileWatchCleanups.get(id)?.();
  fileWatchCleanups.delete(id);
  fileViewWatchers.unwatch(id);
}

function toProjectRoot(projectRoot: unknown): string | null {
  return typeof projectRoot === 'string' && projectRoot ? projectRoot : null;
}

/**
 * Registers all utility-related IPC handlers.
 */
export function registerUtilityHandlers(ipcMain: IpcMain): void {
  ipcMain.handle('get-app-version', handleGetAppVersion);
  ipcMain.handle('shell:openPath', handleShellOpenPath);
  ipcMain.handle('shell:openExternal', handleShellOpenExternal);
  ipcMain.handle('read-claude-md-files', handleReadClaudeMdFiles);
  ipcMain.handle('read-directory-claude-md', handleReadDirectoryClaudeMd);
  ipcMain.handle('read-mentioned-file', handleReadMentionedFile);
  ipcMain.handle('read-agent-configs', handleReadAgentConfigs);
  ipcMain.handle(FILE_CHECK_VIEWABLE, handleFileCheckViewable);
  ipcMain.handle(FILE_READ_TEXT, handleFileReadText);
  ipcMain.handle(FILE_WATCH, handleFileWatch);
  ipcMain.handle(FILE_UNWATCH, handleFileUnwatch);

  logger.info('Utility handlers registered');
}

/**
 * Removes all utility IPC handlers.
 */
export function removeUtilityHandlers(ipcMain: IpcMain): void {
  ipcMain.removeHandler('get-app-version');
  ipcMain.removeHandler('shell:openPath');
  ipcMain.removeHandler('shell:openExternal');
  ipcMain.removeHandler('read-claude-md-files');
  ipcMain.removeHandler('read-directory-claude-md');
  ipcMain.removeHandler('read-mentioned-file');
  ipcMain.removeHandler('read-agent-configs');
  ipcMain.removeHandler(FILE_CHECK_VIEWABLE);
  ipcMain.removeHandler(FILE_READ_TEXT);
  ipcMain.removeHandler(FILE_WATCH);
  ipcMain.removeHandler(FILE_UNWATCH);
  for (const cleanup of fileWatchCleanups.values()) cleanup();
  fileWatchCleanups.clear();
  fileViewWatchers.unwatchAll();

  logger.info('Utility handlers removed');
}

// =============================================================================
// Handler Implementations
// =============================================================================

/**
 * Handler for 'get-app-version' IPC call.
 * Returns the app version from package.json.
 */
function handleGetAppVersion(): string {
  return app.getVersion();
}

/**
 * Handler for 'shell:openExternal' IPC call.
 * Opens a URL in the system's default browser.
 */
async function handleShellOpenExternal(
  _event: IpcMainInvokeEvent,
  url: string
): Promise<{ success: boolean; error?: string }> {
  try {
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(url);
    } catch {
      return { success: false, error: 'Invalid URL' };
    }

    const protocol = parsedUrl.protocol.toLowerCase();
    if (protocol !== 'http:' && protocol !== 'https:' && protocol !== 'mailto:') {
      logger.error(`shell:openExternal - invalid URL scheme: ${url}`);
      return { success: false, error: 'Only http, https, and mailto URLs are allowed' };
    }

    await shell.openExternal(parsedUrl.toString());
    return { success: true };
  } catch (error) {
    logger.error('Error in shell:openExternal:', error);
    return { success: false, error: String(error) };
  }
}

/**
 * Handler for 'shell:openPath' IPC call.
 * Opens a folder or file in the system's default application (Finder on macOS).
 * Validates path security before opening.
 */
async function handleShellOpenPath(
  _event: IpcMainInvokeEvent,
  targetPath: string,
  projectRoot?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    // Validate path security
    const validation = validateOpenPath(targetPath, projectRoot ?? null);
    if (!validation.valid) {
      logger.error(`shell:openPath - validation failed: ${validation.error ?? 'Unknown error'}`);
      return { success: false, error: validation.error };
    }

    const safePath = validation.normalizedPath!;

    // Check if path exists
    try {
      await fs.promises.access(safePath);
    } catch {
      logger.error(`shell:openPath - path does not exist: ${safePath}`);
      return { success: false, error: 'Path does not exist' };
    }

    // Open in default application (Finder on macOS)
    const errorMessage = await shell.openPath(safePath);
    if (errorMessage) {
      logger.error(`shell:openPath - failed: ${errorMessage}`);
      return { success: false, error: errorMessage };
    }

    return { success: true };
  } catch (error) {
    logger.error('Error in shell:openPath:', error);
    return { success: false, error: String(error) };
  }
}

/**
 * Handler for 'read-claude-md-files' IPC call.
 * Reads all global CLAUDE.md files for a project.
 */
async function handleReadClaudeMdFiles(
  _event: IpcMainInvokeEvent,
  projectRoot: string
): Promise<Record<string, ClaudeMdFileInfo>> {
  try {
    const result = await readAllClaudeMdFiles(projectRoot);
    // Convert Map to object for IPC serialization
    const files: Record<string, ClaudeMdFileInfo> = {};
    result.files.forEach((info, key) => {
      files[key] = info;
    });

    return files;
  } catch (error) {
    logger.error(`Error in read-claude-md-files:`, error);
    return {};
  }
}

/**
 * Handler for 'read-directory-claude-md' IPC call.
 * Reads a specific directory's CLAUDE.md file.
 */
async function handleReadDirectoryClaudeMd(
  _event: IpcMainInvokeEvent,
  dirPath: string
): Promise<ClaudeMdFileInfo> {
  try {
    const info = await readDirectoryClaudeMd(dirPath);
    return info;
  } catch (error) {
    logger.error(`Error in read-directory-claude-md:`, error);
    return {
      path: dirPath,
      exists: false,
      charCount: 0,
      estimatedTokens: 0,
    };
  }
}

/**
 * Handler for 'read-mentioned-file' IPC call.
 * Validates mentioned files for context injection.
 * Returns file info if file exists, is a regular file, within allowed directories, and within token limits.
 *
 * Security: Validates path against allowed directories and sensitive file patterns.
 */
async function handleReadMentionedFile(
  _event: IpcMainInvokeEvent,
  absolutePath: string,
  projectRoot: string,
  maxTokens: number = 25000
): Promise<{ path: string; exists: boolean; charCount: number; estimatedTokens: number } | null> {
  try {
    // Validate path security
    const validation = validateFilePath(absolutePath, projectRoot || null);
    if (!validation.valid) {
      return null;
    }

    const safePath = validation.normalizedPath!;

    // Check if file exists
    try {
      await fs.promises.access(safePath);
    } catch {
      return null;
    }

    // Check if it's a file (not directory)
    const stats = await fs.promises.stat(safePath);
    if (!stats.isFile()) {
      return null;
    }

    // Read file content
    const content = await fs.promises.readFile(safePath, 'utf8');

    // Calculate tokens
    const estimatedTokens = countTokens(content);

    // Check token limit
    if (estimatedTokens > maxTokens) {
      return null;
    }

    return {
      path: safePath,
      exists: true,
      charCount: content.length,
      estimatedTokens,
    };
  } catch (error) {
    logger.error(`Error in read-mentioned-file for ${absolutePath}:`, error);
    return null;
  }
}

/**
 * Handler for 'read-agent-configs' IPC call.
 * Reads agent definitions from project's .claude/agents/ directory.
 */
async function handleReadAgentConfigs(
  _event: IpcMainInvokeEvent,
  projectRoot: string
): Promise<Record<string, AgentConfig>> {
  try {
    return await readAgentConfigs(projectRoot);
  } catch (error) {
    logger.error('Error in read-agent-configs:', error);
    return {};
  }
}

// =============================================================================
// File viewer handlers
// =============================================================================

/**
 * Handler for 'file:check-viewable'.
 * Answers which paths the file viewer can show. Refused paths are never linked.
 */
async function handleFileCheckViewable(
  _event: IpcMainInvokeEvent,
  paths: unknown,
  projectRoot: unknown
): Promise<Record<string, FileViewability>> {
  try {
    if (!Array.isArray(paths)) return {};
    const strings = paths.filter((p): p is string => typeof p === 'string');
    return await checkViewableMany(strings, toProjectRoot(projectRoot));
  } catch (error) {
    logger.error('Error in file:check-viewable:', error);
    return {};
  }
}

/**
 * Handler for 'file:read-text'.
 * Reads a viewable file. Validation is repeated: the file may have changed since the check.
 */
async function handleFileReadText(
  _event: IpcMainInvokeEvent,
  filePath: unknown,
  projectRoot: unknown
): Promise<ReadTextFileResult> {
  try {
    if (typeof filePath !== 'string') return { ok: false, reason: 'denied' };
    return await readTextFile(filePath, toProjectRoot(projectRoot));
  } catch (error) {
    logger.error(`Error in file:read-text for ${String(filePath)}:`, error);
    return { ok: false, reason: 'missing' };
  }
}

/**
 * Handler for 'file:watch'.
 * Watches one open file and sends file:changed to the window that asked.
 */
function handleFileWatch(
  event: IpcMainInvokeEvent,
  filePath: unknown,
  projectRoot: unknown
): string | null {
  try {
    if (typeof filePath !== 'string') return null;
    const root = toProjectRoot(projectRoot);
    const absolute = resolveViewerPath(filePath, root);
    if (!absolute) return null;
    const validation = validateFilePath(absolute, root);
    if (!validation.valid || !validation.normalizedPath) return null;

    const safePath = validation.normalizedPath;
    const sender = event.sender;
    const id = fileViewWatchers.watch(safePath, () => {
      try {
        if (!sender.isDestroyed()) sender.send(FILE_CHANGED, { id, path: safePath });
      } catch (error) {
        logger.error(`Error sending file:changed for ${safePath}:`, error);
      }
    });
    if (id) {
      const onDestroyed = (): void => stopFileWatch(id);
      sender.once('destroyed', onDestroyed);
      fileWatchCleanups.set(id, () => sender.removeListener('destroyed', onDestroyed));
    }
    return id;
  } catch (error) {
    logger.error(`Error in file:watch for ${String(filePath)}:`, error);
    return null;
  }
}

/** Handler for 'file:unwatch'. */
function handleFileUnwatch(_event: IpcMainInvokeEvent, id: unknown): void {
  try {
    if (typeof id === 'string') stopFileWatch(id);
  } catch (error) {
    logger.error('Error in file:unwatch:', error);
  }
}
