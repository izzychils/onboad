import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCw } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { ActionError, type Answer } from '../../lib/api/client';
import { refresh } from '../../lib/api/query';
import { Button, Empty, Notice } from './kit';
import { Modal } from './overlay';

/* Everything that sends something to the backend goes through here, so waiting,
   refusals and "someone else changed it" look the same on every screen. */

const asRefusal = (reason: unknown): ActionError => {
  if (reason instanceof ActionError) return reason;
  console.error(reason);
  return new ActionError('Something went wrong on our side. Please try again.', 500, 'server_error');
};

type Work<T> = () => Promise<Answer<T>>;

/**
 * For a single button. Shows the backend's own sentence either way. A second
 * press waits for the first, unless `many` says that several may run at once,
 * as when someone ticks a list quickly.
 */
export const useAct = ({ many = false } = {}) => {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const act = useCallback(
    async <T,>(work: Work<T>, done?: string): Promise<T | null> => {
      if (running.current && !many) return null;
      running.current = true;
      setBusy(true);
      try {
        const answer = await work();
        const said = done ?? answer.message;
        if (said) toast(said);
        void refresh();
        return answer.data;
      } catch (reason) {
        const refusal = asRefusal(reason);
        toast(refusal.code === 'server_error' && refusal.data.requestId ? `${refusal.message} Reference ${refusal.data.requestId}.` : refusal.message, 'problem');
        // The record moved on while it was on screen, so show where it is now.
        if (refusal.code === 'changed' || refusal.code === 'wrong_status' || refusal.code === 'frozen') void refresh();
        return null;
      } finally {
        running.current = false;
        setBusy(false);
      }
    },
    [toast, many]
  );
  return { act, busy };
};

export interface FormState {
  busy: boolean;
  problem: ActionError | null;
  /** The sentence that belongs beside one field, if there is one. */
  errorOf: (field: string) => string | undefined;
  submit: <T>(work: Work<T>, done?: string) => Promise<T | null>;
  /** Refuse before sending, with the same look as a refusal from the backend. */
  refuse: (message: string, field?: string) => void;
  clear: () => void;
}

/** For a form that stays open until it is saved. */
export const useForm = (): FormState => {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ActionError | null>(null);
  const running = useRef(false);

  const submit = useCallback(
    async <T,>(work: Work<T>, done?: string): Promise<T | null> => {
      if (running.current) return null;
      running.current = true;
      setBusy(true);
      setProblem(null);
      try {
        const answer = await work();
        const said = done ?? answer.message;
        if (said) toast(said);
        void refresh();
        return answer.data;
      } catch (reason) {
        setProblem(asRefusal(reason));
        return null;
      } finally {
        running.current = false;
        setBusy(false);
      }
    },
    [toast]
  );

  return {
    busy,
    problem,
    submit,
    errorOf: (field) => problem?.data.errors?.find((e) => e.field === field)?.message ?? (problem?.field === field ? problem.message : undefined),
    refuse: useCallback((message: string, field?: string) => setProblem(new ActionError(message, 422, 'invalid', field ?? null)), []),
    clear: useCallback(() => setProblem(null), []),
  };
};

const useCountdown = (problem: ActionError | null): number => {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    const total = problem?.code === 'too_many_requests' ? problem.data.retryAfterSeconds ?? 0 : 0;
    setLeft(total);
    if (total === 0) return;
    const until = Date.now() + total * 1000;
    const timer = window.setInterval(() => setLeft(Math.max(0, Math.ceil((until - Date.now()) / 1000))), 1000);
    return () => window.clearInterval(timer);
  }, [problem]);
  return left;
};

const inWords = (seconds: number) => (seconds >= 90 ? `${Math.ceil(seconds / 60)} minutes` : `${seconds} seconds`);

/** What went wrong, with the one thing that helps: wait, load again, or a reference. */
export const Problem: React.FC<{ problem: ActionError | null; onReload?: () => void }> = ({ problem, onReload }) => {
  const left = useCountdown(problem);
  if (!problem) return null;
  const old = problem.code === 'changed' || problem.code === 'wrong_status' || problem.code === 'frozen';
  // With one sentence for each field, those are shown beside the fields too.
  const list = problem.data.errors ?? [];
  return (
    <div role="alert">
      <Notice
        tone="warn"
        action={old && onReload && <Button size="sm" icon={RotateCw} onClick={() => { void refresh(); onReload(); }}>Load the newest</Button>}
      >
        {problem.message}
        {list.length > 1 && <ul className="ob-list">{list.map((e) => <li key={e.field + e.message}>{e.message}</li>)}</ul>}
        {left > 0 && ` You can try again in ${inWords(left)}.`}
        {problem.data.requestId && problem.status >= 500 && <small className="ob-muted"> Reference {problem.data.requestId}</small>}
      </Notice>
    </div>
  );
};

/** A dialog with one save button that waits, explains refusals and keeps what was typed. */
export const FormDialog: React.FC<{
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  note?: React.ReactNode;
  save: string;
  form: FormState;
  onSave: () => void;
  disabled?: boolean;
  danger?: boolean;
  wide?: boolean;
  extra?: React.ReactNode;
  children?: React.ReactNode;
}> = ({ open, onClose, title, note, save, form, onSave, disabled, danger, wide, extra, children }) => {
  const { clear } = form;
  useEffect(() => {
    if (open) clear();
  }, [open, clear]);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      note={note}
      wide={wide}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          {extra}
          <Button tone={danger ? 'danger' : 'ink'} disabled={disabled || form.busy} aria-busy={form.busy} onClick={onSave}>{form.busy ? 'Saving' : save}</Button>
        </>
      }
    >
      <Problem problem={form.problem} onReload={onClose} />
      {children}
    </Modal>
  );
};

/** The place of a page or panel while it loads, or when it could not. */
export const Waiting: React.FC<{ of: { data?: unknown; error?: ActionError; loading: boolean; reload: () => void }; rows?: number; children?: React.ReactNode }> = ({ of, rows = 4, children }) => {
  if (of.data !== undefined) return <>{children}</>;
  if (of.error) {
    const missing = of.error.status === 404;
    return (
      <Empty icon={RotateCw} title={missing ? 'We could not find that' : 'This did not load'} action={!missing && <Button icon={RotateCw} onClick={of.reload}>Try again</Button>}>
        {of.error.message}
        {of.error.data.requestId && of.error.status >= 500 ? ` Reference ${of.error.data.requestId}.` : ''}
      </Empty>
    );
  }
  return (
    <div aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => <span key={i} className="ob-skeleton is-row" />)}
    </div>
  );
};

/** "Show more" under a long list. */
export const More: React.FC<{ of: { hasMore: boolean; loadingMore: boolean; loadMore: () => Promise<void> } }> = ({ of }) => {
  const toast = useToast();
  if (!of.hasMore) return null;
  return (
    <div className="ob-more">
      <Button disabled={of.loadingMore} onClick={() => of.loadMore().catch((reason) => toast(asRefusal(reason).message, 'problem'))}>{of.loadingMore ? 'Loading' : 'Show more'}</Button>
    </div>
  );
};
