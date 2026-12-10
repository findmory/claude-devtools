/**
 * IPC Handlers for Session Operations.
 *
 * Handlers:
 * - get-sessions: List sessions for a project
 * - get-sessions-paginated: List sessions with cursor-based pagination
 * - get-session-detail: Get full session detail with subagents
 * - get-session-groups: Get conversation groups for a session
 * - get-session-metrics: Get metrics for a session
 * - delete-session: Move a session's files to the system Trash
 */

import { createLogger } from '@shared/utils/logger';
import { type IpcMain, type IpcMainInvokeEvent, shell } from 'electron';
import * as path from 'path';

import { ConfigManager, DataCache } from '../services';
import {
  type ConversationGroup,
  type PaginatedSessionsResult,
  type Session,
  type SessionDetailResponse,
  type SessionMetrics,
  type SessionsByIdsOptions,
  type SessionsPaginationOptions,
} from '../types';
import {
  appendSessionTitle,
  MAX_SESSION_TITLE_LENGTH,
  normalizeSessionTitle,
} from '../utils/sessionTitle';

import { coercePageLimit, validateProjectId, validateSessionId } from './guards';

import type { ServiceContextRegistry } from '../services';
import type { WaterfallData } from '@shared/types';

const logger = createLogger('IPC:sessions');

// Service registry - set via initialize
let registry: ServiceContextRegistry;

/**
 * Initializes session handlers with service registry.
 */
export function initializeSessionHandlers(contextRegistry: ServiceContextRegistry): void {
  registry = contextRegistry;
}

/**
 * Registers all session-related IPC handlers.
 */
export function registerSessionHandlers(ipcMain: IpcMain): void {
  ipcMain.handle('get-sessions', handleGetSessions);
  ipcMain.handle('get-sessions-paginated', handleGetSessionsPaginated);
  ipcMain.handle('get-sessions-by-ids', handleGetSessionsByIds);
  ipcMain.handle('get-session-detail', handleGetSessionDetail);
  ipcMain.handle('get-session-groups', handleGetSessionGroups);
  ipcMain.handle('get-session-metrics', handleGetSessionMetrics);
  ipcMain.handle('get-waterfall-data', handleGetWaterfallData);
  ipcMain.handle('rename-session', handleRenameSession);
  ipcMain.handle('delete-session', handleDeleteSession);

  logger.info('Session handlers registered');
}

/**
 * Removes all session IPC handlers.
 */
export function removeSessionHandlers(ipcMain: IpcMain): void {
  ipcMain.removeHandler('get-sessions');
  ipcMain.removeHandler('get-sessions-paginated');
  ipcMain.removeHandler('get-sessions-by-ids');
  ipcMain.removeHandler('get-session-detail');
  ipcMain.removeHandler('get-session-groups');
  ipcMain.removeHandler('get-session-metrics');
  ipcMain.removeHandler('get-waterfall-data');
  ipcMain.removeHandler('rename-session');
  ipcMain.removeHandler('delete-session');

  logger.info('Session handlers removed');
}

// =============================================================================
// Handler Implementations
// =============================================================================

/**
 * Handler for 'rename-session' IPC call.
 * Appends a custom-title line to the session file, as Claude Code's /rename does.
 */
async function handleRenameSession(
  _event: IpcMainInvokeEvent,
  projectId: unknown,
  sessionId: unknown,
  title: unknown
): Promise<{ success: true; title: string } | { success: false; error: string }> {
  const validatedProject = validateProjectId(projectId);
  const validatedSession = validateSessionId(sessionId);
  if (!validatedProject.valid || !validatedSession.valid) {
    return { success: false, error: 'Invalid session' };
  }
  const cleanTitle = normalizeSessionTitle(title);
  if (!cleanTitle) {
    return {
      success: false,
      error: `Name must be 1 to ${MAX_SESSION_TITLE_LENGTH} characters`,
    };
  }
  try {
    const context = registry.getActive();
    if (context.type !== 'local') {
      return { success: false, error: 'Sessions can only be renamed on this computer' };
    }
    const filePath = context.projectScanner.getSessionPath(
      validatedProject.value!,
      validatedSession.value!
    );
    await appendSessionTitle(filePath, validatedSession.value!, cleanTitle);
    return { success: true, title: cleanTitle };
  } catch (error) {
    logger.error(`Error renaming session ${String(sessionId)}:`, error);
    return { success: false, error: 'Could not save the new name' };
  }
}

/**
 * Handler for 'get-sessions' IPC call.
 * Lists all sessions for a given project.
 */
async function handleGetSessions(
  _event: IpcMainInvokeEvent,
  projectId: string
): Promise<Session[]> {
  try {
    const validatedProject = validateProjectId(projectId);
    if (!validatedProject.valid) {
      logger.error(`get-sessions rejected: ${validatedProject.error ?? 'Invalid projectId'}`);
      return [];
    }

    const { projectScanner } = registry.getActive();
    const sessions = await projectScanner.listSessions(validatedProject.value!);
    return sessions;
  } catch (error) {
    logger.error(`Error in get-sessions for project ${projectId}:`, error);
    return [];
  }
}

/**
 * Handler for 'get-sessions-paginated' IPC call.
 * Lists sessions for a project with cursor-based pagination.
 */
async function handleGetSessionsPaginated(
  _event: IpcMainInvokeEvent,
  projectId: string,
  cursor: string | null,
  limit?: number,
  options?: SessionsPaginationOptions
): Promise<PaginatedSessionsResult> {
  try {
    const validatedProject = validateProjectId(projectId);
    if (!validatedProject.valid) {
      logger.error(
        `get-sessions-paginated rejected: ${validatedProject.error ?? 'Invalid projectId'}`
      );
      return { sessions: [], nextCursor: null, hasMore: false, totalCount: 0 };
    }

    const { projectScanner } = registry.getActive();
    const safeLimit = coercePageLimit(limit, 20);
    const result = await projectScanner.listSessionsPaginated(
      validatedProject.value!,
      cursor,
      safeLimit,
      options
    );
    return result;
  } catch (error) {
    logger.error(`Error in get-sessions-paginated for project ${projectId}:`, error);
    return { sessions: [], nextCursor: null, hasMore: false, totalCount: 0 };
  }
}

/**
 * Handler for 'get-sessions-by-ids' IPC call.
 * Fetches lightweight session metadata for specific session IDs.
 * Used to load pinned sessions that may not be in the paginated list.
 */
async function handleGetSessionsByIds(
  _event: IpcMainInvokeEvent,
  projectId: string,
  sessionIds: string[],
  options?: SessionsByIdsOptions
): Promise<Session[]> {
  try {
    const validatedProject = validateProjectId(projectId);
    if (!validatedProject.valid) {
      logger.error(
        `get-sessions-by-ids rejected: ${validatedProject.error ?? 'Invalid projectId'}`
      );
      return [];
    }

    if (!Array.isArray(sessionIds)) {
      logger.error('get-sessions-by-ids rejected: sessionIds must be an array');
      return [];
    }

    // Cap at 50 IDs
    const capped = sessionIds.slice(0, 50);

    // Validate each session ID
    const validIds: string[] = [];
    for (const id of capped) {
      const validated = validateSessionId(id);
      if (validated.valid) {
        validIds.push(validated.value!);
      }
    }

    if (validIds.length === 0) {
      return [];
    }

    const { projectScanner } = registry.getActive();
    const fsType = projectScanner.getFileSystemProvider().type;
    const metadataLevel = options?.metadataLevel ?? (fsType === 'ssh' ? 'light' : 'deep');
    const results = await Promise.all(
      validIds.map((id) =>
        projectScanner.getSessionWithOptions(validatedProject.value!, id, { metadataLevel })
      )
    );

    return results.filter((s): s is Session => s !== null);
  } catch (error) {
    logger.error(`Error in get-sessions-by-ids for project ${projectId}:`, error);
    return [];
  }
}

/**
 * Handler for 'get-session-detail' IPC call.
 * Gets full session detail including parsed chunks and subagents.
 * Uses cache to avoid re-parsing large files.
 */
async function handleGetSessionDetail(
  _event: IpcMainInvokeEvent,
  projectId: string,
  sessionId: string,
  knownFingerprint?: string
): Promise<SessionDetailResponse | null> {
  try {
    const validatedProject = validateProjectId(projectId);
    const validatedSession = validateSessionId(sessionId);
    if (!validatedProject.valid || !validatedSession.valid) {
      logger.error(
        `get-session-detail rejected: ${validatedProject.error ?? validatedSession.error ?? 'Invalid parameters'}`
      );
      return null;
    }

    const { projectScanner, sessionParser, subagentResolver, chunkBuilder, dataCache } =
      registry.getActive();

    const safeProjectId = validatedProject.value!;
    const safeSessionId = validatedSession.value!;
    const cacheKey = DataCache.buildKey(safeProjectId, safeSessionId);

    // Stat the JSONL file so we can fingerprint the cache entry.
    // Without this, a missed FileWatcher event leaves a stale cache entry
    // that survives manual refresh for up to 10 minutes (the TTL).
    let fingerprint: string | undefined;
    try {
      const filePath = projectScanner.getSessionPath(safeProjectId, safeSessionId);
      const stats = await projectScanner.getFileSystemProvider().stat(filePath);
      fingerprint = `${stats.mtimeMs}-${stats.size}`;
    } catch {
      // Stat failure is non-fatal — fall through to the existence check below.
    }

    // Short-circuit: if the renderer's last-known fingerprint matches the
    // current file state, skip cache lookup, parsing, and IPC payload entirely.
    // This bounds the cost of frequent no-op refreshes (file-watcher noise,
    // adaptive debounce on long sessions) to one stat() + a tiny sentinel.
    // Only honored when the stat succeeded — a missing fingerprint means we
    // can't prove the file is unchanged, so we fall through to the full path.
    if (
      knownFingerprint !== undefined &&
      fingerprint !== undefined &&
      knownFingerprint === fingerprint
    ) {
      return { unchanged: true, fingerprint };
    }

    // Check cache first (returns undefined if fingerprint mismatches)
    let sessionDetail = dataCache.get(cacheKey, fingerprint);

    if (!sessionDetail) {
      const fsType = projectScanner.getFileSystemProvider().type;
      // In SSH mode, avoid an extra deep metadata scan before full parse.
      const session = await projectScanner.getSessionWithOptions(safeProjectId, safeSessionId, {
        metadataLevel: fsType === 'ssh' ? 'light' : 'deep',
      });
      if (!session) {
        logger.error(`Session not found: ${sessionId}`);
        return null;
      }

      // Parse session messages
      const parsedSession = await sessionParser.parseSession(safeProjectId, safeSessionId);

      // Resolve subagents
      const subagents = await subagentResolver.resolveSubagents(
        safeProjectId,
        safeSessionId,
        parsedSession.taskCalls,
        parsedSession.messages
      );
      session.hasSubagents = subagents.length > 0;

      // Build session detail with chunks
      sessionDetail = chunkBuilder.buildSessionDetail(session, parsedSession.messages, subagents);

      // Cache the result (paired with the fingerprint we observed pre-parse).
      // If the file changed mid-parse, the next get() will see a newer mtime
      // and re-fetch — at worst we serve one slightly-stale read.
      dataCache.set(cacheKey, sessionDetail, fingerprint);
    }

    // Strip raw messages before IPC transfer — the renderer never uses them.
    // Only chunks (with semantic steps) and process summaries cross the boundary.
    // This cuts IPC serialization + renderer heap by ~50-60%.
    // The fingerprint travels with the payload so the renderer can cache it
    // and pass it back on the next refresh.
    return {
      ...sessionDetail,
      messages: [],
      processes: sessionDetail.processes.map((p) => ({ ...p, messages: [] })),
      fingerprint,
    };
  } catch (error) {
    logger.error(`Error in get-session-detail for ${projectId}/${sessionId}:`, error);
    return null;
  }
}

/**
 * Handler for 'get-session-groups' IPC call.
 * Gets conversation groups for a session using the new buildGroups API.
 * This is an alternative to chunks that provides a simpler, more natural grouping.
 */
async function handleGetSessionGroups(
  _event: IpcMainInvokeEvent,
  projectId: string,
  sessionId: string
): Promise<ConversationGroup[]> {
  try {
    const validatedProject = validateProjectId(projectId);
    const validatedSession = validateSessionId(sessionId);
    if (!validatedProject.valid || !validatedSession.valid) {
      logger.error(
        `get-session-groups rejected: ${validatedProject.error ?? validatedSession.error ?? 'Invalid parameters'}`
      );
      return [];
    }
    const { sessionParser, subagentResolver, chunkBuilder } = registry.getActive();
    const safeProjectId = validatedProject.value!;
    const safeSessionId = validatedSession.value!;

    // Parse session messages
    const parsedSession = await sessionParser.parseSession(safeProjectId, safeSessionId);

    // Resolve subagents
    const subagents = await subagentResolver.resolveSubagents(
      safeProjectId,
      safeSessionId,
      parsedSession.taskCalls,
      parsedSession.messages
    );

    // Build conversation groups using the new API
    const groups = chunkBuilder.buildGroups(parsedSession.messages, subagents);

    return groups;
  } catch (error) {
    logger.error(`Error in get-session-groups for ${projectId}/${sessionId}:`, error);
    return [];
  }
}

/**
 * Handler for 'get-session-metrics' IPC call.
 * Gets metrics for a session without full detail.
 */
async function handleGetSessionMetrics(
  _event: IpcMainInvokeEvent,
  projectId: string,
  sessionId: string
): Promise<SessionMetrics | null> {
  try {
    const validatedProject = validateProjectId(projectId);
    const validatedSession = validateSessionId(sessionId);
    if (!validatedProject.valid || !validatedSession.valid) {
      return null;
    }
    const { sessionParser, dataCache } = registry.getActive();
    const safeProjectId = validatedProject.value!;
    const safeSessionId = validatedSession.value!;

    // Try to get from cache first
    const cacheKey = DataCache.buildKey(safeProjectId, safeSessionId);
    const cached = dataCache.get(cacheKey);

    if (cached) {
      return cached.metrics;
    }

    // Parse session to get metrics
    const parsedSession = await sessionParser.parseSession(safeProjectId, safeSessionId);
    return parsedSession.metrics;
  } catch (error) {
    logger.error(`Error in get-session-metrics for ${projectId}/${sessionId}:`, error);
    return null;
  }
}

/**
 * Handler for 'get-waterfall-data' IPC call.
 * Builds waterfall chart data for a session.
 */
async function handleGetWaterfallData(
  _event: IpcMainInvokeEvent,
  projectId: string,
  sessionId: string
): Promise<WaterfallData | null> {
  try {
    // Waterfall always wants the full payload — no knownFingerprint passed,
    // so an `unchanged` sentinel cannot be returned at runtime. The narrowing
    // below is purely for type safety.
    const detail = await handleGetSessionDetail(_event, projectId, sessionId);
    if (!detail || 'unchanged' in detail) {
      return null;
    }

    const { chunkBuilder } = registry.getActive();
    return chunkBuilder.buildWaterfallData(detail.chunks, detail.processes);
  } catch (error) {
    logger.error(`Error in get-waterfall-data for ${projectId}/${sessionId}:`, error);
    return null;
  }
}

/**
 * Handler for 'delete-session' IPC call.
 * Moves the session JSONL file and its sibling session directory (subagents,
 * tool results) to the system Trash, then clears pin/hide entries and cache.
 * Only supported for the local context; SSH sessions are rejected.
 */
async function handleDeleteSession(
  _event: IpcMainInvokeEvent,
  projectId: string,
  sessionId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const validatedProject = validateProjectId(projectId);
    const validatedSession = validateSessionId(sessionId);
    if (!validatedProject.valid || !validatedSession.valid) {
      const error = validatedProject.error ?? validatedSession.error ?? 'Invalid parameters';
      logger.error(`delete-session rejected: ${error}`);
      return { success: false, error };
    }

    const context = registry.getActive();
    if (context.type !== 'local') {
      return { success: false, error: 'Deleting sessions is only supported for local sessions' };
    }

    const safeProjectId = validatedProject.value!;
    const safeSessionId = validatedSession.value!;
    const { projectScanner, dataCache } = context;
    const fsProvider = projectScanner.getFileSystemProvider();

    const sessionFile = projectScanner.getSessionPath(safeProjectId, safeSessionId);
    const sessionDir = path.dirname(projectScanner.getSubagentsPath(safeProjectId, safeSessionId));

    // Defensive: the session dir must be <projectDir>/<sessionId>, never the project dir itself
    const projectDir = path.dirname(sessionFile);
    if (
      path.basename(sessionDir) !== safeSessionId ||
      path.dirname(sessionDir) !== projectDir ||
      sessionDir === projectDir
    ) {
      logger.error(`delete-session rejected: unexpected session dir ${sessionDir}`);
      return { success: false, error: 'Unexpected session path' };
    }

    if (!(await fsProvider.exists(sessionFile))) {
      return { success: false, error: 'Session file not found' };
    }

    await shell.trashItem(sessionFile);
    if (await fsProvider.exists(sessionDir)) {
      await shell.trashItem(sessionDir);
    }

    dataCache.invalidateSession(safeProjectId, safeSessionId);

    const configManager = ConfigManager.getInstance();
    configManager.unpinSession(safeProjectId, safeSessionId);
    configManager.unhideSession(safeProjectId, safeSessionId);

    logger.info(`Moved session ${safeSessionId} to Trash`);
    return { success: true };
  } catch (error) {
    logger.error(`Error in delete-session for ${projectId}/${sessionId}:`, error);
    return { success: false, error: error instanceof Error ? error.message : String(error) };
  }
}
