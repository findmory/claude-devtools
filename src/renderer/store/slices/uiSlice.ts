/**
 * UI slice - manages command palette, sidebar, right panel, and file viewer state.
 */

import type { AppState } from '../types';
import type { StateCreator } from 'zustand';

/** Section key for the embedded terminal in the right panel */
export const TERMINAL_SECTION_KEY = 'terminal';

/** Section key for a plugin pane (e.g. /git) in the right panel */
export function pluginSectionKey(paneId: string): string {
  return `plugin:${paneId}`;
}

/** Section key for the file viewer in the right panel */
export const FILE_SECTION_KEY = 'file';

/** Right panel section key for the session Context view */
export const CONTEXT_SECTION_KEY = 'context';

export type FilePaneView = 'rendered' | 'raw';

/** The file a session tab has open in the right panel */
export interface OpenFileInPane {
  /** Absolute path, confirmed viewable by the main process */
  path: string;
  /** 1-based line to scroll to and highlight */
  line?: number;
  /** Markdown only: formatted or source */
  view: FilePaneView;
}

// =============================================================================
// Slice Interface
// =============================================================================

export interface UISlice {
  // State
  commandPaletteOpen: boolean;
  sidebarCollapsed: boolean;
  /** Right-hand column that stacks plugin panes and the terminal */
  rightPanelCollapsed: boolean;
  /** Sections of the right panel folded down to their header, by section key */
  rightPanelCollapsedSections: Record<string, boolean>;
  /** Open file per session tab, shown in the right panel's File section */
  openFilesByTab: Record<string, OpenFileInPane>;

  // Actions
  openCommandPalette: () => void;
  closeCommandPalette: () => void;
  toggleSidebar: () => void;
  toggleRightPanel: () => void;
  toggleRightPanelSection: (key: string) => void;
  /** Show the right panel with these sections unfolded */
  revealRightPanelSections: (keys: string[]) => void;
  /** Open a file in the tab's File section; replaces any open file and reveals the section */
  openFileInPane: (tabId: string, file: { path: string; line?: number }) => void;
  closeFilePane: (tabId: string) => void;
  setFilePaneView: (tabId: string, view: FilePaneView) => void;
}

// =============================================================================
// Slice Creator
// =============================================================================

export const createUISlice: StateCreator<AppState, [], [], UISlice> = (set) => ({
  // Initial state
  commandPaletteOpen: false,
  sidebarCollapsed: false,
  rightPanelCollapsed: true,
  rightPanelCollapsedSections: { [CONTEXT_SECTION_KEY]: true },
  openFilesByTab: {},

  // Command palette actions
  openCommandPalette: () => {
    set({ commandPaletteOpen: true });
  },

  closeCommandPalette: () => {
    set({ commandPaletteOpen: false });
  },

  // Sidebar actions
  toggleSidebar: () => {
    set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed }));
  },

  toggleRightPanel: () => {
    set((state) => ({ rightPanelCollapsed: !state.rightPanelCollapsed }));
  },

  toggleRightPanelSection: (key) => {
    set((state) => ({
      rightPanelCollapsedSections: {
        ...state.rightPanelCollapsedSections,
        [key]: !state.rightPanelCollapsedSections[key],
      },
    }));
  },

  revealRightPanelSections: (keys) => {
    set((state) => {
      const sections = { ...state.rightPanelCollapsedSections };
      for (const key of keys) delete sections[key];
      return { rightPanelCollapsed: false, rightPanelCollapsedSections: sections };
    });
  },

  openFileInPane: (tabId, file) => {
    set((state) => {
      const previous = state.openFilesByTab[tabId];
      const view = previous?.path === file.path ? previous.view : 'rendered';
      const sections = { ...state.rightPanelCollapsedSections };
      delete sections[FILE_SECTION_KEY];
      return {
        openFilesByTab: {
          ...state.openFilesByTab,
          [tabId]: { path: file.path, ...(file.line !== undefined ? { line: file.line } : {}), view },
        },
        rightPanelCollapsed: false,
        rightPanelCollapsedSections: sections,
      };
    });
  },

  closeFilePane: (tabId) => {
    set((state) => {
      if (!(tabId in state.openFilesByTab)) return state;
      const next = { ...state.openFilesByTab };
      delete next[tabId];
      return { openFilesByTab: next };
    });
  },

  setFilePaneView: (tabId, view) => {
    set((state) => {
      const current = state.openFilesByTab[tabId];
      if (!current) return state;
      return { openFilesByTab: { ...state.openFilesByTab, [tabId]: { ...current, view } } };
    });
  },
});
