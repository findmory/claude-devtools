/**
 * TerminalView - one interactive shell rendered with xterm.js.
 *
 * Starts a shell in `cwd` on mount and kills it on unmount. Colors follow the
 * app theme by reading the theme's CSS variables on its own container.
 */

import '@xterm/xterm/css/xterm.css';

import { useEffect, useRef } from 'react';

import { FitAddon } from '@xterm/addon-fit';
import { Terminal } from '@xterm/xterm';

import { readXtermFont, readXtermTheme } from './xtermTheme';

import type { TerminalAPI } from '@shared/types';

interface TerminalViewProps {
  api: TerminalAPI;
  cwd: string;
  /** False while the panel is collapsed: skip fitting at zero size */
  isVisible: boolean;
  onExit: (exitCode: number) => void;
  onError: (message: string) => void;
}

export const TerminalView = ({
  api,
  cwd,
  isVisible,
  onExit,
  onError,
}: Readonly<TerminalViewProps>): React.JSX.Element => {
  const containerRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const idRef = useRef<string | null>(null);
  const onExitRef = useRef(onExit);
  const onErrorRef = useRef(onError);
  useEffect(() => {
    onExitRef.current = onExit;
    onErrorRef.current = onError;
  }, [onExit, onError]);

  // Create the terminal and its shell once per mount
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const term = new Terminal({
      fontFamily: readXtermFont(container),
      fontSize: 12,
      cursorBlink: true,
      scrollback: 5000,
      allowProposedApi: false,
      theme: readXtermTheme(container),
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(container);
    termRef.current = term;
    fitRef.current = fit;
    if (container.clientWidth > 0) fit.fit();

    let disposed = false;
    // Output can arrive before create() resolves with the id: hold it until then
    const pending: { id: string; data: string }[] = [];

    const offData = api.onData((event) => {
      if (idRef.current === null) pending.push(event);
      else if (event.id === idRef.current) term.write(event.data);
    });
    const offExit = api.onExit((event) => {
      if (event.id === idRef.current) {
        idRef.current = null;
        onExitRef.current(event.exitCode);
      }
    });
    const input = term.onData((data) => {
      if (idRef.current) void api.write(idRef.current, data);
    });
    const resize = term.onResize(({ cols, rows }) => {
      if (idRef.current) void api.resize(idRef.current, cols, rows);
    });

    api
      .create(cwd, term.cols, term.rows)
      .then((id) => {
        if (disposed) {
          void api.kill(id);
          return;
        }
        idRef.current = id;
        for (const event of pending) if (event.id === id) term.write(event.data);
        pending.length = 0;
        term.focus();
      })
      .catch((error: unknown) => {
        if (!disposed) onErrorRef.current(error instanceof Error ? error.message : String(error));
      });

    // Follow theme and font changes (useApplyTheme bumps data-theme-rev on <html>)
    const themeObserver = new MutationObserver(() => {
      term.options.theme = readXtermTheme(container);
      term.options.fontFamily = readXtermFont(container);
      if (container.clientWidth > 0) fit.fit();
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme-rev'],
    });

    const sizeObserver = new ResizeObserver(() => {
      if (container.clientWidth > 0 && container.clientHeight > 0) fit.fit();
    });
    sizeObserver.observe(container);

    return () => {
      disposed = true;
      sizeObserver.disconnect();
      themeObserver.disconnect();
      offData();
      offExit();
      input.dispose();
      resize.dispose();
      if (idRef.current) void api.kill(idRef.current);
      idRef.current = null;
      term.dispose();
      termRef.current = null;
      fitRef.current = null;
    };
  }, [api, cwd]);

  // Refit and refocus when the panel is shown again
  useEffect(() => {
    if (!isVisible) return;
    const frame = requestAnimationFrame(() => {
      const container = containerRef.current;
      if (container && container.clientWidth > 0) fitRef.current?.fit();
      termRef.current?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [isVisible]);

  return <div ref={containerRef} className="size-full overflow-hidden px-2 pt-1" />;
};
