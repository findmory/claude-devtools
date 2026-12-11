/**
 * Whether a path can be shown in the file viewer, via one shared checker.
 * Returns undefined while unknown, and always in browser mode (no fileViewer API).
 */

import { useEffect, useState } from 'react';

import { api } from '@renderer/api';
import { createViewabilityChecker, type ViewabilityChecker } from '@renderer/utils/fileViewability';

import type { FileViewability } from '@shared/types/api';

let sharedChecker: ViewabilityChecker | null = null;

function getChecker(): ViewabilityChecker | null {
  const fileViewer = api.fileViewer;
  if (!fileViewer) return null;
  sharedChecker ??= createViewabilityChecker((paths, root) =>
    fileViewer.checkViewable(paths, root)
  );
  return sharedChecker;
}

export function useFileViewability(
  path: string | null,
  projectRoot: string | null
): FileViewability | undefined {
  const [result, setResult] = useState<FileViewability | undefined>(() =>
    path ? getChecker()?.peek(path, projectRoot) : undefined
  );

  useEffect(() => {
    const checker = path ? getChecker() : null;
    if (!path || !checker) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- clears the answer when there is nothing to check
      setResult(undefined);
      return;
    }
    // Always reset, so a link whose path changed never keeps the old answer
    const cached = checker.peek(path, projectRoot);
    setResult(cached);
    if (cached) return;
    let cancelled = false;
    void checker.check(path, projectRoot).then((answer) => {
      if (!cancelled) setResult(answer);
    });
    return () => {
      cancelled = true;
    };
  }, [path, projectRoot]);

  return result;
}
