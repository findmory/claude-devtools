/**
 * Reads the permission mode and model a new Claude Code process would start
 * with, from the same settings files the CLI uses (user, project, local; later
 * files win). Used to show the right mode and model before the session's
 * process is running. Managed (policy) settings are not read.
 */

import { readFileSync } from 'fs';
import { homedir } from 'os';
import { join } from 'path';

import type { AgentPermissionMode } from '@shared/types/api';

const MODES = new Set<AgentPermissionMode>([
  'default',
  'acceptEdits',
  'plan',
  'auto',
  'dontAsk',
  'bypassPermissions',
]);

export interface SettingsDefaults {
  permissionMode?: AgentPermissionMode;
  model?: string;
}

function readJson(path: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'));
    return typeof parsed === 'object' && parsed !== null
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export function claudeConfigDir(): string {
  return process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude');
}

export function readSettingsDefaults(
  cwd: string,
  configDir: string = claudeConfigDir(),
  read: (path: string) => Record<string, unknown> | null = readJson
): SettingsDefaults {
  const files = [
    join(configDir, 'settings.json'),
    join(cwd, '.claude', 'settings.json'),
    join(cwd, '.claude', 'settings.local.json'),
  ];
  const result: SettingsDefaults = {};
  for (const file of files) {
    const settings = read(file);
    if (!settings) continue;
    const permissions = settings.permissions as Record<string, unknown> | undefined;
    const mode = permissions?.defaultMode;
    if (typeof mode === 'string' && MODES.has(mode as AgentPermissionMode)) {
      result.permissionMode = mode as AgentPermissionMode;
    }
    if (typeof settings.model === 'string' && settings.model) result.model = settings.model;
  }
  return result;
}
