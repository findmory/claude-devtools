/**
 * AdvancedRoles - every role by group, plus pinned variables (locked colors).
 * The banner stays visible while collapsed, because locked colors ignore palette edits.
 */

import { useMemo, useState } from 'react';

import {
  lockedColorsMessage,
  paletteFields,
  pinnedVariables,
  ROLE_GROUPS,
  roleFields,
  setRole,
  unpinAll,
  unpinVariable,
} from '@shared/theme/edit';
import { ChevronDown, ChevronRight } from 'lucide-react';

import { RoleField } from './RoleField';

import type { ThemeFile } from '@shared/theme/types';

interface AdvancedRolesProps {
  readonly theme: ThemeFile;
  readonly readOnly: boolean;
  readonly onChange: (theme: ThemeFile) => void;
}

export const AdvancedRoles = ({
  theme,
  readOnly,
  onChange,
}: AdvancedRolesProps): React.JSX.Element => {
  const [open, setOpen] = useState(false);
  const pins = useMemo(() => pinnedVariables(theme), [theme]);
  const roles = useMemo(() => roleFields(theme), [theme]);
  const palette = useMemo(() => paletteFields(theme), [theme]);
  const Chevron = open ? ChevronDown : ChevronRight;

  return (
    <div className="py-2">
      {pins.length > 0 && (
        <div
          data-testid="pins-banner"
          className="mb-2 flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-xs"
          style={{
            borderColor: 'var(--warning-border, var(--color-border))',
            color: 'var(--color-text-secondary)',
          }}
        >
          <span>{lockedColorsMessage(pins.length)}</span>
          <button
            type="button"
            data-testid="pins-unpin-all"
            disabled={readOnly}
            onClick={() => onChange(unpinAll(theme))}
            className="shrink-0 underline disabled:no-underline disabled:opacity-50"
          >
            Unpin all
          </button>
        </div>
      )}
      <button
        type="button"
        data-testid="advanced-toggle"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-1 text-sm"
        style={{ color: 'var(--color-text)' }}
      >
        <Chevron className="size-4" />
        Advanced roles
      </button>
      {open && (
        <div className="mt-2 flex flex-col gap-3 pl-5">
          {ROLE_GROUPS.map((group) => (
            <div key={group.id}>
              <div
                className="mb-1 text-xs font-medium"
                style={{ color: 'var(--color-text-muted)' }}
              >
                {group.label}
              </div>
              {group.keys.map((key) => (
                <RoleField
                  key={key}
                  model={roles.get(key)!}
                  palette={palette}
                  disabled={readOnly}
                  onChange={(value) => onChange(setRole(theme, key, value))}
                />
              ))}
            </div>
          ))}
          {pins.length > 0 && (
            <div>
              <div
                className="mb-1 text-xs font-medium"
                style={{ color: 'var(--color-text-muted)' }}
              >
                Locked colors
              </div>
              {pins.map((pin) => (
                <div key={pin.name} className="flex items-center gap-2 py-0.5 text-xs">
                  <span
                    className="w-56 shrink-0 truncate font-mono"
                    style={{ color: 'var(--color-text)' }}
                  >
                    {pin.name}
                  </span>
                  <span
                    className="min-w-0 flex-1 truncate font-mono"
                    style={{ color: 'var(--color-text-muted)' }}
                  >
                    {pin.value}
                  </span>
                  <button
                    type="button"
                    data-testid={`pin-unpin-${pin.name}`}
                    disabled={readOnly}
                    onClick={() => onChange(unpinVariable(theme, pin.name))}
                    className="shrink-0 underline disabled:no-underline disabled:opacity-50"
                    style={{ color: 'var(--color-text-secondary)' }}
                  >
                    Unpin
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
