/**
 * pluginSurface - Lets the app draw Claude Code plugin panes (e.g. /git).
 *
 * Plugins draw onto "surfaces": the terminal, or a remote client such as
 * Claude Code Desktop. The app attaches to each session it runs as a remote
 * `desktop` surface, through control requests the CLI accepts but the Agent
 * SDK does not expose in its types:
 *
 * - `ui_attach`  join the session's surfaces. `viewport.isFullscreen: true`
 *                says this surface docks panes beside the transcript; without
 *                it a plugin's `$.ui.open` fails ("no attached surface places
 *                panes").
 * - `ui_render`  ask for a pane's element tree (`component: 'Pane'`). The
 *                site's props must be filled in (`bodyColumns` above all):
 *                plugins size their text from them, and without them they cut
 *                every name down to "…".
 * - `ui_press` / `ui_input` / `ui_select`  run a Button, Input or Select
 *                closure, named by the `press` handle the tree carried.
 * - `ui_pane_show` / `ui_close`  switch or close panes.
 *
 * The CLI pushes `system` messages with subtype `ui_panes` (the pane roster)
 * and `ui_invalidate` (redraw). Parsing lives here too.
 *
 * These requests are internal to Claude Code (checked against 2.1.341) and may
 * change. Every call is best-effort: a failure leaves the session working, and
 * the app simply shows no pane.
 */

import type { PluginPane, PluginUiAction, PluginUiNode, PluginUiPress } from '@shared/types/api';

/** Sends one control request and resolves with the CLI's answer */
export type SurfaceRequester = (request: Record<string, unknown>) => Promise<unknown>;

export const SURFACE = 'desktop';
export const CLIENT_ID = 'claude-devtools';

/** Pane ids the CLI accepts */
export const PANE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

/** Columns the attach reports for the whole surface; panes are measured per render */
const SURFACE_COLUMNS = 160;
const SURFACE_ROWS = 50;
/** Rows a pane body is asked to fill */
export const PANE_ROWS = 40;

/**
 * The SDK query's own control-request sender. It is not part of the public
 * types, so look it up at run time; null when this SDK build has none.
 */
export function getSurfaceRequester(query: unknown): SurfaceRequester | null {
  if (typeof query !== 'object' || query === null) return null;
  const request = (query as { request?: unknown }).request;
  if (typeof request !== 'function') return null;
  return (body) => (request as (b: unknown) => Promise<unknown>).call(query, body);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The `response` of a control_response envelope, or the value itself. */
function responseOf(raw: unknown): Record<string, unknown> {
  if (isRecord(raw) && isRecord(raw.response)) return raw.response;
  return isRecord(raw) ? raw : {};
}

export async function attachSurface(request: SurfaceRequester): Promise<void> {
  await request({
    subtype: 'ui_attach',
    surface: SURFACE,
    client_id: CLIENT_ID,
    viewport: { columns: SURFACE_COLUMNS, rows: SURFACE_ROWS, isFullscreen: true },
  });
}

export interface PaneRoster {
  panes: PluginPane[];
  shownId: string | null;
}

/** Read a roster from a `ui_panes` push or answer. */
export function parsePaneRoster(raw: unknown): PaneRoster {
  const data = responseOf(raw);
  const panes: PluginPane[] = [];
  if (Array.isArray(data.panes)) {
    for (const p of data.panes) {
      if (!isRecord(p) || typeof p.id !== 'string' || !PANE_ID_RE.test(p.id)) continue;
      panes.push({
        id: p.id,
        title: typeof p.title === 'string' && p.title ? p.title : p.id,
        plugin: typeof p.plugin === 'string' ? p.plugin : '',
      });
    }
  }
  const shown = typeof data.shown_id === 'string' ? data.shown_id : null;
  return { panes, shownId: shown && panes.some((p) => p.id === shown) ? shown : null };
}

/** Whether a `ui_invalidate` push concerns pane trees (no list means everything). */
export function invalidatesPanes(msg: Record<string, unknown>): boolean {
  if (!Array.isArray(msg.instances)) return true;
  return msg.instances.some((i) => isRecord(i) && (i.component === 'Pane' || !i.component));
}

/** Kinds of messages the CLI pushes for surfaces */
export type SurfacePush =
  | { kind: 'panes'; roster: PaneRoster }
  | { kind: 'invalidate'; panes: boolean }
  | null;

/** Recognize a surface push among SDK messages (the SDK types do not list them). */
export function readSurfacePush(msg: unknown): SurfacePush {
  if (!isRecord(msg) || msg.type !== 'system') return null;
  if (msg.subtype === 'ui_panes') return { kind: 'panes', roster: parsePaneRoster(msg) };
  if (msg.subtype === 'ui_invalidate') return { kind: 'invalidate', panes: invalidatesPanes(msg) };
  return null;
}

export async function readPaneRoster(request: SurfaceRequester): Promise<PaneRoster> {
  return parsePaneRoster(await request({ subtype: 'ui_panes', client_id: CLIENT_ID }));
}

/** Max nodes kept from one tree; the CLI caps trees at 100,000 serialized characters. */
const MAX_NODES = 5000;
const MAX_DEPTH = 64;

function isPress(value: unknown): value is PluginUiPress {
  return isRecord(value) && typeof value.plugin === 'string' && Number.isInteger(value.handle);
}

/** Keep only the shape the renderer understands; drop anything malformed. */
export function sanitizeTree(raw: unknown): PluginUiNode | null {
  let budget = MAX_NODES;
  const walk = (value: unknown, depth: number): PluginUiNode | null => {
    if (!isRecord(value) || typeof value.type !== 'string' || depth > MAX_DEPTH) return null;
    if (--budget < 0) return null;
    const node: PluginUiNode = { type: value.type };
    if (isRecord(value.props)) node.props = value.props;
    if (isPress(value.press))
      node.press = { plugin: value.press.plugin, handle: value.press.handle };
    if (Array.isArray(value.children)) {
      const children: (PluginUiNode | string)[] = [];
      for (const child of value.children) {
        if (typeof child === 'string') children.push(child);
        else if (typeof child === 'number') children.push(String(child));
        else {
          const c = walk(child, depth + 1);
          if (c) children.push(c);
        }
      }
      node.children = children;
    }
    return node;
  };
  return walk(raw, 0);
}

/**
 * The Pane site's props as the hooks read them (`e.props`): this surface docks
 * the pane beside the transcript and lets the person scroll its whole body.
 */
export function paneProps(title: string, columns: number): Record<string, unknown> {
  return {
    title,
    isFocused: false,
    bodyColumns: columns,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: PANE_ROWS },
    view: {},
  };
}

export async function renderPane(
  request: SurfaceRequester,
  paneId: string,
  columns: number,
  title = paneId
): Promise<PluginUiNode | null> {
  const raw = await request({
    subtype: 'ui_render',
    surface: SURFACE,
    client_id: CLIENT_ID,
    component: 'Pane',
    instance_id: paneId,
    props: paneProps(title, columns),
    viewport: { columns, rows: PANE_ROWS },
  });
  return sanitizeTree(responseOf(raw).tree);
}

/** The control request for a person's action on a pane element. */
export function actionRequest(paneId: string, action: PluginUiAction): Record<string, unknown> {
  const base = {
    plugin: action.press.plugin,
    handle: action.press.handle,
    ...(action.key ? { key: action.key } : {}),
    surface: SURFACE,
  };
  switch (action.type) {
    case 'press':
      return { subtype: 'ui_press', ...base };
    case 'input':
      return {
        subtype: 'ui_input',
        ...base,
        kind: action.kind,
        value: action.value,
        component: 'Pane',
        instance_id: paneId,
      };
    case 'select':
      return {
        subtype: 'ui_select',
        ...base,
        value: action.value,
        component: 'Pane',
        instance_id: paneId,
      };
  }
}

export async function showPane(request: SurfaceRequester, paneId: string): Promise<void> {
  await request({ subtype: 'ui_pane_show', id: paneId, surface: SURFACE, client_id: CLIENT_ID });
}

export async function closePane(request: SurfaceRequester, paneId: string): Promise<void> {
  await request({ subtype: 'ui_close', id: paneId });
}
