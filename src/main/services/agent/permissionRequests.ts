/**
 * Turns the SDK's `canUseTool` calls into requests the renderer can show, and
 * the user's decisions back into SDK permission results.
 *
 * Three kinds share one channel:
 * - tool: an ordinary permission prompt (Allow once, Always allow, Deny)
 * - question: AskUserQuestion; answers go back as `updatedInput.answers`
 * - plan: ExitPlanMode; approving can also switch the session to accept edits
 *
 * Verified against Claude Code 2.1.341 on 12-10-2026: AskUserQuestion reaches
 * canUseTool and Claude reads `answers`; ExitPlanMode carries the plan as
 * `input.plan`, and approving it moves the session to the default mode.
 */

import type { PermissionResult, PermissionUpdate } from '@anthropic-ai/claude-agent-sdk';
import type {
  AgentPermissionDecision,
  AgentPermissionRequest,
  AgentQuestion,
} from '@shared/types/api';

export interface CanUseToolOptions {
  suggestions?: PermissionUpdate[];
  title?: string;
  description?: string;
  defaultToNo?: boolean;
  suppressAlwaysAllowRule?: boolean;
}

const MAX_DETAIL = 400;

function truncate(value: string, max = MAX_DETAIL): string {
  return value.length > max ? `${value.slice(0, max)}…` : value;
}

/** One-line, human-readable summary of what a tool call will do. */
export function summarizeToolInput(input: Record<string, unknown>): string {
  const str = (key: string): string | undefined =>
    typeof input[key] === 'string' ? input[key] : undefined;
  const value = str('command') ?? str('file_path') ?? str('path') ?? str('url') ?? str('pattern');
  return truncate(value ?? JSON.stringify(input));
}

const MODE_PHRASES: Record<string, string> = {
  acceptEdits: 'accept all edits',
  plan: 'switch to plan mode',
  default: 'ask before edits',
  auto: 'switch to auto mode',
};

function scopeSuffix(destination: PermissionUpdate['destination']): string {
  if (destination === 'session') return ' for this session';
  if (destination === 'userSettings') return ' everywhere';
  return ' in this project';
}

/**
 * Label for the "Always allow" button, from the CLI's suggestions, e.g.
 * "Always allow Bash(npm test:*) in this project". Undefined when there is
 * nothing to save.
 */
export function describeSuggestions(
  suggestions: PermissionUpdate[] | undefined
): string | undefined {
  if (!suggestions?.length) return undefined;
  const parts: string[] = [];
  let destination: PermissionUpdate['destination'] = suggestions[0].destination;
  for (const s of suggestions) {
    destination = s.destination;
    if (s.type === 'addRules' && s.behavior === 'allow') {
      for (const r of s.rules)
        parts.push(r.ruleContent ? `${r.toolName}(${r.ruleContent})` : r.toolName);
    } else if (s.type === 'setMode') {
      return `Yes, ${MODE_PHRASES[s.mode] ?? s.mode}${scopeSuffix(s.destination)}`;
    } else if (s.type === 'addDirectories') {
      parts.push(...s.directories);
    }
  }
  if (parts.length === 0) return 'Always allow';
  return truncate(`Always allow ${parts.join(', ')}${scopeSuffix(destination)}`, 200);
}

function parseQuestions(input: Record<string, unknown>): AgentQuestion[] {
  const raw = Array.isArray(input.questions) ? (input.questions as unknown[]) : [];
  const questions: AgentQuestion[] = [];
  for (const q of raw) {
    if (typeof q !== 'object' || q === null) continue;
    const { question, header, multiSelect, options } = q as Record<string, unknown>;
    if (typeof question !== 'string') continue;
    const opts = Array.isArray(options) ? (options as unknown[]) : [];
    questions.push({
      question,
      header: typeof header === 'string' ? header : '',
      multiSelect: multiSelect === true,
      options: opts
        .filter((o): o is Record<string, unknown> => typeof o === 'object' && o !== null)
        .filter((o) => typeof o.label === 'string')
        .map((o) => ({
          label: o.label as string,
          description: typeof o.description === 'string' ? o.description : '',
          ...(typeof o.preview === 'string' ? { preview: o.preview } : {}),
        })),
    });
  }
  return questions;
}

/** Build the renderer-facing request for a canUseTool call. */
export function buildPermissionRequest(
  ids: { requestId: string; sessionId: string },
  toolName: string,
  input: Record<string, unknown>,
  options: CanUseToolOptions
): AgentPermissionRequest {
  if (toolName === 'AskUserQuestion') {
    const questions = parseQuestions(input);
    if (questions.length > 0) {
      return { ...ids, kind: 'question', title: 'Claude has a question', questions };
    }
  }
  if (toolName === 'ExitPlanMode' && typeof input.plan === 'string') {
    return { ...ids, kind: 'plan', title: 'Claude has a plan ready', plan: input.plan };
  }
  return {
    ...ids,
    kind: 'tool',
    toolName,
    title: options.title ?? `Claude wants to use ${toolName}`,
    description: options.description,
    detail: summarizeToolInput(input),
    alwaysAllowLabel: options.suppressAlwaysAllowRule
      ? undefined
      : describeSuggestions(options.suggestions),
    defaultToNo: options.defaultToNo === true,
  };
}

const MAX_NOTE = 10_000;

function denyMessage(prefix: string, note: string | undefined): string {
  const trimmed = note?.trim().slice(0, MAX_NOTE);
  return trimmed ? `${prefix} The user said: ${trimmed}` : prefix;
}

/**
 * Map a decision to the SDK result. Throws when the decision does not fit the
 * request (e.g. answers for a tool prompt), so a bad renderer message never
 * approves something by accident.
 */
export function toPermissionResult(
  request: AgentPermissionRequest,
  decision: AgentPermissionDecision,
  input: Record<string, unknown>,
  suggestions: PermissionUpdate[] | undefined
): PermissionResult {
  if (decision.type === 'deny') {
    const note = decision.message?.trim();
    const prefix =
      request.kind === 'plan'
        ? 'The user wants to keep planning and did not approve the plan yet.'
        : 'The user denied this action.';
    // No note: stop the turn, like the CLI's "No". With a note: let Claude continue with it.
    return { behavior: 'deny', message: denyMessage(prefix, note), interrupt: !note };
  }

  if (request.kind === 'tool' && decision.type === 'allow') {
    const always = decision.always === true && !!request.alwaysAllowLabel && !!suggestions?.length;
    return {
      behavior: 'allow',
      updatedInput: input,
      ...(always ? { updatedPermissions: suggestions } : {}),
    };
  }

  if (request.kind === 'question' && decision.type === 'answer') {
    const answers: Record<string, string> = {};
    for (const q of request.questions) {
      const value = decision.answers[q.question];
      if (typeof value === 'string' && value.trim()) answers[q.question] = value.slice(0, MAX_NOTE);
    }
    if (Object.keys(answers).length === 0) throw new Error('Answer at least one question');
    return { behavior: 'allow', updatedInput: { ...input, answers } };
  }

  if (request.kind === 'plan' && decision.type === 'approvePlan') {
    return {
      behavior: 'allow',
      updatedInput: input,
      ...(decision.mode === 'acceptEdits'
        ? {
            updatedPermissions: [
              { type: 'setMode', mode: 'acceptEdits', destination: 'session' } as PermissionUpdate,
            ],
          }
        : {}),
    };
  }

  throw new Error(`A ${decision.type} answer does not fit a ${request.kind} request`);
}
