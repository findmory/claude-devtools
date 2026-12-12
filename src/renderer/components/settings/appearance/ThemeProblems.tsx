/**
 * ThemeProblems - theme files with errors or warnings. Files the app can't load or delete
 * (bad file name, built-in name) can be shown in the folder to fix by hand.
 */

import type { ThemeFileProblem } from '@renderer/utils/themeOptions';

interface ThemeProblemsProps {
  readonly problems: readonly ThemeFileProblem[];
  readonly canReveal: boolean;
  readonly onReveal: (id: string) => void;
}

export const ThemeProblems = ({
  problems,
  canReveal,
  onReveal,
}: ThemeProblemsProps): React.JSX.Element | null => {
  if (problems.length === 0) return null;
  return (
    <div className="py-2 text-xs">
      <div style={{ color: 'var(--color-text-muted)' }}>
        Some theme files have problems. Fix or delete them in the themes folder.
      </div>
      {problems.map((problem) => (
        <div key={problem.id} className="flex items-start gap-2 break-words py-0.5">
          <div className="min-w-0 flex-1">
            <span style={{ color: 'var(--warning-text)' }}>{problem.name}: </span>
            <span style={{ color: 'var(--color-text-muted)' }}>{problem.errors.join(' · ')}</span>
          </div>
          {canReveal && (
            <button
              type="button"
              data-testid={`theme-problem-reveal-${problem.id}`}
              onClick={() => onReveal(problem.id)}
              className="shrink-0 underline"
              style={{ color: 'var(--color-text-secondary)' }}
            >
              Show file
            </button>
          )}
        </div>
      ))}
    </div>
  );
};
