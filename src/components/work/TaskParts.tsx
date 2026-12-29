import React, { useContext, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { CalendarDays, Link2, MessageSquare, Pencil, Send } from 'lucide-react';
import { ExampleContext } from '../../context/NamesContext';
import { useWorkspace } from '../../context/WorkspaceContext';
import { call, changed } from '../../lib/api/client';
import { useApi } from '../../lib/api/query';
import type { CheckItem, Goal, GoalsPage, Priority, Project, Task, TaskDetail, TaskStatus } from '../../types/api';
import { addDays, dateTime, dayShort, daysBetween, relativeDay, today } from '../../lib/format';
import { useOrgPath } from '../../lib/hooks';
import { FormDialog, Waiting, useAct, useForm } from '../ui/forms';
import { Avatar, Badge, Button, Facts, Field, Input, Notice, Pill, Select, TextArea, Tick, Timeline, UnitTag } from '../ui/kit';
import { Drawer, ReasonDialog } from '../ui/overlay';

export const STATUSES: TaskStatus[] = ['Backlog', 'Ready', 'Doing', 'Blocked', 'Review', 'Done'];
const PRIORITIES: Priority[] = ['Low', 'Normal', 'High', 'Urgent'];

/** Earliest first. Tasks without a day come last. */
export const byDue = (a: Task, b: Task) => (a.due ?? '9999').localeCompare(b.due ?? '9999');

/**
 * Moves a task, asking for a reason first when the rules need one. The card
 * sits in its new column straight away and goes back if the move is refused.
 */
export const useTaskMove = () => {
  const { at } = useWorkspace();
  const { act } = useAct({ many: true });
  const [asking, setAsking] = useState<{ task: Task; status: TaskStatus } | null>(null);
  const [moving, setMoving] = useState<Record<string, { status: TaskStatus; version: number }>>({});

  const run = async (task: Task, status: TaskStatus, reason?: string) => {
    setMoving((prev) => ({ ...prev, [task.id]: { status, version: task.version } }));
    const saved = await act(() => call<TaskDetail>('POST', at(`/tasks/${task.id}/move`), { version: task.version, status, ...(reason ? { reason } : {}) }));
    if (!saved) setMoving(({ [task.id]: _refused, ...rest }) => rest);
  };
  return {
    move: (task: Task, status: TaskStatus) => {
      if (task.status === status) return;
      if (task.status === 'Done' || status === 'Blocked') setAsking({ task, status });
      else void run(task, status);
    },
    /** The tasks as they will be once the moves on their way are saved. */
    placed: <T extends Task>(tasks: T[]): T[] =>
      tasks.map((task) => (moving[task.id]?.version === task.version ? { ...task, status: moving[task.id].status, late: task.late && moving[task.id].status !== 'Done' } : task)),
    dialog: (
      <ReasonDialog
        open={asking !== null}
        onClose={() => setAsking(null)}
        title={asking?.status === 'Blocked' ? 'What is blocking it?' : 'Reopen this task?'}
        note={asking?.status === 'Blocked' ? 'The team sees this, so name the person or thing you are waiting for.' : 'It goes back on the board and the reason stays in its history.'}
        confirm={asking?.status === 'Blocked' ? 'Mark as blocked' : 'Reopen task'}
        onConfirm={(reason) => asking && void run(asking.task, asking.status, reason)}
      />
    ),
  };
};

export const DueText: React.FC<{ task: Pick<Task, 'status' | 'due' | 'late' | 'completedAt'> }> = ({ task }) => {
  const done = task.status === 'Done' && task.completedAt;
  if (!done && !task.due) return null;
  return (
    <span className={`ob-due ${task.late ? 'is-late' : ''}`}>
      <CalendarDays size={12} aria-hidden />
      {done ? `Done ${dayShort(task.completedAt as string)}` : task.late ? `${daysBetween(task.due as string, today())}d late` : relativeDay(task.due as string)}
    </span>
  );
};

/* ------------------------------------------------------------------- board */

export const TaskCard: React.FC<{ task: Task; all: Task[]; onOpen: (id: string) => void }> = ({ task, all, onOpen }) => {
  const { person, personName } = useWorkspace();
  const waiting = all.find((other) => task.dependsOn.includes(other.id) && other.status !== 'Done');
  const ticked = task.subtasks.filter((s) => s.done).length;
  return (
    <button type="button" className="ob-card" onClick={() => onOpen(task.id)}>
      <span className="ob-card-title">{task.title}</span>
      {task.status === 'Blocked' && task.blockedReason && <span className="ob-card-wait">{task.blockedReason}</span>}
      {waiting && task.status !== 'Done' && (
        <span className="ob-card-wait">
          <Link2 size={12} aria-hidden /> After {waiting.title}
        </span>
      )}
      <span className="ob-card-foot">
        <DueText task={task} />
        {task.subtasks.length > 0 && <span>{ticked}/{task.subtasks.length}</span>}
        {task.commentCount > 0 && (
          <span>
            <MessageSquare size={12} aria-hidden /> {task.commentCount}
          </span>
        )}
        {(task.priority === 'High' || task.priority === 'Urgent') && <Pill>{task.priority}</Pill>}
        {task.assigneeId && <Avatar name={personName(task.assigneeId)} photo={person(task.assigneeId)?.photo} size="sm" />}
      </span>
    </button>
  );
};

export const TaskBoard: React.FC<{ tasks: Task[]; all?: Task[]; columns?: TaskStatus[]; onOpen: (id: string) => void; onMove?: (task: Task, status: TaskStatus) => void; limit?: number }> = ({
  tasks,
  all = tasks,
  columns = STATUSES,
  onOpen,
  onMove,
  limit = 50,
}) => {
  const [over, setOver] = useState<TaskStatus | null>(null);
  const drop = (id: string, status: TaskStatus) => {
    const task = tasks.find((t) => t.id === id);
    if (task) onMove?.(task, status);
  };
  return (
    <div className="ob-board" style={{ '--cols': columns.length } as React.CSSProperties}>
      {columns.map((status) => {
        const own = tasks.filter((t) => t.status === status).sort(byDue);
        return (
          <section
            key={status}
            className={`ob-board-col ${over === status ? 'is-over' : ''}`}
            aria-label={status}
            onDragOver={onMove && ((e) => { e.preventDefault(); if (over !== status) setOver(status); })}
            onDragLeave={onMove && ((e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null); })}
            onDrop={onMove && ((e) => { e.preventDefault(); setOver(null); drop(e.dataTransfer.getData('text/task'), status); })}
          >
            <h3>
              {status}
              <em>{own.length}</em>
            </h3>
            <ul>
              <AnimatePresence initial={false}>
                {own.slice(0, limit).map((task, i) => (
                  <motion.li key={task.id} layoutId={`card-${task.id}`} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0, transition: { delay: i * 0.03 } }} exit={{ opacity: 0 }} transition={{ type: 'spring', stiffness: 420, damping: 36 }}>
                    <div draggable={Boolean(onMove) && task.canEdit} onDragStart={(e) => { e.dataTransfer.setData('text/task', task.id); e.dataTransfer.effectAllowed = 'move'; }}>
                      <TaskCard task={task} all={all} onOpen={onOpen} />
                    </div>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
            {own.length === 0 && <p className="ob-board-empty">{status === 'Blocked' ? 'Nothing is stuck' : 'Empty'}</p>}
          </section>
        );
      })}
    </div>
  );
};

/* -------------------------------------------------------------------- form */

interface Draft {
  title: string;
  description: string;
  status: 'Backlog' | 'Ready';
  priority: Priority;
  due: string;
  estimate: string;
  actual: string;
  projectId: string;
  unitId: string;
  assigneeId: string;
  reviewerId: string;
  goalId: string;
  dependsOn: string[];
  steps: string;
  accept: string;
}

export type TaskPreset = Partial<{ title: string; description: string; priority: Priority; due: string; projectId: string; unitId: string; assigneeId: string; source: string }>;

const hours = (text: string): number | null => (text.trim() === '' ? null : Number(text));

/** One item for each line. A line that was there before keeps its tick. */
const toItems = (text: string, before: CheckItem[]): Array<{ id?: string; title: string }> =>
  text.split('\n').map((line) => line.trim()).filter(Boolean).map((title) => {
    const same = before.find((item) => item.title === title);
    return same ? { id: same.id, title } : { title };
  });

const bodyOf = (draft: Draft, task?: Task) => ({
  title: draft.title.trim(),
  description: draft.description,
  priority: draft.priority,
  due: draft.due || null,
  estimateHours: hours(draft.estimate),
  projectId: draft.projectId || null,
  unitId: draft.unitId,
  assigneeId: draft.assigneeId || null,
  reviewerId: draft.reviewerId || null,
  goalId: draft.goalId || null,
  dependsOn: draft.dependsOn,
  subtasks: toItems(draft.steps, task?.subtasks ?? []),
  acceptance: toItems(draft.accept, task?.acceptance ?? []),
});

const draftOf = (task: Task): Draft => ({
  title: task.title, description: task.description, status: 'Ready', priority: task.priority, due: task.due ?? '', estimate: task.estimateHours === null ? '' : String(task.estimateHours), actual: task.actualHours === null ? '' : String(task.actualHours),
  projectId: task.projectId ?? '', unitId: task.unitId, assigneeId: task.assigneeId ?? '', reviewerId: task.reviewerId ?? '', goalId: task.goalId ?? '', dependsOn: task.dependsOn,
  steps: task.subtasks.map((s) => s.title).join('\n'), accept: task.acceptance.map((s) => s.title).join('\n'),
});

export const TaskForm: React.FC<{ open: boolean; onClose: () => void; task?: Task; preset?: TaskPreset; onSaved?: (task: TaskDetail) => void }> = ({ open, onClose, task, preset, onSaved }) => {
  const { at, me, units, members, filters, company } = useWorkspace();
  const example = useContext(ExampleContext);
  const form = useForm();
  const projects = useApi<Project[]>(open ? at('/projects') : null).data ?? [];
  const goals: Goal[] = useApi<GoalsPage>(open ? at(`/goals?quarter=${filters.quarter}`) : null).data?.goals ?? [];
  const tasks = useApi<Task[]>(open ? at('/tasks') : null).data ?? [];

  const start = (): Draft => {
    if (task) return draftOf(task);
    const unitId = [preset?.unitId, filters.unitId, units[0]?.id].find((id) => units.some((u) => u.id === id)) ?? '';
    const description = [preset?.description, preset?.source && `From ${preset.source}.`].filter(Boolean).join('\n\n');
    return {
      title: preset?.title ?? '', description, status: 'Ready', priority: preset?.priority ?? 'Normal', due: preset?.due ?? addDays(today(), 3), estimate: '', actual: '', projectId: preset?.projectId ?? '', unitId,
      // A name from an example screen does not exist in a real company.
      assigneeId: members.some((m) => m.id === preset?.assigneeId && m.status === 'active') ? preset?.assigneeId ?? '' : me.id, reviewerId: '', goalId: '', dependsOn: [], steps: '', accept: '',
    };
  };
  const [draft, setDraft] = useState<Draft>(start);
  useEffect(() => {
    if (open) setDraft(start());
    // The form is filled once, when it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const set = (change: Partial<Draft>) => setDraft((prev) => ({ ...prev, ...change }));
  const active = members.filter((m) => m.status === 'active');
  const linkable = tasks.filter((t) => t.id !== task?.id && t.status !== 'Done' && !draft.dependsOn.includes(t.id) && (!draft.projectId || t.projectId === draft.projectId));

  const save = async () => {
    if (!draft.title.trim()) return form.refuse('Give the task a name.', 'title');
    if ([draft.estimate, draft.actual].some((h) => h !== '' && !(Number(h) >= 0))) return form.refuse('Hours are a number, such as 2 or 1.5.', 'estimateHours');
    const saved = await form.submit(() => {
      if (!task) return call<TaskDetail>('POST', at('/tasks'), { ...bodyOf(draft), status: draft.status });
      const before = { ...bodyOf(draftOf(task), task), actualHours: task.actualHours };
      return call<TaskDetail>('PATCH', at(`/tasks/${task.id}`), { version: task.version, ...changed<typeof before>(before, { ...bodyOf(draft, task), actualHours: hours(draft.actual) }) });
    });
    if (!saved) return;
    onSaved?.(saved);
    onClose();
  };

  return (
    <FormDialog open={open} onClose={onClose} title={task ? 'Edit task' : 'New task'} wide form={form} save={task ? 'Save changes' : 'Create task'} onSave={() => void save()}>
      {example && <Notice>This screen shows example data, but the task is real. It is added to {company.name}.</Notice>}
      <div className="ob-form">
        <Field label="What needs doing?" wide error={form.errorOf('title')}>
          <Input value={draft.title} maxLength={200} onChange={(e) => set({ title: e.target.value })} placeholder="Start with a verb, for example: Call the school" />
        </Field>
        <Field label="Details" wide>
          <TextArea value={draft.description} onChange={(e) => set({ description: e.target.value })} />
        </Field>
        <Field label="Assigned to" error={form.errorOf('assigneeId')}>
          <Select value={draft.assigneeId} onChange={(e) => set({ assigneeId: e.target.value })}>
            <option value="">Nobody yet</option>
            {active.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </Select>
        </Field>
        <Field label="Due" error={form.errorOf('due')}>
          <Input type="date" value={draft.due} onChange={(e) => set({ due: e.target.value })} />
        </Field>
        <Field label="Project" error={form.errorOf('projectId')}>
          <Select value={draft.projectId} onChange={(e) => { const project = projects.find((p) => p.id === e.target.value); set({ projectId: project?.id ?? '', unitId: project?.unitId ?? draft.unitId }); }}>
            <option value="">No project</option>
            {projects.filter((p) => p.status !== 'Done' || p.id === draft.projectId).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        </Field>
        <Field label="Product or unit" error={form.errorOf('unitId')}>
          <Select value={draft.unitId} disabled={Boolean(draft.projectId)} onChange={(e) => set({ unitId: e.target.value })}>
            {units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </Select>
        </Field>
        <Field label="Priority">
          <Select value={draft.priority} onChange={(e) => set({ priority: e.target.value as Priority })}>
            {PRIORITIES.map((p) => <option key={p}>{p}</option>)}
          </Select>
        </Field>
        <Field label="Reviewer" hint="They approve it before it counts as done." error={form.errorOf('reviewerId')}>
          <Select value={draft.reviewerId} onChange={(e) => set({ reviewerId: e.target.value })}>
            <option value="">No review needed</option>
            {active.filter((m) => m.id !== draft.assigneeId).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </Select>
        </Field>
        <Field label="Estimate, in hours" error={form.errorOf('estimateHours')}>
          <Input type="number" min={0} step={0.5} value={draft.estimate} onChange={(e) => set({ estimate: e.target.value })} />
        </Field>
        {task ? (
          <Field label="Hours really spent" error={form.errorOf('actualHours')}>
            <Input type="number" min={0} step={0.5} value={draft.actual} onChange={(e) => set({ actual: e.target.value })} />
          </Field>
        ) : (
          <Field label="Starts in">
            <Select value={draft.status} onChange={(e) => set({ status: e.target.value as Draft['status'] })}>
              <option value="Ready">Ready: can start now</option>
              <option value="Backlog">Backlog: for later</option>
            </Select>
          </Field>
        )}
        <Field label="Goal it helps" wide error={form.errorOf('goalId')}>
          <Select value={draft.goalId} onChange={(e) => set({ goalId: e.target.value })}>
            <option value="">None</option>
            {draft.goalId && !goals.some((g) => g.id === draft.goalId) && <option value={draft.goalId}>A goal from another quarter</option>}
            {goals.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
          </Select>
        </Field>
        <Field label="Cannot start until this is done" wide error={form.errorOf('dependsOn')}>
          <Select value="" onChange={(e) => e.target.value && set({ dependsOn: [...draft.dependsOn, e.target.value] })}>
            <option value="">Add a task it depends on</option>
            {linkable.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
          </Select>
        </Field>
        {draft.dependsOn.length > 0 && (
          <div className="ob-chips is-wide">
            {draft.dependsOn.map((id) => (
              <button key={id} type="button" className="ob-chip" onClick={() => set({ dependsOn: draft.dependsOn.filter((x) => x !== id) })}>
                {tasks.find((t) => t.id === id)?.title ?? 'An older task'} <span aria-hidden>×</span>
                <span className="ob-sr">Remove</span>
              </button>
            ))}
          </div>
        )}
        <Field label="Steps" hint="One per line.">
          <TextArea value={draft.steps} onChange={(e) => set({ steps: e.target.value })} />
        </Field>
        <Field label="Done means" hint="One per line. All must be ticked to finish." error={form.errorOf('acceptance')}>
          <TextArea value={draft.accept} disabled={task?.status === 'Done'} onChange={(e) => set({ accept: e.target.value })} />
        </Field>
      </div>
    </FormDialog>
  );
};

/* ------------------------------------------------------------------ drawer */

export const TaskDrawer: React.FC<{ id: string; onClose: () => void; onOpen?: (id: string) => void }> = ({ id, onClose, onOpen }) => {
  const { at, me, personName, person } = useWorkspace();
  const { to } = useOrgPath();
  const { move, placed, dialog } = useTaskMove();
  const { act } = useAct({ many: true });
  const [editing, setEditing] = useState(false);
  const [comment, setComment] = useState('');
  const [ticks, setTicks] = useState<Record<string, { done: boolean; version: number }>>({});
  // Keeps the last task on screen while the panel slides out.
  const [shown, setShown] = useState(id);
  useEffect(() => {
    if (id) setShown(id);
  }, [id]);
  const query = useApi<TaskDetail>(shown ? at(`/tasks/${shown}`) : null);
  const all = useApi<Task[]>(shown ? at('/tasks') : null).data ?? [];
  const projects = useApi<Project[]>(shown ? at('/projects') : null).data ?? [];
  const goal = useApi<Goal>(query.data?.goalId ? at(`/goals/${query.data.goalId}`) : null).data;

  if (!shown) return null;
  if (!query.data) {
    return (
      <Drawer open={Boolean(id)} onClose={onClose} title={query.error ? 'Task not available' : 'Opening the task'}>
        {query.error?.status === 404 ? <p className="ob-muted">It was removed, or it belongs to work you are not part of.</p> : <Waiting of={query} />}
      </Drawer>
    );
  }

  const [task] = placed([query.data]);
  const { canEdit } = task;
  const project = projects.find((p) => p.id === task.projectId);
  const after = all.filter((t) => t.dependsOn.includes(task.id));
  const isOn = (item: CheckItem) => (ticks[item.id]?.version === task.version ? ticks[item.id].done : item.done);

  const toggle = async (item: CheckItem) => {
    const done = !isOn(item);
    setTicks((prev) => ({ ...prev, [item.id]: { done, version: task.version } }));
    const saved = await act(() => call<TaskDetail>('PUT', at(`/tasks/${task.id}/items/${item.id}`), { done }), '');
    if (!saved) setTicks(({ [item.id]: _refused, ...rest }) => rest);
  };

  const send = async () => {
    const body = comment.trim();
    if (body && (await act(() => call<TaskDetail>('POST', at(`/tasks/${task.id}/comments`), { body }), ''))) setComment('');
  };

  const checks = (title: string, items: CheckItem[]) =>
    items.length > 0 && (
      <section>
        <h3 className="ob-h3">{title}</h3>
        <ul className="ob-checks">
          {items.map((item) => (
            <li key={item.id}>
              <Tick checked={isOn(item)} label={item.title} onChange={canEdit && task.status !== 'Done' ? () => void toggle(item) : undefined} />
              <span className={`ob-strike ${isOn(item) ? 'is-done' : ''}`}>{item.title}</span>
            </li>
          ))}
        </ul>
      </section>
    );

  return (
    <>
      <Drawer
        open={Boolean(id)}
        onClose={onClose}
        title={task.title}
        note={project ? project.name : task.projectId ? 'In a project' : 'Not in a project'}
        footer={canEdit && (
          <>
            <Button icon={Pencil} onClick={() => setEditing(true)}>Edit</Button>
            {task.status === 'Done' ? (
              <Button onClick={() => move(task, 'Ready')}>Reopen</Button>
            ) : task.reviewerId && task.reviewerId !== me.id && task.status !== 'Review' ? (
              <Button tone="ink" onClick={() => move(task, 'Review')}>Send for review</Button>
            ) : (
              <Button tone="ink" onClick={() => move(task, 'Done')}>Mark as done</Button>
            )}
          </>
        )}
      >
        <div className="ob-status-line" role="group" aria-label="Status">
          {STATUSES.map((status) => (
            <button key={status} type="button" disabled={!canEdit} aria-pressed={status === task.status} className={status === task.status ? 'is-active' : ''} onClick={() => move(task, status)}>
              {status === task.status && <motion.span layoutId="task-status" className="ob-segmented-thumb" transition={{ type: 'spring', stiffness: 460, damping: 36 }} />}
              <span>{status}</span>
            </button>
          ))}
        </div>
        {task.status === 'Blocked' && task.blockedReason && <Notice tone="warn">{task.blockedReason}</Notice>}
        {task.description && <p className="ob-prose">{task.description}</p>}
        <Facts
          items={[
            ['Assigned to', task.assigneeId ? personName(task.assigneeId) : 'Nobody yet'],
            ['Due', task.due || task.completedAt ? <DueText key="due" task={task} /> : 'No day set'],
            ['Priority', <Badge key="p" tone={task.priority === 'Urgent' ? 'bad' : task.priority === 'High' ? 'warn' : 'neutral'}>{task.priority}</Badge>],
            ['Unit', <UnitTag key="u" id={task.unitId} />],
            ['Reviewer', task.reviewerId ? personName(task.reviewerId) : 'No review'],
            ['Time', `${task.actualHours ?? 0} of ${task.estimateHours ?? '?'} hrs`],
          ]}
        />
        {goal && <p className="ob-muted">Helps the goal <Link className="ob-link" to={to(`work/goals?open=${goal.id}`)}>{goal.title}</Link></p>}
        {task.source && <p className="ob-muted">Came from {task.source}</p>}
        {(task.dependsOn.length > 0 || after.length > 0) && (
          <section>
            <h3 className="ob-h3">Order of work</h3>
            <ul className="ob-links">
              {task.dependsOn.map((first) => {
                const t = all.find((x) => x.id === first);
                return <li key={first}><span>After</span>{t ? <button type="button" className="ob-link" onClick={() => onOpen?.(t.id)}>{t.title}</button> : <span>An older task</span>}{t && <Badge>{t.status}</Badge>}</li>;
              })}
              {after.map((t) => <li key={t.id}><span>Before</span><button type="button" className="ob-link" onClick={() => onOpen?.(t.id)}>{t.title}</button><Badge>{t.status}</Badge></li>)}
            </ul>
          </section>
        )}
        {checks('Steps', task.subtasks)}
        {checks('Done means', task.acceptance)}
        <section>
          <h3 className="ob-h3">Comments</h3>
          <ul className="ob-comments">
            {task.comments.map((c) => (
              <motion.li key={c.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
                <Avatar name={personName(c.by)} photo={person(c.by)?.photo} size="sm" />
                <div>
                  <strong>{personName(c.by)}</strong> <small>{dateTime(c.at)}</small>
                  <p>{c.body}</p>
                </div>
              </motion.li>
            ))}
          </ul>
          <form className="ob-inline-form" onSubmit={(e) => { e.preventDefault(); void send(); }}>
            <Input value={comment} maxLength={2000} onChange={(e) => setComment(e.target.value)} placeholder="Write a comment" aria-label="Comment" />
            <Button type="submit" icon={Send} aria-label="Send comment" disabled={!comment.trim()} />
          </form>
        </section>
        <details className="ob-details">
          <summary>History</summary>
          <Timeline items={task.history} format={dateTime} />
        </details>
      </Drawer>
      <TaskForm open={editing} onClose={() => setEditing(false)} task={task} />
      {dialog}
    </>
  );
};
