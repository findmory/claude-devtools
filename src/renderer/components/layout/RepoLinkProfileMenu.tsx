/**
 * RepoLinkProfileMenu - "Open links in" submenu for one repository, shown at
 * the bottom of the sidebar's repository dropdown.
 *
 * Options: Ask every time (no saved choice), System default, or a Chrome
 * profile. A saved profile that no longer exists in Chrome shows as missing.
 * Hidden unless Chrome is available (macOS desktop with Chrome installed).
 */

import { useState } from 'react';

import { useStore } from '@renderer/store';
import { Check, ChevronRight, Link2 } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';

import type { LinkTarget } from '@shared/types/linkProfiles';

interface MenuOption {
  key: string;
  label: string;
  target: LinkTarget | null;
  missing?: boolean;
}

function sameChoice(a: LinkTarget | null | undefined, b: LinkTarget | null): boolean {
  if (!a || !b) return !a && !b;
  if (a.kind === 'system' || b.kind === 'system') return a.kind === b.kind;
  return a.profileDir === b.profileDir;
}

export const RepoLinkProfileMenu = ({
  repositoryId,
  repositoryName,
}: Readonly<{ repositoryId: string; repositoryName: string }>): React.JSX.Element | null => {
  const { linkState, setRepoLinkChoice } = useStore(
    useShallow((s) => ({ linkState: s.linkState, setRepoLinkChoice: s.setRepoLinkChoice }))
  );
  const [isOpen, setIsOpen] = useState(false);

  if (!linkState?.chromeAvailable) return null;

  const saved = linkState.repoChoices[repositoryId] ?? null;
  const options: MenuOption[] = [
    { key: 'ask', label: 'Ask every time', target: null },
    { key: 'system', label: 'System default', target: { kind: 'system' } },
    ...linkState.profiles.map((p) => ({
      key: `chrome:${p.dir}`,
      label: p.name,
      target: { kind: 'chrome', profileDir: p.dir } as LinkTarget,
    })),
  ];
  if (saved?.kind === 'chrome' && !linkState.profiles.some((p) => p.dir === saved.profileDir)) {
    options.push({
      key: `missing:${saved.profileDir}`,
      label: `${saved.profileDir} (missing)`,
      target: saved,
      missing: true,
    });
  }
  const current = options.find((o) => sameChoice(saved, o.target)) ?? options[0];

  return (
    <div className="mt-1 border-t pt-1" style={{ borderColor: 'var(--color-border)' }}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs transition-colors hover:bg-[var(--color-surface-raised)]"
        style={{ color: 'var(--color-text-secondary)' }}
        aria-expanded={isOpen}
      >
        <Link2 className="size-3.5 shrink-0" style={{ color: 'var(--color-text-muted)' }} />
        <span className="min-w-0 truncate" title={`Open links from ${repositoryName} in`}>
          {repositoryName} links
        </span>
        <span
          className="ml-auto min-w-0 truncate"
          style={{ color: current.missing ? '#f87171' : 'var(--color-text-muted)' }}
        >
          {current.label}
        </span>
        <ChevronRight
          className={`size-3.5 shrink-0 transition-transform ${isOpen ? 'rotate-90' : ''}`}
          style={{ color: 'var(--color-text-muted)' }}
        />
      </button>

      {isOpen && (
        <div className="pb-1">
          {options.map((option) => {
            const isSelected = option.key === current.key;
            return (
              <button
                key={option.key}
                onClick={() => {
                  if (!option.missing) void setRepoLinkChoice(repositoryId, option.target);
                }}
                disabled={option.missing}
                className="flex w-full items-center gap-2 py-1.5 pl-8 pr-3 text-left text-xs transition-colors enabled:hover:bg-[var(--color-surface-raised)]"
                style={{
                  color: option.missing
                    ? '#f87171'
                    : isSelected
                      ? 'var(--color-text)'
                      : 'var(--color-text-muted)',
                }}
              >
                <span className="flex-1 truncate">{option.label}</span>
                {isSelected && <Check className="size-3.5 shrink-0 text-indigo-400" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
