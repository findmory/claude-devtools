/**
 * TypographyEditor - global UI and code fonts. They stay when the theme changes.
 */

import {
  CODE_FONT_SUGGESTIONS,
  DEFAULT_CODE_FONT_STACK,
  DEFAULT_UI_FONT_STACK,
  UI_FONT_SUGGESTIONS,
} from '@shared/theme/typography';

import { FontField } from './FontField';

import type { Typography } from '@shared/theme/typography';

interface TypographyEditorProps {
  readonly typography: Typography;
  readonly disabled: boolean;
  readonly onChange: (typography: Typography) => void;
}

export const TypographyEditor = ({
  typography,
  disabled,
  onChange,
}: TypographyEditorProps): React.JSX.Element => (
  <div>
    <FontField
      id="ui"
      label="UI font"
      description="Used for the interface and messages"
      value={typography.uiFont}
      fallback={DEFAULT_UI_FONT_STACK}
      suggestions={UI_FONT_SUGGESTIONS}
      disabled={disabled}
      onChange={(uiFont) => onChange({ ...typography, uiFont })}
    />
    <FontField
      id="code"
      label="Code font"
      description="Used for code, diffs, paths and the terminal"
      value={typography.codeFont}
      fallback={DEFAULT_CODE_FONT_STACK}
      suggestions={CODE_FONT_SUGGESTIONS}
      disabled={disabled}
      onChange={(codeFont) => onChange({ ...typography, codeFont })}
    />
  </div>
);
