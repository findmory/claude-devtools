/**
 * Link slice — opens links in the Chrome profile chosen for their repository.
 *
 * Holds the Chrome profiles and saved per-repo choices from main, and the
 * pending picker request when a repo has no saved choice (or on Option-click).
 */

import { api } from '@renderer/api';
import { decideLinkAction, resolveRepositoryId } from '@renderer/utils/linkOpening';
import { createLogger } from '@shared/utils/logger';

import { getAllTabs } from '../utils/paneHelpers';

import type { AppState } from '../types';
import type { LinkProfilesState, LinkTarget } from '@shared/types/linkProfiles';
import type { StateCreator } from 'zustand';

const logger = createLogger('Store:links');

export interface LinkPickerRequest {
  url: string;
  repositoryId: string;
  repositoryName: string;
}

export interface OpenLinkOptions {
  /** Tab the link was clicked in. Defaults to the focused pane's active tab. */
  sourceTabId?: string | null;
  /** Option-click: show the picker even when the repo has a saved choice */
  forcePicker?: boolean;
}

export interface LinkSlice {
  linkState: LinkProfilesState | null;
  linkPicker: LinkPickerRequest | null;

  loadLinkState: () => Promise<LinkProfilesState | null>;
  openLink: (url: string, options?: OpenLinkOptions) => Promise<void>;
  /** Opens the pending link in target. remember saves target for the repo. */
  resolveLinkPicker: (target: LinkTarget, remember: boolean) => Promise<void>;
  cancelLinkPicker: () => void;
  /** Saves a repo's choice. null means ask every time. */
  setRepoLinkChoice: (repositoryId: string, target: LinkTarget | null) => Promise<void>;
}

async function openTarget(url: string, target: LinkTarget): Promise<void> {
  const result = await api.links.open(url, target);
  if (!result.success) {
    logger.error('Failed to open link:', result.error);
  }
}

export const createLinkSlice: StateCreator<AppState, [], [], LinkSlice> = (set, get) => ({
  linkState: null,
  linkPicker: null,

  loadLinkState: async () => {
    try {
      const linkState = await api.links.getState();
      set({ linkState });
      return linkState;
    } catch (error) {
      logger.error('Failed to load link profiles:', error);
      return null;
    }
  },

  openLink: async (url, options = {}) => {
    const state = get();
    // Always refresh: profiles can be added or removed in Chrome at any time
    const linkState = await state.loadLinkState();

    const tab = options.sourceTabId
      ? (getAllTabs(state.paneLayout).find((t) => t.id === options.sourceTabId) ?? null)
      : state.getActiveTab();
    const projectId = tab?.projectId ?? null;

    let repositoryId: string | null = null;
    if (projectId && linkState?.chromeAvailable) {
      if (get().repositoryGroups.length === 0) {
        await get().fetchRepositoryGroups();
      }
      repositoryId = resolveRepositoryId(projectId, get().repositoryGroups);
    }

    const action = decideLinkAction({
      url,
      repositoryId,
      state: linkState,
      forcePicker: options.forcePicker,
    });

    if (action.type === 'open') {
      await openTarget(url, action.target);
      return;
    }

    const repo = get().repositoryGroups.find((g) => g.id === repositoryId);
    set({
      linkPicker: {
        url,
        repositoryId: repositoryId!,
        repositoryName: repo?.name ?? 'this repository',
      },
    });
  },

  resolveLinkPicker: async (target, remember) => {
    const request = get().linkPicker;
    if (!request) return;
    set({ linkPicker: null });

    if (remember) {
      await get().setRepoLinkChoice(request.repositoryId, target);
    }
    if (target.kind === 'chrome') {
      await api.links.setLastProfile(target.profileDir);
      const current = get().linkState;
      if (current) {
        set({ linkState: { ...current, lastProfileDir: target.profileDir } });
      }
    }
    await openTarget(request.url, target);
  },

  cancelLinkPicker: () => set({ linkPicker: null }),

  setRepoLinkChoice: async (repositoryId, target) => {
    try {
      const linkState = await api.links.setRepoChoice(repositoryId, target);
      set({ linkState });
    } catch (error) {
      logger.error('Failed to save link choice:', error);
    }
  },
});
