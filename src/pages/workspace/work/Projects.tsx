import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, FolderKanban, Plus, Ticket } from 'lucide-react';
import { ActionError, useWorkspace } from '../../../context/WorkspaceContext';
import type { Project } from '../../../types/workspace';
import { activityProfit } from '../../../lib/finance';
import { addDays, day, dayShort, money, moneyInput, moneyShort, parseMoney, patch, percent, plural, today, uid } from '../../../lib/format';
import { useCreateFlag, useOrgNavigate, useOrgPath } from '../../../lib/hooks';
import { AvatarStack, Badge, Button, Empty, Facts, Field, Input, LinkButton, Meter, Page, Panel, Pill, Segmented, Select, Stat, Stats, TextArea, UnitTag, rise, stagger, useParam } from '../../../components/ui/kit';
import { Modal } from '../../../components/ui/overlay';
import { TaskBoard, TaskDrawer, TaskForm, isLate, useTaskMove } from '../../../components/work/TaskParts';

const useProgress = () => {
  const { view } = useWorkspace();
  return (id: string) => {
    const tasks = view.tasks.filter((t) => t.projectId === id);
    const done = tasks.filter((t) => t.status === 'Done').length;
    return { tasks, done, share: tasks.length ? done / tasks.length : 0, late: tasks.filter(isLate).length };
  };
};

const ProjectForm: React.FC<{ open: boolean; onClose: () => void; project?: Project }> = ({ open, onClose, project }) => {
  const { view, me, act, filters } = useWorkspace();
  const go = useOrgNavigate();
  const empty = (): Project => ({
    id: '', name: '', kind: 'Project', unitId: filters.unitId !== 'all' ? filters.unitId : view.units[0]?.id ?? '', ownerId: me.id, memberIds: [me.id], start: today(), end: addDays(today(), 30), status: 'Planned', description: '', budget: 0,
  });
  const [draft, setDraft] = useState<Project>(project ?? empty());
  const [budget, setBudget] = useState('');
  useEffect(() => {
    if (!open) return;
    setDraft(project ?? empty());
    setBudget(project?.budget ? moneyInput(project.budget) : '');
    // Filled once, when the form opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const set = (change: Partial<Project>) => setDraft((prev) => ({ ...prev, ...change }));
  const people = view.members.filter((m) => m.status === 'active');
  const save = () => {
    const id = project?.id ?? uid('p');
    const ok = act(project ? 'Edited a project' : 'Created a project', draft.name, (data) => {
      if (!draft.name.trim()) throw new ActionError('Give the project a name.');
      if (draft.end < draft.start) throw new ActionError('The end date is before the start date.');
      const saved = { ...draft, id, name: draft.name.trim(), budget: parseMoney(budget || '0') ?? 0, memberIds: Array.from(new Set([draft.ownerId, ...draft.memberIds])) };
      return { ...data, projects: project ? patch(data.projects, id, saved) : [saved, ...data.projects] };
    }, project ? 'Project saved' : 'Project created');
    if (!ok) return;
    onClose();
    if (!project) go(`work/projects/${id}`);
  };
  return (
    <Modal open={open} onClose={onClose} title={project ? 'Edit project' : 'New project'} wide footer={<><Button onClick={onClose}>Cancel</Button><Button tone="ink" onClick={save}>{project ? 'Save changes' : 'Create project'}</Button></>}>
      <div className="ob-form">
        <Field label="Name" wide><Input value={draft.name} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="Outcome" hint="What is true when this is finished?" wide><TextArea value={draft.description} onChange={(e) => set({ description: e.target.value })} /></Field>
        <Field label="Kind"><Select value={draft.kind} onChange={(e) => set({ kind: e.target.value as Project['kind'] })}>{['Project', 'Event', 'Campaign', 'Contract'].map((k) => <option key={k}>{k}</option>)}</Select></Field>
        <Field label="Status"><Select value={draft.status} onChange={(e) => set({ status: e.target.value as Project['status'] })}>{['Planned', 'Active', 'On hold', 'Done'].map((k) => <option key={k}>{k}</option>)}</Select></Field>
        <Field label="Product or unit"><Select value={draft.unitId} onChange={(e) => set({ unitId: e.target.value })}>{view.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></Field>
        <Field label="Owner"><Select value={draft.ownerId} onChange={(e) => set({ ownerId: e.target.value })}>{people.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
        <Field label="Starts"><Input type="date" value={draft.start} onChange={(e) => set({ start: e.target.value })} /></Field>
        <Field label="Ends"><Input type="date" value={draft.end} onChange={(e) => set({ end: e.target.value })} /></Field>
        <Field label="Budget in naira"><Input inputMode="decimal" value={budget} onChange={(e) => setBudget(e.target.value)} placeholder="0" /></Field>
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
    </Modal>
  );
};

const Projects: React.FC = () => {
  const { view, inUnit, personName, can } = useWorkspace();
  const { to } = useOrgPath();
  const progress = useProgress();
  const [status, setStatus] = useParam('status', 'Active');
  const [creating, setCreating] = useCreateFlag(can('work.all'));
  const all = view.projects.filter((p) => inUnit(p.unitId));
  const options = ['All', 'Active', 'Planned', 'On hold', 'Done'].map((id) => ({ id, label: id, count: id === 'All' ? all.length : all.filter((p) => p.status === id).length }));
  const shown = all.filter((p) => status === 'All' || p.status === status).sort((a, b) => a.end.localeCompare(b.end));
  return (
    <Page title="Projects" lead="Pieces of work with an end date, an owner and a budget." aside={can('work.all') && <Button tone="ink" icon={Plus} onClick={() => setCreating(true)}>New project</Button>}>
      <Segmented label="Status" value={status} onChange={setStatus} options={options} />
      {shown.length === 0 ? <Empty icon={FolderKanban} title="No projects here">Try another status.</Empty> : (
        <motion.div className="ob-tiles" variants={stagger}>
          {shown.map((project) => {
            const p = progress(project.id);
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
      <ProjectForm open={creating} onClose={() => setCreating(false)} />
    </Page>
  );
};

export const ProjectDetail: React.FC = () => {
  const { id = '' } = useParams();
  const { view, ledger, can, personName } = useWorkspace();
  const { to } = useOrgPath();
  const progress = useProgress();
  const [open, setOpen] = useParam('open');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(false);
  const { move, dialog } = useTaskMove();
  const project = view.projects.find((p) => p.id === id);
  if (!project) {
    return <Page title="Project"><Empty icon={FolderKanban} title="This project is not available" action={<LinkButton to={to('work/projects')}>All projects</LinkButton>}>It may have been removed, or you may not be on it.</Empty></Page>;
  }
  const p = progress(project.id);
  const money$ = can('finance.overview') ? activityProfit(project, ledger, view.accounts) : null;
  const customer = view.customers.find((c) => c.id === project.customerId);
  return (
    <Page
      title={project.name}
      lead={project.description}
      aside={<><LinkButton to={to('work/projects')} tone="quiet" icon={ArrowLeft}>Projects</LinkButton>{can('work.all') && <Button onClick={() => setEditing(true)}>Edit</Button>}<Button tone="ink" icon={Plus} onClick={() => setAdding(true)}>Add a task</Button></>}
    >
      <Stats>
        <Stat label="Tasks done" value={`${p.done} of ${p.tasks.length}`} note={p.late ? `${p.late} late` : 'None late'} />
        <Stat label="Ends" value={dayShort(project.end)} note={`Started ${day(project.start)}`} />
        {money$ && <Stat label="Spent" value={moneyShort(money$.otherCosts + money$.fees)} note={project.budget ? `of ${moneyShort(project.budget)} budget` : 'No budget set'} />}
        {money$ && money$.revenue > 0 && <Stat label="Profit" value={moneyShort(money$.profit)} note={`${percent(money$.margin)} margin`} />}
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
          {project.ticketing && can('finance.overview') && <p style={{ marginTop: '1rem' }}><LinkButton icon={Ticket} size="sm" to={to(`finance/activities?open=${project.id}`)}>Ticket sales and profit</LinkButton></p>}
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
