/**
 * Cards for what Claude asks mid-turn: tool permissions, multiple-choice
 * questions (AskUserQuestion) and plan approval (ExitPlanMode). They float in
 * the composer's overlay stack; answering one sends a decision to the main
 * process, which maps it to the SDK result.
 */

import { useState } from 'react';
import ReactMarkdown from 'react-markdown';

import { ClipboardList, MessageCircleQuestion, ShieldQuestion } from 'lucide-react';
import remarkGfm from 'remark-gfm';

import { markdownComponents } from './markdownComponents';

import type {
  AgentPermissionDecision,
  AgentPermissionRequest,
  AgentPlanRequest,
  AgentQuestion,
  AgentQuestionRequest,
  AgentToolPermissionRequest,
} from '@shared/types/api';

type Respond = (decision: AgentPermissionDecision) => void;

const CARD = 'rounded-lg border border-border-emphasis bg-surface-raised p-3 text-sm shadow-lg';
const SECONDARY_BUTTON =
  'rounded-md border border-border px-3 py-1 text-xs text-text-secondary transition-colors hover:bg-surface hover:text-text disabled:opacity-40';
const PRIMARY_BUTTON =
  'rounded-md bg-text px-3 py-1 text-xs font-medium text-surface transition-opacity hover:opacity-90 disabled:opacity-30';
const LINK_BUTTON = 'text-xs text-text-muted underline-offset-2 hover:text-text hover:underline';

/** Optional note sent with a refusal, so Claude continues with it instead of stopping. */
const NoteInput = ({
  placeholder,
  submitLabel,
  onSubmit,
  onCancel,
}: Readonly<{
  placeholder: string;
  submitLabel: string;
  onSubmit: (note: string) => void;
  onCancel: () => void;
}>): React.JSX.Element => {
  const [note, setNote] = useState('');
  return (
    <div className="mt-3 flex items-center gap-2">
      <input
        // Opened by an explicit click, so taking focus is expected here
        autoFocus
        value={note}
        onChange={(e) => setNote(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && note.trim()) {
            e.preventDefault();
            onSubmit(note);
          } else if (e.key === 'Escape') {
            e.preventDefault();
            onCancel();
          }
        }}
        placeholder={placeholder}
        className="min-w-0 flex-1 rounded-md border border-border bg-surface px-2 py-1 text-xs text-text placeholder:text-text-muted focus:border-border-emphasis focus:outline-none"
      />
      <button className={SECONDARY_BUTTON} onClick={onCancel}>
        Cancel
      </button>
      <button className={PRIMARY_BUTTON} disabled={!note.trim()} onClick={() => onSubmit(note)}>
        {submitLabel}
      </button>
    </div>
  );
};

const ToolPermissionCard = ({
  request,
  onRespond,
}: Readonly<{ request: AgentToolPermissionRequest; onRespond: Respond }>): React.JSX.Element => {
  const [noting, setNoting] = useState(false);
  // defaultToNo: Allow is not the highlighted choice
  const allowClass = request.defaultToNo ? SECONDARY_BUTTON : PRIMARY_BUTTON;
  return (
    <div className={CARD}>
      <div className="flex items-start gap-2">
        <ShieldQuestion className="mt-0.5 size-4 shrink-0 text-text-secondary" />
        <div className="min-w-0 flex-1">
          <div className="font-medium text-text">{request.title}</div>
          {request.description && (
            <div className="mt-0.5 text-xs text-text-secondary">{request.description}</div>
          )}
          {request.detail && (
            <pre className="mt-2 max-h-32 overflow-auto whitespace-pre-wrap break-all rounded bg-surface px-2 py-1 font-mono text-xs text-text-secondary">
              {request.detail}
            </pre>
          )}
        </div>
      </div>
      {noting ? (
        <NoteInput
          placeholder="Tell Claude what to do instead"
          submitLabel="Deny and send"
          onSubmit={(message) => onRespond({ type: 'deny', message })}
          onCancel={() => setNoting(false)}
        />
      ) : (
        <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
          <button className={`${LINK_BUTTON} mr-auto`} onClick={() => setNoting(true)}>
            Deny with a note…
          </button>
          <button className={SECONDARY_BUTTON} onClick={() => onRespond({ type: 'deny' })}>
            Deny
          </button>
          {request.alwaysAllowLabel && (
            <button
              className={SECONDARY_BUTTON}
              title={request.alwaysAllowLabel}
              onClick={() => onRespond({ type: 'allow', always: true })}
            >
              <span className="block max-w-72 truncate">{request.alwaysAllowLabel}</span>
            </button>
          )}
          <button className={allowClass} onClick={() => onRespond({ type: 'allow' })}>
            Allow once
          </button>
        </div>
      )}
    </div>
  );
};

interface QuestionAnswer {
  selected: string[];
  other: string;
  otherActive: boolean;
}

const EMPTY_ANSWER: QuestionAnswer = { selected: [], other: '', otherActive: false };

/** Comma-separated labels (plus the "Other" text), the format the CLI sends. */
function formatAnswer(answer: QuestionAnswer): string {
  const parts = [...answer.selected];
  if (answer.otherActive && answer.other.trim()) parts.push(answer.other.trim());
  return parts.join(', ');
}

const QuestionBlock = ({
  question,
  answer,
  onChange,
}: Readonly<{
  question: AgentQuestion;
  answer: QuestionAnswer;
  onChange: (answer: QuestionAnswer) => void;
}>): React.JSX.Element => {
  const toggle = (label: string): void => {
    if (question.multiSelect) {
      const selected = answer.selected.includes(label)
        ? answer.selected.filter((l) => l !== label)
        : [...answer.selected, label];
      onChange({ ...answer, selected });
    } else {
      onChange({ ...answer, selected: [label], otherActive: false });
    }
  };
  const toggleOther = (): void => {
    const otherActive = question.multiSelect ? !answer.otherActive : true;
    onChange({
      ...answer,
      otherActive,
      selected: question.multiSelect ? answer.selected : [],
    });
  };
  const optionClass = (active: boolean): string =>
    `w-full rounded-md border px-2.5 py-1.5 text-left transition-colors ${
      active
        ? 'border-text-secondary bg-surface text-text'
        : 'border-border text-text-secondary hover:bg-surface hover:text-text'
    }`;
  const preview = question.options.find(
    (o) => o.preview && answer.selected.includes(o.label)
  )?.preview;

  return (
    <div className="mt-2">
      <div className="flex items-baseline gap-2">
        {question.header && (
          <span className="shrink-0 rounded bg-surface px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-text-muted">
            {question.header}
          </span>
        )}
        <span className="text-text">{question.question}</span>
      </div>
      {question.multiSelect && (
        <div className="mt-0.5 text-xs text-text-muted">Choose any that apply</div>
      )}
      <div className="mt-2 grid gap-1.5">
        {question.options.map((option) => (
          <button
            key={option.label}
            className={optionClass(answer.selected.includes(option.label))}
            onClick={() => toggle(option.label)}
          >
            <div className="text-xs font-medium">{option.label}</div>
            {option.description && (
              <div className="text-xs text-text-muted">{option.description}</div>
            )}
          </button>
        ))}
        <button className={optionClass(answer.otherActive)} onClick={toggleOther}>
          <div className="text-xs font-medium">Other</div>
        </button>
        {answer.otherActive && (
          <input
            autoFocus
            value={answer.other}
            onChange={(e) => onChange({ ...answer, other: e.target.value })}
            placeholder="Type your answer"
            className="rounded-md border border-border bg-surface px-2 py-1 text-xs text-text placeholder:text-text-muted focus:border-border-emphasis focus:outline-none"
          />
        )}
      </div>
      {preview && (
        <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap rounded bg-surface px-2 py-1 font-mono text-xs text-text-secondary">
          {preview}
        </pre>
      )}
    </div>
  );
};

const QuestionCard = ({
  request,
  onRespond,
}: Readonly<{ request: AgentQuestionRequest; onRespond: Respond }>): React.JSX.Element => {
  const [answers, setAnswers] = useState<Record<string, QuestionAnswer>>({});
  const formatted = request.questions.map((q) => formatAnswer(answers[q.question] ?? EMPTY_ANSWER));
  const complete = formatted.every((a) => a.length > 0);

  const submit = (): void => {
    const result: Record<string, string> = {};
    request.questions.forEach((q, i) => (result[q.question] = formatted[i]));
    onRespond({ type: 'answer', answers: result });
  };

  return (
    <div className={CARD}>
      <div className="flex items-start gap-2">
        <MessageCircleQuestion className="mt-0.5 size-4 shrink-0 text-text-secondary" />
        <div className="min-w-0 flex-1">
          <div className="font-medium text-text">{request.title}</div>
          {request.questions.map((q) => (
            <QuestionBlock
              key={q.question}
              question={q}
              answer={answers[q.question] ?? EMPTY_ANSWER}
              onChange={(answer) => setAnswers((prev) => ({ ...prev, [q.question]: answer }))}
            />
          ))}
        </div>
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <button className={SECONDARY_BUTTON} onClick={() => onRespond({ type: 'deny' })}>
          Dismiss
        </button>
        <button className={PRIMARY_BUTTON} disabled={!complete} onClick={submit}>
          Submit
        </button>
      </div>
    </div>
  );
};

const PlanCard = ({
  request,
  onRespond,
}: Readonly<{ request: AgentPlanRequest; onRespond: Respond }>): React.JSX.Element => {
  const [noting, setNoting] = useState(false);
  return (
    <div className={CARD}>
      <div className="flex items-center gap-2">
        <ClipboardList className="size-4 shrink-0 text-text-secondary" />
        <div className="font-medium text-text">{request.title}</div>
      </div>
      <div className="prose-sm mt-2 max-h-64 overflow-y-auto rounded border border-border bg-surface px-3 py-2 text-text">
        <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
          {request.plan}
        </ReactMarkdown>
      </div>
      {noting ? (
        <NoteInput
          placeholder="What should Claude change in the plan?"
          submitLabel="Send"
          onSubmit={(message) => onRespond({ type: 'deny', message })}
          onCancel={() => setNoting(false)}
        />
      ) : (
        <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
          <button className={`${LINK_BUTTON} mr-auto`} onClick={() => setNoting(true)}>
            Keep planning with a note…
          </button>
          <button className={SECONDARY_BUTTON} onClick={() => onRespond({ type: 'deny' })}>
            Keep planning
          </button>
          <button
            className={SECONDARY_BUTTON}
            onClick={() => onRespond({ type: 'approvePlan', mode: 'default' })}
          >
            Approve, ask before edits
          </button>
          <button
            className={PRIMARY_BUTTON}
            onClick={() => onRespond({ type: 'approvePlan', mode: 'acceptEdits' })}
          >
            Approve, accept edits
          </button>
        </div>
      )}
    </div>
  );
};

export const AgentRequestCard = ({
  request,
  onRespond,
}: Readonly<{ request: AgentPermissionRequest; onRespond: Respond }>): React.JSX.Element => {
  if (request.kind === 'question') return <QuestionCard request={request} onRespond={onRespond} />;
  if (request.kind === 'plan') return <PlanCard request={request} onRespond={onRespond} />;
  return <ToolPermissionCard request={request} onRespond={onRespond} />;
};
