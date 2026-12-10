/**
 * UI slice - manages command palette, sidebar, and right panel state.
 */

import type { AppState } from '../types';
import type { StateCreator } from 'zustand';

/** Section key for the embedded terminal in the right panel */
export const TERMINAL_SECTION_KEY = 'terminal';

/** Section key for a plugin pane (e.g. /git) in the right panel */
export function pluginSectionKey(paneId: string): string {
  return `plugin:${paneId}`;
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

  // Actions
  openCommandPalette: () => void;
  closeCommandPalette: () => void;
  toggleSidebar: () => void;
  toggleRightPanel: () => void;
  toggleRightPanelSection: (key: string) => void;
  /** Show the right panel with these sections unfolded */
  revealRightPanelSections: (keys: string[]) => void;
}

// =============================================================================
// Slice Creator
// =============================================================================

export const createUISlice: StateCreator<AppState, [], [], UISlice> = (set) => ({
  // Initial state
  commandPaletteOpen: false,
  sidebarCollapsed: false,
  rightPanelCollapsed: true,
  rightPanelCollapsedSections: {},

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
});
