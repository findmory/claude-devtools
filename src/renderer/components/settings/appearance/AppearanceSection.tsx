/**
 * AppearanceSection - Settings → Appearance: themes, the theme editor and fonts.
 * The only store-connected part of the tab. The editor always edits the active theme.
 */

import { useEffect, useMemo } from 'react';

import { api } from '@renderer/api';
import { activeThemeFile } from '@renderer/hooks/useTheme';
import { useStore } from '@renderer/store';
import { missingThemeNote } from '@renderer/utils/themeOptions';
import { useShallow } from 'zustand/react/shallow';

import { SettingsSectionHeader } from '../components';

import { ThemePicker } from './ThemePicker';

import type { SafeConfig } from '../hooks/useSettingsConfig';
import type { Typography } from '@shared/theme/typography';

interface AppearanceSectionProps {
  readonly safeConfig: SafeConfig;
  readonly saving: boolean;
  readonly onThemeChange: (themeId: string) => void;
  readonly onTypographyChange: (typography: Typography) => void;
}

export const AppearanceSection = ({
  safeConfig,
  saving,
  onThemeChange,
}: AppearanceSectionProps): React.JSX.Element => {
  const { themeList, customThemes, themeDraft, themesLoaded, themesError } = useStore(
    useShallow((s) => ({
      themeList: s.themeList,
      customThemes: s.customThemes,
      themeDraft: s.themeDraft,
      themesLoaded: s.themesLoaded,
      themesError: s.themesError,
    }))
  );
  const themeId = safeConfig.appearance.themeId;
  const theme = useMemo(
    () => activeThemeFile(themeId, themeDraft, customThemes),
    [themeId, themeDraft, customThemes]
  );
  const usable = useMemo(() => themeList.filter((e) => e.swatches.length > 0), [themeList]);
  const missingNote = useMemo(() => missingThemeNote(themeId, themeList), [themeId, themeList]);
  const canEditFiles = api.themes !== undefined;

  // Save a pending edit and forget the draft when Settings closes
  useEffect(
    () => () => {
      void useStore.getState().endThemeEditing();
    },
    []
  );

  return (
    <div>
      <SettingsSectionHeader title="Theme" />
      <ThemePicker
        entries={usable}
        activeId={theme.id}
        disabled={saving}
        onSelect={onThemeChange}
      />
      {themesLoaded && !themesError && canEditFiles && missingNote && (
        <div className="break-words py-2 text-xs" style={{ color: 'var(--color-text-muted)' }}>
          {missingNote}
        </div>
      )}
    </div>
  );
};
