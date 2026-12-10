/**
 * RightPanelSection - One foldable section of the right panel.
 *
 * Unfolded sections share the panel's height equally; a folded one shrinks
 * to its header. With `keepMounted` the body stays mounted (hidden) while
 * folded, so a running shell survives; otherwise it unmounts.
 */

import { ChevronDown, ChevronRight } from 'lucide-react';

interface RightPanelSectionProps {
  title: string;
  /** Muted text after the title, e.g. the terminal's folder */
  detail?: string;
  detailTitle?: string;
  icon?: React.ReactNode;
  collapsed: boolean;
  onToggle: () => void;
  /** Buttons on the right of the header (close, restart) */
  actions?: React.ReactNode;
  keepMounted?: boolean;
  children: React.ReactNode;
}

export const RightPanelSection = ({
  title,
  detail,
  detailTitle,
  icon,
  collapsed,
  onToggle,
  actions,
  keepMounted = false,
  children,
}: Readonly<RightPanelSectionProps>): React.JSX.Element => {
  const Chevron = collapsed ? ChevronRight : ChevronDown;
  return (
    <section
      className={`flex min-h-0 flex-col border-b ${collapsed ? 'shrink-0' : 'flex-1'}`}
      style={{ borderColor: 'var(--color-border)' }}
      aria-label={title}
    >
      <div
        className="flex h-8 shrink-0 items-center gap-1 pl-1 pr-2"
        style={{
          backgroundColor: 'var(--color-surface-raised)',
          borderBottom: collapsed ? undefined : '1px solid var(--color-border)',
        }}
      >
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={!collapsed}
          title={collapsed ? `Show ${title}` : `Collapse ${title}`}
          className="flex min-w-0 flex-1 items-center gap-1.5 rounded px-1 py-0.5 text-left text-xs"
          style={{ color: 'var(--color-text-secondary)' }}
        >
          <Chevron className="size-3.5 shrink-0" style={{ color: 'var(--color-text-muted)' }} />
          {icon}
          <span className="shrink-0 font-semibold uppercase tracking-wide">{title}</span>
          {detail && (
            <span
              className="min-w-0 truncate"
              style={{ color: 'var(--color-text-muted)' }}
              title={detailTitle}
            >
              {detail}
            </span>
          )}
        </button>
        {actions}
      </div>
      {(keepMounted || !collapsed) && (
        <div className="min-h-0 flex-1" style={{ display: collapsed ? 'none' : undefined }}>
          {children}
        </div>
      )}
    </section>
  );
};
