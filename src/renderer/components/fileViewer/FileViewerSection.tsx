/**
 * FileViewerSection - The right panel's File section: the file a link in
 * Claude's output opened for this tab. Markdown renders formatted (with a
 * Raw toggle); other text shows with line numbers and highlighting.
 * Reloads when the file changes on disk.
 */

import ReactMarkdown from 'react-markdown';

import { api } from '@renderer/api';
import { markdownComponents } from '@renderer/components/chat/markdownComponents';
import { useOpenFileContent } from '@renderer/hooks/useOpenFileContent';
import { useStore } from '@renderer/store';
import { getBaseName } from '@renderer/utils/pathUtils';
import { Code, Copy, ExternalLink, Eye, FileText, X } from 'lucide-react';
import remarkGfm from 'remark-gfm';

import { RightPanelSection } from '../layout/RightPanelSection';

import { TextFileView } from './TextFileView';

import type { OpenFileInPane } from '@renderer/store/slices/uiSlice';

interface FileViewerSectionProps {
  tabId: string;
  file: OpenFileInPane;
  projectRoot: string | null;
  collapsed: boolean;
  onToggle: () => void;
}

const HEADER_BUTTON =
  'rounded p-1 transition-colors hover:bg-[var(--color-surface-overlay)] disabled:cursor-not-allowed disabled:opacity-40';

/** Highlighter language from the file extension; highlightLine accepts aliases like "ts" */
function languageForPath(filePath: string): string {
  const match = /\.([^./]+)$/.exec(filePath);
  return match ? match[1].toLowerCase() : 'text';
}

/** Centered muted message for loading and error states */
const Message = ({ children }: Readonly<{ children: React.ReactNode }>): React.JSX.Element => (
  <div
    className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center text-xs"
    style={{ color: 'var(--color-text-muted)' }}
  >
    {children}
  </div>
);

export const FileViewerSection = ({
  tabId,
  file,
  projectRoot,
  collapsed,
  onToggle,
}: Readonly<FileViewerSectionProps>): React.JSX.Element => {
  const closeFilePane = useStore((s) => s.closeFilePane);
  const setFilePaneView = useStore((s) => s.setFilePaneView);
  const content = useOpenFileContent(file.path, projectRoot);

  const isMarkdown = content?.status === 'ready' && content.kind === 'markdown';
  const openInDefaultApp = (): void => {
    void api.openPath(file.path, projectRoot ?? undefined);
  };

  const actions = (
    <>
      {isMarkdown && (
        <button
          type="button"
          onClick={() => setFilePaneView(tabId, file.view === 'rendered' ? 'raw' : 'rendered')}
          title={file.view === 'rendered' ? 'Show raw markdown' : 'Show rendered markdown'}
          className={HEADER_BUTTON}
          style={{ color: 'var(--color-text-muted)' }}
        >
          {file.view === 'rendered' ? <Code className="size-3.5" /> : <Eye className="size-3.5" />}
        </button>
      )}
      <button
        type="button"
        onClick={() => void navigator.clipboard.writeText(file.path)}
        title="Copy path"
        className={HEADER_BUTTON}
        style={{ color: 'var(--color-text-muted)' }}
      >
        <Copy className="size-3.5" />
      </button>
      <button
        type="button"
        onClick={openInDefaultApp}
        title="Open in default app"
        className={HEADER_BUTTON}
        style={{ color: 'var(--color-text-muted)' }}
      >
        <ExternalLink className="size-3.5" />
      </button>
      <button
        type="button"
        onClick={() => closeFilePane(tabId)}
        title="Close file"
        className={HEADER_BUTTON}
        style={{ color: 'var(--color-text-muted)' }}
      >
        <X className="size-3.5" />
      </button>
    </>
  );

  let body: React.ReactNode;
  if (!content || content.status === 'loading') {
    body = <Message>Loading…</Message>;
  } else if (content.status === 'error') {
    body =
      content.reason === 'missing' ? (
        <Message>
          <p>File no longer exists.</p>
          <p className="break-all">{file.path}</p>
        </Message>
      ) : content.reason === 'denied' ? (
        <Message>{"This file can't be shown."}</Message>
      ) : (
        <Message>
          <p>{content.reason === 'too-large' ? 'This file is too large to show here.' : 'This file is not text.'}</p>
          <button
            type="button"
            onClick={openInDefaultApp}
            className="rounded-md border px-3 py-1.5 transition-colors hover:bg-surface-raised"
            style={{ borderColor: 'var(--color-border-emphasis)', color: 'var(--color-text)' }}
          >
            Open in default app
          </button>
        </Message>
      );
  } else if (content.kind === 'markdown' && file.view === 'rendered') {
    body = (
      <div className="h-full overflow-auto px-4 py-3">
        <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
          {content.content}
        </ReactMarkdown>
      </div>
    );
  } else {
    body = (
      <TextFileView
        content={content.content}
        language={content.kind === 'markdown' ? 'markdown' : languageForPath(file.path)}
        targetLine={file.line}
      />
    );
  }

  return (
    <RightPanelSection
      title="File"
      icon={<FileText className="size-3.5 shrink-0" />}
      detail={getBaseName(file.path)}
      detailTitle={file.path}
      collapsed={collapsed}
      onToggle={onToggle}
      actions={actions}
    >
      {body}
    </RightPanelSection>
  );
};
