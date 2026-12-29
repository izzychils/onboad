import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, FolderKanban, Plus } from 'lucide-react';
import { useWorkspace } from '../../../context/WorkspaceContext';
import { call, changed } from '../../../lib/api/client';
import { useApi } from '../../../lib/api/query';
import type { Budget, Customer, Project, Task } from '../../../types/api';
import { addDays, day, dayShort, money, moneyInput, moneyShort, parseMoney, plural, today } from '../../../lib/format';
import { useCreateFlag, useOrgNavigate, useOrgPath } from '../../../lib/hooks';
import { FormDialog, Waiting, useForm } from '../../../components/ui/forms';
import { AvatarStack, Badge, Button, Empty, Facts, Field, Input, LinkButton, Meter, Page, Panel, Pill, Segmented, Select, Stat, Stats, TextArea, UnitTag, rise, stagger, useParam } from '../../../components/ui/kit';
import { TaskBoard, TaskDrawer, TaskForm, useTaskMove } from '../../../components/work/TaskParts';

/** How far along a project is, from its own tasks. */
const progressOf = (all: Task[], id: string) => {
  const tasks = all.filter((t) => t.projectId === id);
  const done = tasks.filter((t) => t.status === 'Done').length;
  return { tasks, done, share: tasks.length ? done / tasks.length : 0, late: tasks.filter((t) => t.late).length };
};

interface Draft {
  name: string;
  description: string;
  kind: Project['kind'];
  status: Project['status'];
  unitId: string;
  ownerId: string;
  customerId: string;
  memberIds: string[];
  start: string;
  end: string;
  budget: string;
}

const bodyOf = (d: Draft) => ({
  name: d.name.trim(), description: d.description.trim(), kind: d.kind, status: d.status, ownerId: d.ownerId, customerId: d.customerId || null, memberIds: Array.from(new Set([d.ownerId, ...d.memberIds])), start: d.start, end: d.end, budget: parseMoney(d.budget || '0') ?? 0,
});

const ProjectForm: React.FC<{ open: boolean; onClose: () => void; project?: Project }> = ({ open, onClose, project }) => {
  const { at, me, can, units, members, filters } = useWorkspace();
  const go = useOrgNavigate();
  const form = useForm();
  const customers = useApi<Customer[]>(open && can('customers.view') ? at('/customers') : null).data ?? [];
  const start = (): Draft =>
    project
      ? { ...project, customerId: project.customerId ?? '', budget: project.budget ? moneyInput(project.budget) : '' }
      : { name: '', description: '', kind: 'Project', status: 'Planned', unitId: filters.unitId !== 'all' ? filters.unitId : units[0]?.id ?? '', ownerId: me.id, customerId: '', memberIds: [me.id], start: today(), end: addDays(today(), 30), budget: '' };
  const [draft, setDraft] = useState<Draft>(start);
  useEffect(() => {
    if (open) setDraft(start());
    // Filled once, when the form opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const set = (change: Partial<Draft>) => setDraft((prev) => ({ ...prev, ...change }));
  const people = members.filter((m) => m.status === 'active');

  const save = async () => {
    if (!draft.name.trim()) return form.refuse('Give the project a name.', 'name');
    if (!draft.start || !draft.end) return form.refuse('Choose the first and the last day.', draft.start ? 'end' : 'start');
    if (draft.end < draft.start) return form.refuse('The end date is before the start date.', 'end');
    if (draft.budget.trim() && parseMoney(draft.budget) === null) return form.refuse('Enter the budget as an amount in naira.', 'budget');
    const body = bodyOf(draft);
    const saved = await form.submit(() =>
      project
        ? call<Project>('PATCH', at(`/projects/${project.id}`), { version: project.version, ...changed<typeof body>(bodyOf(start()), body) })
        : call<Project>('POST', at('/projects'), { ...body, unitId: draft.unitId })
    );
    if (!saved) return;
    onClose();
    if (!project) go(`work/projects/${saved.id}`);
  };
  return (
    <FormDialog open={open} onClose={onClose} title={project ? 'Edit project' : 'New project'} wide form={form} save={project ? 'Save changes' : 'Create project'} onSave={() => void save()}>
      <div className="ob-form">
        <Field label="Name" wide error={form.errorOf('name')}><Input value={draft.name} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="Outcome" hint="What is true when this is finished?" wide error={form.errorOf('description')}><TextArea value={draft.description} maxLength={1000} onChange={(e) => set({ description: e.target.value })} /></Field>
        <Field label="Kind"><Select value={draft.kind} onChange={(e) => set({ kind: e.target.value as Project['kind'] })}>{['Project', 'Event', 'Campaign', 'Contract'].map((k) => <option key={k}>{k}</option>)}</Select></Field>
        <Field label="Status"><Select value={draft.status} onChange={(e) => set({ status: e.target.value as Project['status'] })}>{['Planned', 'Active', 'On hold', 'Done'].map((k) => <option key={k}>{k}</option>)}</Select></Field>
        <Field label="Product or unit" hint={project ? 'A project stays with its unit.' : undefined} error={form.errorOf('unitId')}><Select value={draft.unitId} disabled={Boolean(project)} onChange={(e) => set({ unitId: e.target.value })}>{units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></Field>
        <Field label="Owner" error={form.errorOf('ownerId')}><Select value={draft.ownerId} onChange={(e) => set({ ownerId: e.target.value })}>{people.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
        <Field label="Starts"><Input type="date" value={draft.start} onChange={(e) => set({ start: e.target.value })} /></Field>
        <Field label="Ends" error={form.errorOf('end')}><Input type="date" value={draft.end} onChange={(e) => set({ end: e.target.value })} /></Field>
        <Field label="Budget in naira" error={form.errorOf('budget')}><Input inputMode="decimal" value={draft.budget} onChange={(e) => set({ budget: e.target.value })} placeholder="0" /></Field>
        {(customers.length > 0 || draft.customerId) && (
          <Field label="Customer" error={form.errorOf('customerId')}>
            <Select value={draft.customerId} onChange={(e) => set({ customerId: e.target.value })}>
              <option value="">Not for a customer</option>
              {draft.customerId && !customers.some((c) => c.id === draft.customerId) && <option value={draft.customerId}>A customer you cannot see</option>}
              {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>
        )}
        <fieldset className="ob-field is-wide">
          <legend className="ob-label">People on it</legend>
          <div className="ob-chips">
            {people.map((m) => {
              const on = draft.memberIds.includes(m.id);
              return <button key={m.id} type="button" aria-pressed={on} className={`ob-chip ${on ? 'is-on' : ''}`} onClick={() => set({ memberIds: on ? draft.memberIds.filter((x) => x !== m.id) : [...draft.memberIds, m.id] })}>{m.name}</button>;
            })}
          </div>
        </fieldset>
      </div>
    </FormDialog>
  );
};

const Projects: React.FC = () => {
  const { at, personName, can, filters } = useWorkspace();
  const { to } = useOrgPath();
  const page = useApi<Project[]>(at('/projects'));
  const tasks = useApi<Task[]>(at('/tasks?finishedDays=365')).data ?? [];
  const [picked, setStatus] = useParam('status');
  const [creating, setCreating] = useCreateFlag(can('work.all'));
  const all = (page.data ?? []).filter((p) => filters.unitId === 'all' || p.unitId === filters.unitId);
  const options = ['All', 'Active', 'Planned', 'On hold', 'Done'].map((id) => ({ id, label: id, count: id === 'All' ? all.length : all.filter((p) => p.status === id).length }));
  // Work under way comes first, but an empty tab is no way to start.
  const status = picked || (options[1].count ? 'Active' : 'All');
  const shown = all.filter((p) => status === 'All' || p.status === status);
  return (
    <Page title="Projects" lead="Pieces of work with an end date, an owner and a budget." aside={can('work.all') && <Button tone="ink" icon={Plus} onClick={() => setCreating(true)}>New project</Button>}>
      <Segmented label="Status" value={status} onChange={setStatus} options={options} />
      <Waiting of={page}>
      {shown.length === 0 ? <Empty icon={FolderKanban} title={all.length ? 'No projects here' : 'No projects yet'}>{all.length ? 'Try another status.' : 'You see the projects you are part of.'}</Empty> : (
        <motion.div className="ob-tiles" initial="hidden" animate="show" variants={stagger}>
          {shown.map((project) => {
            const p = progressOf(tasks, project.id);
            return (
              <motion.article key={project.id} className="ob-tile" variants={rise} whileHover={{ y: -4 }}>
                <Link to={to(`work/projects/${project.id}`)}>
                  <header><UnitTag id={project.unitId} /><Badge>{project.status}</Badge></header>
                  <h2>{project.name}</h2>
                  <p>{project.description}</p>
                  {p.tasks.length > 0 && (
                    <div className="ob-tile-progress">
                      <span>{p.done} of {plural(p.tasks.length, 'task')} done{p.late > 0 && <em>, {p.late} late</em>}</span>
                      <Meter value={p.share} label={`${project.name} progress`} />
                    </div>
                  )}
                  <footer><AvatarStack names={project.memberIds.map(personName)} max={4} /><span>{project.kind}, ends {dayShort(project.end)}</span></footer>
                </Link>
              </motion.article>
            );
          })}
        </motion.div>
      )}
      </Waiting>
      <ProjectForm open={creating} onClose={() => setCreating(false)} />
    </Page>
  );
};

export const ProjectDetail: React.FC = () => {
  const { id = '' } = useParams();
  const { at, can, personName } = useWorkspace();
  const { to } = useOrgPath();
  const [open, setOpen] = useParam('open');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(false);
  const { move, placed, dialog } = useTaskMove();
  const page = useApi<Project>(at(`/projects/${id}`));
  const project = page.data;
  const tasks = useApi<Task[]>(at(`/tasks?project=${id}&finishedDays=365`)).data ?? [];
  const budgets = (useApi<Budget[]>(can('budget.view') ? at('/budgets') : null).data ?? []).filter((b) => b.projectId === id);
  const customer = useApi<Customer>(project?.customerId && can('customers.view') ? at(`/customers/${project.customerId}`) : null).data;
  if (!project) {
    return (
      <Page title="Project">
        {page.error?.status === 404 ? <Empty icon={FolderKanban} title="This project is not available" action={<LinkButton to={to('work/projects')}>All projects</LinkButton>}>It may have been removed, or you may not be on it.</Empty> : <Waiting of={page} />}
      </Page>
    );
  }
  const p = progressOf(placed(tasks), project.id);
  const spent = budgets.reduce((n, b) => n + b.totals.spent, 0);
  return (
    <Page
      title={project.name}
      lead={project.description}
      aside={<><LinkButton to={to('work/projects')} tone="quiet" icon={ArrowLeft}>Projects</LinkButton>{can('work.all') && <Button onClick={() => setEditing(true)}>Edit</Button>}<Button tone="ink" icon={Plus} onClick={() => setAdding(true)}>Add a task</Button></>}
    >
      <Stats>
        <Stat label="Tasks done" value={`${p.done} of ${p.tasks.length}`} note={p.late ? `${p.late} late` : 'None late'} />
        <Stat label="Ends" value={dayShort(project.end)} note={`Started ${day(project.start)}`} />
        <Stat label="Budget" value={project.budget ? moneyShort(project.budget) : 'Not set'} note={budgets.length ? `${moneyShort(spent)} spent so far` : undefined} />
        <Stat label="People" value={String(project.memberIds.length)} note={`Led by ${personName(project.ownerId).split(' ')[0]}`} />
      </Stats>
      {p.tasks.length === 0 ? (
        <Empty icon={FolderKanban} title="No tasks yet" action={<Button icon={Plus} onClick={() => setAdding(true)}>Add a task</Button>}>Break the outcome into the first few steps.</Empty>
      ) : (
        <TaskBoard tasks={p.tasks} onOpen={setOpen} onMove={move} />
      )}
      <div className="ob-half">
        <Panel title="Details">
          <Facts items={[
            ['Owner', personName(project.ownerId)], ['Kind', project.kind], ['Status', <Badge key="s">{project.status}</Badge>], ['Unit', <UnitTag key="u" id={project.unitId} />],
            ...(customer ? [['Customer', <Link key="c" className="ob-link" to={to(`customers/${customer.id}`)}>{customer.name}</Link>] as [string, React.ReactNode]] : []),
            ...(project.budget ? [['Budget', money(project.budget)] as [string, React.ReactNode]] : []),
          ]} />
        </Panel>
        <Panel title="People">
          <div className="ob-chips">{project.memberIds.map((m) => <Pill key={m}>{personName(m)}</Pill>)}</div>
        </Panel>
      </div>
      <TaskDrawer id={open} onClose={() => setOpen('')} onOpen={setOpen} />
      <TaskForm open={adding} onClose={() => setAdding(false)} preset={{ projectId: project.id, unitId: project.unitId }} />
      <ProjectForm open={editing} onClose={() => setEditing(false)} project={project} />
      {dialog}
    </Page>
  );
};

export default Projects;
