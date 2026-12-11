/**
 * Types for opening links in a chosen Chrome profile, saved per repository.
 *
 * A repository with no saved choice asks every time (the picker opens).
 */

/** A Chrome profile as listed in Chrome's Local State file */
export interface ChromeProfile {
  /** Profile folder name Chrome uses on disk, e.g. "Default" or "Profile 2" */
  dir: string;
  /** Name shown in Chrome's profile menu, e.g. "Work" */
  name: string;
}

/** Where a link opens */
export type LinkTarget = { kind: 'system' } | { kind: 'chrome'; profileDir: string };

export interface LinksConfig {
  /** Saved choice per repository group ID. A missing key means "ask every time". */
  repoChoices: Record<string, LinkTarget>;
  /** Profile picked most recently in any repo, highlighted first in the picker */
  lastProfileDir: string | null;
}

export interface LinkProfilesState extends LinksConfig {
  /** True only on macOS desktop with Google Chrome installed and at least one profile */
  chromeAvailable: boolean;
  profiles: ChromeProfile[];
}

export interface LinksAPI {
  getState: () => Promise<LinkProfilesState>;
  /** Opens an http(s) or mailto URL. A Chrome target that no longer exists falls back to the system default. */
  open: (url: string, target: LinkTarget) => Promise<{ success: boolean; error?: string }>;
  /** Saves a repo's choice. null clears it, so links ask every time. */
  setRepoChoice: (repositoryId: string, target: LinkTarget | null) => Promise<LinkProfilesState>;
  setLastProfile: (profileDir: string) => Promise<void>;
  /** Links the main process caught (target=_blank) and hands to the renderer's opener */
  onOpenRequest: (callback: (url: string) => void) => () => void;
}
