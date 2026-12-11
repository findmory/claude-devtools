/**
 * Loads the file open in the viewer, watches it, and reloads it when it changes.
 * Keeps showing the old content while a reload is in flight.
 */

import { useEffect, useRef, useState } from 'react';

import { api } from '@renderer/api';

import type { FileReadFailure, FileViewKind, ReadTextFileResult } from '@shared/types/api';

export type OpenFileContentState =
  | { status: 'loading' }
  | { status: 'ready'; content: string; kind: FileViewKind }
  | { status: 'error'; reason: FileReadFailure };

const READ_FAILED: ReadTextFileResult = { ok: false, reason: 'missing' };

export function useOpenFileContent(
  path: string | null,
  projectRoot: string | null
): OpenFileContentState | null {
  const [state, setState] = useState<OpenFileContentState | null>(null);
  const [version, setVersion] = useState(0);
  const loadedPathRef = useRef<string | null>(null);

  // Watch the open file; each change bumps the version, which reloads it
  useEffect(() => {
    const fileViewer = api.fileViewer;
    if (!path || !fileViewer) return;
    let watchId: string | null = null;
    let disposed = false;

    const stopListening = fileViewer.onChanged((event) => {
      if (event.id === watchId) setVersion((v) => v + 1);
    });
    void fileViewer.watch(path, projectRoot).then((id) => {
      if (disposed) {
        if (id) void fileViewer.unwatch(id);
        return;
      }
      watchId = id;
    });

    return () => {
      disposed = true;
      stopListening();
      if (watchId) void fileViewer.unwatch(watchId);
    };
  }, [path, projectRoot]);

  // Load (and reload) the content
  useEffect(() => {
    const fileViewer = api.fileViewer;
    if (!path || !fileViewer) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- clears the state when nothing is open
      setState(null);
      loadedPathRef.current = null;
      return;
    }
    let cancelled = false;
    if (loadedPathRef.current !== path) setState({ status: 'loading' });

    void fileViewer
      .readText(path, projectRoot)
      .catch(() => READ_FAILED)
      .then((result) => {
        if (cancelled) return;
        loadedPathRef.current = path;
        setState(
          result.ok
            ? { status: 'ready', content: result.content, kind: result.kind }
            : { status: 'error', reason: result.reason }
        );
      });

    return () => {
      cancelled = true;
    };
  }, [path, projectRoot, version]);

  return state;
}
