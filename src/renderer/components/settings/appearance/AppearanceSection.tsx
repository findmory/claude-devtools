/**
 * AppearanceSection - Settings → Appearance: themes, the theme editor and fonts.
 * The only store-connected part of the tab. The editor always edits the active theme.
 * SettingsView ends theme editing when Settings closes, so Revert survives tab switches.
 */

import { useCallback, useMemo, useState } from 'react';

import { api } from '@renderer/api';
import { confirm } from '@renderer/components/common/ConfirmDialog';
import { activeThemeFile } from '@renderer/hooks/useTheme';
import { useStore } from '@renderer/store';
import {
  actionMessage,
  describeImportResult,
  missingThemeNote,
  readDroppedThemeFile,
  themeFileProblems,
} from '@renderer/utils/themeOptions';
import { DEFAULT_THEME_ID, isBuiltinThemeId } from '@shared/theme/builtins';
import { useShallow } from 'zustand/react/shallow';

import { SettingsSectionHeader } from '../components';

import { AdvancedRoles } from './AdvancedRoles';
import { EditorStatus } from './EditorStatus';
import { PaletteEditor } from './PaletteEditor';
import { ThemeActions } from './ThemeActions';
import { ThemePicker } from './ThemePicker';
import { ThemeProblems } from './ThemeProblems';
import { TypographyEditor } from './TypographyEditor';

import type { SafeConfig } from '../hooks/useSettingsConfig';
import type { ImportMessage } from '@renderer/utils/themeOptions';
import type { ThemeDuplicateMode } from '@shared/theme/types';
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
  onTypographyChange,
}: AppearanceSectionProps): React.JSX.Element => {
  const {
    themeList,
    customThemes,
    themeDraft,
    themeSaveStatus,
    themeSaveError,
    themeRevertSnapshots,
    updateThemeDraft,
    revertThemeEdits,
    themesLoaded,
    themesError,
    duplicateTheme,
    renameTheme,
    deleteTheme,
    exportTheme,
    importThemeFromFile,
    importThemeFromText,
    revealThemeFile,
  } = useStore(
    useShallow((s) => ({
      themeList: s.themeList,
      customThemes: s.customThemes,
      themeDraft: s.themeDraft,
      themeSaveStatus: s.themeSaveStatus,
      themeSaveError: s.themeSaveError,
      themeRevertSnapshots: s.themeRevertSnapshots,
      updateThemeDraft: s.updateThemeDraft,
      revertThemeEdits: s.revertThemeEdits,
      themesLoaded: s.themesLoaded,
      themesError: s.themesError,
      duplicateTheme: s.duplicateTheme,
      renameTheme: s.renameTheme,
      deleteTheme: s.deleteTheme,
      exportTheme: s.exportTheme,
      importThemeFromFile: s.importThemeFromFile,
      importThemeFromText: s.importThemeFromText,
      revealThemeFile: s.revealThemeFile,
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
  const [message, setMessage] = useState<ImportMessage | null>(null);
  const [busy, setBusy] = useState(false);
  const problems = useMemo(() => themeFileProblems(themeList), [themeList]);
  const builtIn = isBuiltinThemeId(theme.id);
  // A missing theme file falls back to Default Dark: theme.id differs from themeId, so not editable
  const editable = canEditFiles && theme.id === themeId && !builtIn;

  /** Runs one action at a time and shows its message */
  const run = useCallback(async (action: () => Promise<ImportMessage | null>) => {
    setBusy(true);
    try {
      setMessage(await action());
    } finally {
      setBusy(false);
    }
  }, []);

  const handleDuplicate = (name: string, mode: ThemeDuplicateMode): void =>
    void run(async () => {
      const result = await duplicateTheme(theme.id, name, mode);
      if (result.ok) onThemeChange(result.data.id);
      return actionMessage(result, `Created "${name}"`, 'Duplicate failed');
    });

  const handleRename = (name: string): void =>
    void run(async () =>
      actionMessage(await renameTheme(theme.id, name), 'Renamed', 'Rename failed')
    );

  const handleDelete = (): void =>
    void run(async () => {
      const ok = await confirm({
        title: 'Delete theme?',
        message: `"${theme.name}" will be removed from the themes folder.`,
        confirmLabel: 'Delete',
        variant: 'danger',
      });
      if (!ok) return null;
      onThemeChange(DEFAULT_THEME_ID);
      return actionMessage(await deleteTheme(theme.id), `Deleted "${theme.name}"`, 'Delete failed');
    });

  const handleExport = (): void =>
    void run(async () => {
      const result = await exportTheme(theme.id);
      if (result.ok && result.data === null) return null;
      return actionMessage(result, result.ok ? `Exported to ${result.data ?? ''}` : '', 'Export failed');
    });

  const handleImportFile = (): void =>
    void run(async () => {
      const result = await importThemeFromFile();
      return result ? describeImportResult(result) : null;
    });

  const handleImportText = (text: string): void =>
    void run(async () => {
      const result = await importThemeFromText(text);
      return result ? describeImportResult(result) : null;
    });

  const handleReveal = (stem: string): void =>
    void run(async () => {
      const result = await revealThemeFile(stem);
      return result.ok ? null : actionMessage(result, '', 'Could not show the file');
    });

  const handleDrop = (event: React.DragEvent<HTMLDivElement>): void => {
    if (!canEditFiles) return;
    event.preventDefault();
    const file = event.dataTransfer.files[0];
    if (!file) return;
    void run(async () => {
      const read = await readDroppedThemeFile(file);
      if ('error' in read) return { kind: 'error', title: 'Import failed', details: [read.error] };
      const result = await importThemeFromText(read.text);
      return result ? describeImportResult(result) : null;
    });
  };

  return (
    <div onDragOver={(e) => canEditFiles && e.preventDefault()} onDrop={handleDrop}>
      <SettingsSectionHeader title="Theme" />
      <ThemePicker
        entries={usable}
        activeId={theme.id}
        disabled={saving}
        onSelect={onThemeChange}
      />
      {canEditFiles && (
        <ThemeActions
          key={theme.id}
          theme={theme}
          builtIn={builtIn}
          busy={busy || saving}
          onDuplicate={handleDuplicate}
          onRename={handleRename}
          onDelete={handleDelete}
          onExport={handleExport}
          onImportFile={handleImportFile}
          onImportText={handleImportText}
        />
      )}
      {message && (
        <div className="py-2 text-xs" role="status">
          <div
            className="break-words font-medium"
            style={{
              color:
                message.kind === 'error' ? 'var(--tool-result-error-text)' : 'var(--color-text)',
            }}
          >
            {message.title}
          </div>
          {message.details.map((line, i) => (
            <div
              key={`${i}-${line}`}
              className="break-words"
              style={{ color: 'var(--color-text-muted)' }}
            >
              {line}
            </div>
          ))}
        </div>
      )}
      {themesLoaded && !themesError && canEditFiles && missingNote && (
        <div className="break-words py-2 text-xs" style={{ color: 'var(--color-text-muted)' }}>
          {missingNote}
        </div>
      )}
      <ThemeProblems problems={problems} canReveal={canEditFiles} onReveal={handleReveal} />
      <SettingsSectionHeader title="Palette" />
      <EditorStatus
        builtIn={builtIn}
        canEditFiles={canEditFiles}
        status={themeSaveStatus}
        error={themeSaveError}
        canRevert={editable && theme.id in themeRevertSnapshots}
        onRevert={() => void revertThemeEdits(theme.id)}
      />
      <PaletteEditor theme={theme} readOnly={!editable} onChange={updateThemeDraft} />
      <AdvancedRoles theme={theme} readOnly={!editable} onChange={updateThemeDraft} />
      <SettingsSectionHeader title="Fonts" />
      <TypographyEditor
        typography={safeConfig.appearance.typography}
        disabled={saving}
        onChange={onTypographyChange}
      />
    </div>
  );
};
