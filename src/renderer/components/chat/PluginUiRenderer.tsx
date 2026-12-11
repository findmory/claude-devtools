/**
 * PluginUiRenderer - Draws a plugin pane's element tree (see pluginSurface.ts
 * in the main process for where trees come from).
 *
 * Elements: Box, Text, Button, Input, Select, Link, Code, Markdown, Progress,
 * Svg, Image. Client, Shader and Raster need plugin code or a terminal and are
 * skipped. Clicks, typing and picks go back through `onAction` with the
 * `press` handle the element carried.
 *
 * Plugin SVG and images are drawn through <img> data URLs, so nothing in them
 * runs. Links open in the browser only for http(s) and mailto.
 */
import { createContext, useContext, useState } from 'react';
import ReactMarkdown from 'react-markdown';

import { useOpenLink } from '@renderer/hooks/useOpenLink';
import {
  boxStyle,
  colorOf,
  isTruncating,
  safeHref,
  svgDataUrl,
  textStyle,
} from '@renderer/utils/pluginUiStyle';
import remarkGfm from 'remark-gfm';

import { markdownComponents } from './markdownComponents';

import type { PluginUiAction, PluginUiNode } from '@shared/types/api';

type ActionHandler = (action: PluginUiAction) => void;

const ActionContext = createContext<ActionHandler>(() => undefined);

function propsOf(node: PluginUiNode): Record<string, unknown> {
  return node.props ?? {};
}

function str(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function keyOf(node: PluginUiNode, index: number): string {
  return str(propsOf(node).key) ?? `${node.type}-${index}`;
}

/** Children of a node; `inline` draws Text children as nested spans. */
const Children = ({
  nodes,
  inline,
}: Readonly<{ nodes: PluginUiNode['children']; inline?: boolean }>): React.JSX.Element | null => {
  if (!nodes?.length) return null;
  return (
    <>
      {nodes.map((child, i) =>
        typeof child === 'string' ? (
          <span key={`t-${i}`}>{child}</span>
        ) : (
          <Element key={keyOf(child, i)} node={child} inline={inline} />
        )
      )}
    </>
  );
};

const TextElement = ({
  node,
  inline,
}: Readonly<{ node: PluginUiNode; inline?: boolean }>): React.JSX.Element => {
  const props = propsOf(node);
  const truncate = !inline && isTruncating(props);
  const maxLines = typeof props.maxLines === 'number' ? props.maxLines : undefined;
  return (
    <span
      className={
        inline
          ? undefined
          : `min-w-0 ${truncate ? 'block truncate' : 'whitespace-pre-wrap break-words'}`
      }
      style={{
        ...textStyle(props),
        ...(maxLines && !inline
          ? {
              display: '-webkit-box',
              WebkitLineClamp: maxLines,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden',
            }
          : {}),
      }}
    >
      <Children nodes={node.children} inline />
    </span>
  );
};

const ButtonElement = ({ node }: Readonly<{ node: PluginUiNode }>): React.JSX.Element => {
  const onAction = useContext(ActionContext);
  const props = propsOf(node);
  const label = str(props.label);
  const hotkey = str(props.hotkey);
  const plain = props.plain === true;
  const primary = props.variant === 'primary';
  const disabled = !node.press;
  const base = 'inline-flex min-w-0 items-center gap-1 rounded text-left transition-colors';
  const look = plain
    ? 'hover:underline'
    : primary
      ? 'bg-blue-600 px-2 py-0.5 text-white hover:bg-blue-500'
      : 'border px-2 py-0.5 hover:bg-[var(--color-surface-raised)]';
  return (
    <button
      type="button"
      disabled={disabled}
      title={hotkey ? `${label ?? ''} (${hotkey})` : undefined}
      onClick={() => {
        if (node.press) onAction({ type: 'press', press: node.press, key: str(props.key) });
      }}
      className={`${base} ${look} disabled:cursor-default disabled:opacity-60`}
      style={{
        borderColor: plain || primary ? undefined : 'var(--color-border-emphasis)',
        color: primary
          ? undefined
          : props.dimColor === true
            ? 'var(--color-text-secondary)'
            : 'var(--color-text)',
      }}
    >
      {label && <span className="truncate">{label}</span>}
      <Children nodes={node.children} inline />
    </button>
  );
};

const InputElement = ({ node }: Readonly<{ node: PluginUiNode }>): React.JSX.Element => {
  const onAction = useContext(ActionContext);
  const props = propsOf(node);
  const key = str(props.key);
  const drawn = str(props.value) ?? '';
  const [value, setValue] = useState(drawn);
  const [focused, setFocused] = useState(false);
  const [lastDrawn, setLastDrawn] = useState(drawn);
  const rows = typeof props.rows === 'number' && props.rows > 1 ? Math.min(props.rows, 12) : 1;

  // Take the plugin's value when it changes, unless the person is typing.
  if (drawn !== lastDrawn) {
    setLastDrawn(drawn);
    if (!focused) setValue(drawn);
  }

  const send = (kind: 'change' | 'submit', text: string): void => {
    if (node.press) onAction({ type: 'input', press: node.press, key, kind, value: text });
  };
  const fieldClass =
    'w-full min-w-0 rounded border bg-transparent px-2 py-1 text-xs outline-none focus:border-blue-500';
  const fieldStyle = { borderColor: 'var(--color-border-emphasis)', color: 'var(--color-text)' };
  const common = {
    value,
    placeholder: str(props.placeholder),
    autoFocus: props.autoFocus === true,
    onFocus: () => setFocused(true),
    onBlur: () => setFocused(false),
  };

  return (
    <div className="flex w-full min-w-0 flex-col gap-1">
      {str(props.label) && (
        <span className="text-[11px]" style={{ color: 'var(--color-text-secondary)' }}>
          {str(props.label)}
        </span>
      )}
      <div className="flex min-w-0 items-start gap-1">
        {rows > 1 ? (
          <textarea
            {...common}
            rows={rows}
            className={`${fieldClass} resize-none`}
            style={fieldStyle}
            onChange={(e) => {
              setValue(e.target.value);
              send('change', e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                send('submit', value);
              }
            }}
          />
        ) : (
          <input
            {...common}
            className={fieldClass}
            style={fieldStyle}
            onChange={(e) => {
              setValue(e.target.value);
              send('change', e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                send('submit', value);
              }
            }}
          />
        )}
        {str(props.submitLabel) && (
          <button
            type="button"
            onClick={() => send('submit', value)}
            className="shrink-0 rounded bg-blue-600 px-2 py-1 text-xs text-white hover:bg-blue-500"
          >
            {str(props.submitLabel)}
          </button>
        )}
      </div>
    </div>
  );
};

const SelectElement = ({ node }: Readonly<{ node: PluginUiNode }>): React.JSX.Element => {
  const onAction = useContext(ActionContext);
  const props = propsOf(node);
  const options = Array.isArray(props.options)
    ? props.options.filter(
        (o): o is { value: string; label?: string } =>
          typeof o === 'object' &&
          o !== null &&
          typeof (o as { value?: unknown }).value === 'string'
      )
    : [];
  return (
    <label className="flex min-w-0 items-center gap-2 text-xs">
      {str(props.label) && (
        <span style={{ color: 'var(--color-text-secondary)' }}>{str(props.label)}</span>
      )}
      <select
        value={str(props.value) ?? ''}
        onChange={(e) => {
          if (node.press) {
            onAction({
              type: 'select',
              press: node.press,
              key: str(props.key),
              value: e.target.value,
            });
          }
        }}
        className="min-w-0 rounded border bg-transparent px-1 py-0.5"
        style={{ borderColor: 'var(--color-border-emphasis)', color: 'var(--color-text)' }}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label ?? o.value}
          </option>
        ))}
      </select>
    </label>
  );
};

const ProgressElement = ({ node }: Readonly<{ node: PluginUiNode }>): React.JSX.Element => {
  const props = propsOf(node);
  const max = typeof props.max === 'number' && props.max > 0 ? props.max : 1;
  const value = typeof props.value === 'number' ? Math.max(0, Math.min(props.value, max)) : null;
  return (
    <div className="flex w-full min-w-0 flex-col gap-0.5 text-[11px]">
      <div className="flex justify-between" style={{ color: 'var(--color-text-secondary)' }}>
        <span className="truncate">{str(props.label)}</span>
        {str(props.valueText) && <span>{str(props.valueText)}</span>}
      </div>
      <div className="h-1 w-full overflow-hidden rounded bg-[var(--color-surface-raised)]">
        <div
          className={value === null ? 'h-full w-1/3 animate-pulse' : 'h-full'}
          style={{
            width: value === null ? undefined : `${(value / max) * 100}%`,
            backgroundColor: colorOf(props.color) ?? '#3b82f6',
          }}
        />
      </div>
    </div>
  );
};

const Element = ({
  node,
  inline,
}: Readonly<{ node: PluginUiNode; inline?: boolean }>): React.JSX.Element | null => {
  const props = propsOf(node);
  const openLink = useOpenLink();
  switch (node.type) {
    case 'Box':
      return (
        <div style={boxStyle(props)}>
          <Children nodes={node.children} />
        </div>
      );
    case 'Text':
      return <TextElement node={node} inline={inline} />;
    case 'Button':
      return <ButtonElement node={node} />;
    case 'Input':
      return <InputElement node={node} />;
    case 'Select':
      return <SelectElement node={node} />;
    case 'Progress':
      return <ProgressElement node={node} />;
    case 'Link': {
      const href = safeHref(props.href);
      const label = str(props.label) ?? str(props.href) ?? '';
      return (
        <button
          type="button"
          disabled={!href}
          onClick={(e) => href && openLink(href, e)}
          className="min-w-0 truncate text-left text-blue-400 hover:underline disabled:text-inherit disabled:no-underline"
          title={href ?? undefined}
        >
          {label}
          <Children nodes={node.children} inline />
        </button>
      );
    }
    case 'Code':
      return (
        <pre
          className="w-full min-w-0 overflow-x-auto rounded p-2 font-mono text-[11px]"
          style={{ backgroundColor: 'var(--code-bg, var(--color-surface-raised))' }}
        >
          {str(props.source) ?? ''}
        </pre>
      );
    case 'Markdown':
      return (
        <div
          className="prose prose-sm min-w-0 max-w-none text-xs"
          style={{ opacity: props.dimColor === true ? 0.7 : undefined }}
        >
          <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
            {str(props.text) ?? ''}
          </ReactMarkdown>
        </div>
      );
    case 'Svg': {
      const src = svgDataUrl(props.source);
      if (!src) return null;
      const width = typeof props.width === 'number' ? props.width : undefined;
      const height = typeof props.height === 'number' ? props.height : undefined;
      return (
        <img
          src={src}
          alt={str(props.alt) ?? ''}
          width={width}
          height={height}
          className="shrink-0"
          draggable={false}
        />
      );
    }
    case 'Image': {
      const src = str(props.src) ?? str(props.source);
      if (!src || !/^data:image\/(?:png|jpeg|gif|webp);base64,/.test(src)) return null;
      return <img src={src} alt={str(props.alt) ?? ''} className="max-w-full" />;
    }
    default:
      // Client, Shader, Raster and unknown elements need code this app does not run.
      return null;
  }
};

export const PluginUiRenderer = ({
  tree,
  onAction,
}: Readonly<{ tree: PluginUiNode; onAction: ActionHandler }>): React.JSX.Element => (
  <ActionContext.Provider value={onAction}>
    <div className="flex min-w-0 flex-col text-xs" style={{ color: 'var(--color-text)' }}>
      <Element node={tree} />
    </div>
  </ActionContext.Provider>
);
