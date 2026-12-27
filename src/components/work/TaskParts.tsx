import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { CalendarDays, Link2, MessageSquare, Pencil, Send } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import type { CheckItem, Priority, TaskStatus, WorkTask } from '../../types/workspace';
import { moveTask, notify, openSteps } from '../../lib/actions';
import { addDays, dateTime, day, dayShort, daysBetween, patch, relativeDay, today, uid } from '../../lib/format';
import { useOrgPath } from '../../lib/hooks';
import { Avatar, Badge, Button, Facts, Field, Input, Pill, Select, TextArea, Tick, Timeline, UnitTag } from '../ui/kit';
import { Drawer, Modal, ReasonDialog } from '../ui/overlay';

export const STATUSES: TaskStatus[] = ['Backlog', 'Ready', 'Doing', 'Blocked', 'Review', 'Done'];
const PRIORITIES: Priority[] = ['Low', 'Normal', 'High', 'Urgent'];

export const isLate = (task: WorkTask) => task.status !== 'Done' && task.due < today();

/** Moves a task, asking for a reason first when the rules need one. */
export const useTaskMove = () => {
  const { act, view } = useWorkspace();
  const [asking, setAsking] = useState<{ id: string; status: TaskStatus } | null>(null);
  const run = (id: string, status: TaskStatus, reason = '') => {
    const task = view.tasks.find((t) => t.id === id);
    if (task) act('Moved a task', `${task.title} to ${status}`, moveTask(id, status, reason));
  };
  return {
    move: (id: string, status: TaskStatus) => {
      const task = view.tasks.find((t) => t.id === id);
      if (!task || task.status === status) return;
      if (task.status === 'Done' || status === 'Blocked') setAsking({ id, status });
      else run(id, status);
    },
    dialog: (
      <ReasonDialog
        open={asking !== null}
        onClose={() => setAsking(null)}
        title={asking?.status === 'Blocked' ? 'What is blocking it?' : 'Reopen this task?'}
        note={asking?.status === 'Blocked' ? 'The team sees this, so name the person or thing you are waiting for.' : 'It goes back on the board and the reason stays in its history.'}
        confirm={asking?.status === 'Blocked' ? 'Mark as blocked' : 'Reopen task'}
        onConfirm={(reason) => asking && run(asking.id, asking.status, reason)}
      />
    ),
  };
};

export const DueText: React.FC<{ task: WorkTask }> = ({ task }) => (
  <span className={`ob-due ${isLate(task) ? 'is-late' : ''}`}>
    <CalendarDays size={12} aria-hidden />
    {task.status === 'Done' && task.completedAt ? `Done ${dayShort(task.completedAt)}` : isLate(task) ? `${daysBetween(task.due, today())}d late` : relativeDay(task.due)}
  </span>
);

/* ------------------------------------------------------------------- board */

export const TaskCard: React.FC<{ task: WorkTask; onOpen: (id: string) => void }> = ({ task, onOpen }) => {
  const { personName, view } = useWorkspace();
  const waiting = openSteps(task, view.tasks);
  const ticked = task.subtasks.filter((s) => s.done).length;
  return (
    <button type="button" className="ob-card" onClick={() => onOpen(task.id)}>
      <span className="ob-card-title">{task.title}</span>
      {waiting.length > 0 && (
        <span className="ob-card-wait">
          <Link2 size={12} aria-hidden /> After {waiting[0].title}
        </span>
      )}
      <span className="ob-card-foot">
        <DueText task={task} />
        {task.subtasks.length > 0 && <span>{ticked}/{task.subtasks.length}</span>}
        {task.comments.length > 0 && (
          <span>
            <MessageSquare size={12} aria-hidden /> {task.comments.length}
          </span>
        )}
        {(task.priority === 'High' || task.priority === 'Urgent') && <Pill>{task.priority}</Pill>}
        <Avatar name={personName(task.assigneeId)} size="sm" />
      </span>
    </button>
  );
};

export const TaskBoard: React.FC<{ tasks: WorkTask[]; columns?: TaskStatus[]; onOpen: (id: string) => void; onMove?: (id: string, status: TaskStatus) => void; limit?: number }> = ({
  tasks,
  columns = STATUSES,
  onOpen,
  onMove,
  limit = 50,
}) => {
  const [over, setOver] = useState<TaskStatus | null>(null);
  return (
    <div className="ob-board" style={{ '--cols': columns.length } as React.CSSProperties}>
      {columns.map((status) => {
        const own = tasks.filter((t) => t.status === status).sort((a, b) => a.due.localeCompare(b.due));
        return (
          <section
            key={status}
            className={`ob-board-col ${over === status ? 'is-over' : ''}`}
            aria-label={status}
            onDragOver={onMove && ((e) => { e.preventDefault(); if (over !== status) setOver(status); })}
            onDragLeave={onMove && ((e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null); })}
            onDrop={onMove && ((e) => { e.preventDefault(); setOver(null); onMove(e.dataTransfer.getData('text/task'), status); })}
          >
            <h3>
              {status}
              <em>{own.length}</em>
            </h3>
            <ul>
              <AnimatePresence initial={false}>
                {own.slice(0, limit).map((task, i) => (
                  <motion.li key={task.id} layoutId={`card-${task.id}`} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0, transition: { delay: i * 0.03 } }} exit={{ opacity: 0 }} transition={{ type: 'spring', stiffness: 420, damping: 36 }}>
                    <div draggable={Boolean(onMove)} onDragStart={(e) => { e.dataTransfer.setData('text/task', task.id); e.dataTransfer.effectAllowed = 'move'; }}>
                      <TaskCard task={task} onOpen={onOpen} />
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

const blank = (assigneeId: string, unitId: string): WorkTask => ({
  id: '', title: '', description: '', unitId, assigneeId, createdBy: assigneeId, status: 'Ready', priority: 'Normal', due: addDays(today(), 3), estimateHours: 2, actualHours: 0,
  dependsOn: [], subtasks: [], acceptance: [], comments: [], history: [],
});

const toItems = (text: string, before: CheckItem[]): CheckItem[] =>
  text.split('\n').map((line) => line.trim()).filter(Boolean).map((title) => before.find((item) => item.title === title) ?? { id: uid('ci'), title, done: false });

export const TaskForm: React.FC<{ open: boolean; onClose: () => void; task?: WorkTask; preset?: Partial<WorkTask>; onSaved?: (task: WorkTask) => void }> = ({ open, onClose, task, preset, onSaved }) => {
  const { view, me, act, filters } = useWorkspace();
  const fallbackUnit = filters.unitId !== 'all' ? filters.unitId : view.units[0]?.id ?? '';
  const [draft, setDraft] = useState<WorkTask>(blank(me.id, fallbackUnit));
  const [steps, setSteps] = useState('');
  const [accept, setAccept] = useState('');
  const [tried, setTried] = useState(false);

  useEffect(() => {
    if (!open) return;
    const start = task ?? { ...blank(me.id, fallbackUnit), ...preset };
    setDraft(start);
    setSteps(start.subtasks.map((s) => s.title).join('\n'));
    setAccept(start.acceptance.map((s) => s.title).join('\n'));
    setTried(false);
    // The form is filled once, when it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const set = (change: Partial<WorkTask>) => setDraft((prev) => ({ ...prev, ...change }));
  const active = view.members.filter((m) => m.status === 'active');
  const linkable = view.tasks.filter((t) => t.id !== draft.id && t.status !== 'Done' && (!draft.projectId || t.projectId === draft.projectId));

  const save = () => {
    setTried(true);
    if (!draft.title.trim()) return;
    const id = draft.id || uid('k');
    const ok = act(task ? 'Edited a task' : 'Created a task', draft.title, (data, context) => {
      const saved: WorkTask = {
        ...draft, id, title: draft.title.trim(), createdBy: task?.createdBy ?? context.me.id, subtasks: toItems(steps, draft.subtasks), acceptance: toItems(accept, draft.acceptance),
        history: [...draft.history, { at: context.now, by: context.me.id, text: task ? 'Edited' : 'Created' }],
      };
      const next = { ...data, tasks: task ? patch(data.tasks, id, saved) : [saved, ...data.tasks] };
      onSaved?.(saved);
      return task?.assigneeId === saved.assigneeId ? next : notify(next, context, saved.assigneeId, `New task: ${saved.title}`, `From ${context.me.name}, due ${day(saved.due)}`, `work/tasks?open=${id}`);
    }, task ? 'Task saved' : 'Task created');
    if (ok) onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title={task ? 'Edit task' : 'New task'} wide footer={<><Button onClick={onClose}>Cancel</Button><Button tone="ink" onClick={save}>{task ? 'Save changes' : 'Create task'}</Button></>}>
      <div className="ob-form">
        <Field label="What needs doing?" wide error={tried && !draft.title.trim() ? 'Give the task a name' : undefined}>
          <Input value={draft.title} onChange={(e) => set({ title: e.target.value })} placeholder="Start with a verb, for example: Call the school" />
        </Field>
        <Field label="Details" wide>
          <TextArea value={draft.description} onChange={(e) => set({ description: e.target.value })} />
        </Field>
        <Field label="Assigned to">
          <Select value={draft.assigneeId} onChange={(e) => set({ assigneeId: e.target.value })}>
            {active.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </Select>
        </Field>
        <Field label="Due">
          <Input type="date" value={draft.due} onChange={(e) => e.target.value && set({ due: e.target.value })} />
        </Field>
        <Field label="Project">
          <Select value={draft.projectId ?? ''} onChange={(e) => { const project = view.projects.find((p) => p.id === e.target.value); set({ projectId: project?.id, unitId: project?.unitId ?? draft.unitId }); }}>
            <option value="">No project</option>
            {view.projects.filter((p) => p.status !== 'Done').map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        </Field>
        <Field label="Product or unit">
          <Select value={draft.unitId} disabled={Boolean(draft.projectId)} onChange={(e) => set({ unitId: e.target.value })}>
            {view.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </Select>
        </Field>
        <Field label="Priority">
          <Select value={draft.priority} onChange={(e) => set({ priority: e.target.value as Priority })}>
            {PRIORITIES.map((p) => <option key={p}>{p}</option>)}
          </Select>
        </Field>
        <Field label="Reviewer" hint="They approve it before it counts as done.">
          <Select value={draft.reviewerId ?? ''} onChange={(e) => set({ reviewerId: e.target.value || undefined })}>
            <option value="">No review needed</option>
            {active.filter((m) => m.id !== draft.assigneeId).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </Select>
        </Field>
        <Field label="Estimate, in hours">
          <Input type="number" min={0} step={0.5} value={draft.estimateHours} onChange={(e) => set({ estimateHours: Number(e.target.value) })} />
        </Field>
        <Field label="Goal it helps">
          <Select value={draft.goalId ?? ''} onChange={(e) => set({ goalId: e.target.value || undefined })}>
            <option value="">None</option>
            {view.goals.filter((g) => g.quarter === filters.quarter).map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
          </Select>
        </Field>
        <Field label="Cannot start until this is done" wide>
          <Select value="" onChange={(e) => e.target.value && set({ dependsOn: Array.from(new Set([...draft.dependsOn, e.target.value])) })}>
            <option value="">Add a task it depends on</option>
            {linkable.filter((t) => !draft.dependsOn.includes(t.id)).map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
          </Select>
        </Field>
        {draft.dependsOn.length > 0 && (
          <div className="ob-chips is-wide">
            {draft.dependsOn.map((id) => (
              <button key={id} type="button" className="ob-chip" onClick={() => set({ dependsOn: draft.dependsOn.filter((x) => x !== id) })}>
                {view.tasks.find((t) => t.id === id)?.title ?? 'A task you cannot see'} <span aria-hidden>×</span>
                <span className="ob-sr">Remove</span>
              </button>
            ))}
          </div>
        )}
        <Field label="Steps" hint="One per line.">
          <TextArea value={steps} onChange={(e) => setSteps(e.target.value)} />
        </Field>
        <Field label="Done means" hint="One per line. All must be ticked to finish.">
          <TextArea value={accept} onChange={(e) => setAccept(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
};

/* ------------------------------------------------------------------ drawer */

export const TaskDrawer: React.FC<{ id: string; onClose: () => void; onOpen?: (id: string) => void }> = ({ id, onClose, onOpen }) => {
  const { view, me, act, can, personName } = useWorkspace();
  const { to } = useOrgPath();
  const { move, dialog } = useTaskMove();
  const [editing, setEditing] = useState(false);
  const [comment, setComment] = useState('');
  const found = view.tasks.find((t) => t.id === id);
  // Keeps the last task on screen while the panel slides out.
  const [last, setLast] = useState(found);
  useEffect(() => {
    if (found) setLast(found);
  }, [found]);
  const task = id ? found : last;

  if (!task) return id ? <Drawer open onClose={onClose} title="Task not available"><p className="ob-muted">It was removed, or it belongs to work you are not part of.</p></Drawer> : null;

  const canEdit = can('work.all') || [task.assigneeId, task.createdBy, task.reviewerId].includes(me.id);
  const project = view.projects.find((p) => p.id === task.projectId);
  const goal = view.goals.find((g) => g.id === task.goalId);
  const before = task.dependsOn.map((x) => view.tasks.find((t) => t.id === x)).filter((t): t is WorkTask => Boolean(t));
  const after = view.tasks.filter((t) => t.dependsOn.includes(task.id));

  const toggle = (key: 'subtasks' | 'acceptance', item: CheckItem) =>
    act('Ticked a step', item.title, (data) => ({ ...data, tasks: patch(data.tasks, task.id, { [key]: patch(task[key], item.id, { done: !item.done }) }) }));

  const send = () => {
    if (!comment.trim()) return;
    act('Commented on a task', task.title, (data, context) =>
      notify({ ...data, tasks: patch(data.tasks, task.id, { comments: [...task.comments, { id: uid('kc'), by: context.me.id, at: context.now, body: comment.trim() }] }) }, context, task.assigneeId, `Comment on ${task.title}`, comment.trim(), `work/tasks?open=${task.id}`)
    );
    setComment('');
  };

  const checks = (title: string, key: 'subtasks' | 'acceptance') =>
    task[key].length > 0 && (
      <section>
        <h3 className="ob-h3">{title}</h3>
        <ul className="ob-checks">
          {task[key].map((item) => (
            <li key={item.id}>
              <Tick checked={item.done} label={item.title} onChange={canEdit ? () => toggle(key, item) : undefined} />
              <span className={`ob-strike ${item.done ? 'is-done' : ''}`}>{item.title}</span>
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
        note={project ? project.name : 'Not in a project'}
        footer={canEdit && (
          <>
            <Button icon={Pencil} onClick={() => setEditing(true)}>Edit</Button>
            {task.status === 'Done' ? (
              <Button onClick={() => move(task.id, 'Ready')}>Reopen</Button>
            ) : task.reviewerId && task.reviewerId !== me.id && task.status !== 'Review' ? (
              <Button tone="ink" onClick={() => move(task.id, 'Review')}>Send for review</Button>
            ) : (
              <Button tone="ink" onClick={() => move(task.id, 'Done')}>Mark as done</Button>
            )}
          </>
        )}
      >
        <div className="ob-status-line" role="group" aria-label="Status">
          {STATUSES.map((status) => (
            <button key={status} type="button" disabled={!canEdit} aria-pressed={status === task.status} className={status === task.status ? 'is-active' : ''} onClick={() => move(task.id, status)}>
              {status === task.status && <motion.span layoutId="task-status" className="ob-segmented-thumb" transition={{ type: 'spring', stiffness: 460, damping: 36 }} />}
              <span>{status}</span>
            </button>
          ))}
        </div>
        {task.description && <p>{task.description}</p>}
        <Facts
          items={[
            ['Assigned to', personName(task.assigneeId)],
            ['Due', <DueText key="due" task={task} />],
            ['Priority', <Badge key="p" tone={task.priority === 'Urgent' ? 'bad' : task.priority === 'High' ? 'warn' : 'neutral'}>{task.priority}</Badge>],
            ['Unit', <UnitTag key="u" id={task.unitId} />],
            ['Reviewer', task.reviewerId ? personName(task.reviewerId) : 'No review'],
            ['Time', `${task.actualHours} of ${task.estimateHours} hrs`],
          ]}
        />
        {goal && <p className="ob-muted">Helps the goal <Link className="ob-link" to={to(`work/goals?open=${goal.id}`)}>{goal.title}</Link></p>}
        {task.source && <p className="ob-muted">Came from {task.source}</p>}
        {(before.length > 0 || after.length > 0) && (
          <section>
            <h3 className="ob-h3">Order of work</h3>
            <ul className="ob-links">
              {before.map((t) => <li key={t.id}><span>After</span><button type="button" className="ob-link" onClick={() => onOpen?.(t.id)}>{t.title}</button><Badge>{t.status}</Badge></li>)}
              {after.map((t) => <li key={t.id}><span>Before</span><button type="button" className="ob-link" onClick={() => onOpen?.(t.id)}>{t.title}</button><Badge>{t.status}</Badge></li>)}
            </ul>
          </section>
        )}
        {checks('Steps', 'subtasks')}
        {checks('Done means', 'acceptance')}
        <section>
          <h3 className="ob-h3">Comments</h3>
          <ul className="ob-comments">
            {task.comments.map((c) => (
              <motion.li key={c.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
                <Avatar name={personName(c.by)} size="sm" />
                <div>
                  <strong>{personName(c.by)}</strong> <small>{dateTime(c.at)}</small>
                  <p>{c.body}</p>
                </div>
              </motion.li>
            ))}
          </ul>
          <form className="ob-inline-form" onSubmit={(e) => { e.preventDefault(); send(); }}>
            <Input value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Write a comment" aria-label="Comment" />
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
