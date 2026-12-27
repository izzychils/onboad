import React, { useMemo, useState } from 'react';
import { CheckSquare, Kanban, List, Plus } from 'lucide-react';
import { useWorkspace } from '../../../context/WorkspaceContext';
import type { WorkTask } from '../../../types/workspace';
import { plural } from '../../../lib/format';
import { useCreateFlag } from '../../../lib/hooks';
import { DataTable, type Column } from '../../../components/ui/DataTable';
import { Badge, Button, Empty, Page, PersonChip, SearchBox, Segmented, Select, UnitTag, useParam } from '../../../components/ui/kit';
import { DueText, STATUSES, TaskBoard, TaskDrawer, TaskForm, isLate, useTaskMove } from '../../../components/work/TaskParts';

const RANK = { Urgent: 0, High: 1, Normal: 2, Low: 3 };

const Tasks: React.FC = () => {
  const { view, me, can, inUnit, personName } = useWorkspace();
  const [open, setOpen] = useParam('open');
  const [layout, setLayout] = useParam('view', 'board');
  const [who, setWho] = useParam('who', can('work.all') ? 'all' : 'mine');
  const [status, setStatus] = useParam('status', 'all');
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useCreateFlag();
  const { move, dialog } = useTaskMove();

  const scoped = useMemo(() => view.tasks.filter((t) => inUnit(t.unitId)), [view.tasks, inUnit]);
  const people = Array.from(new Set(scoped.map((t) => t.assigneeId))).sort((a, b) => personName(a).localeCompare(personName(b)));
  const tasks = scoped
    .filter((t) => who === 'all' || t.assigneeId === (who === 'mine' ? me.id : who))
    .filter((t) => status === 'all' || (status === 'late' ? isLate(t) : t.status === status))
    .filter((t) => `${t.title} ${t.description}`.toLowerCase().includes(query.trim().toLowerCase()));

  const columns: Column<WorkTask>[] = [
    { id: 'title', label: 'Task', cell: (t) => <span className="ob-cell-two">{t.title}<small>{view.projects.find((p) => p.id === t.projectId)?.name ?? 'No project'}</small></span>, sort: (t) => t.title },
    { id: 'who', label: 'Assigned to', cell: (t) => <PersonChip id={t.assigneeId} />, sort: (t) => personName(t.assigneeId) },
    { id: 'unit', label: 'Unit', cell: (t) => <UnitTag id={t.unitId} />, minor: true },
    { id: 'priority', label: 'Priority', cell: (t) => t.priority, sort: (t) => RANK[t.priority] },
    { id: 'due', label: 'Due', cell: (t) => <DueText task={t} />, sort: (t) => t.due },
    { id: 'status', label: 'Status', cell: (t) => <Badge>{t.status}</Badge>, sort: (t) => STATUSES.indexOf(t.status) },
  ];

  const late = tasks.filter(isLate).length;
  return (
    <Page
      title="Tasks"
      lead={`${plural(tasks.filter((t) => t.status !== 'Done').length, 'open task')}${late ? `, ${late} late` : ''}`}
      aside={<Button tone="ink" icon={Plus} onClick={() => setCreating(true)}>New task</Button>}
    >
      <div className="ob-toolbar">
        <Segmented label="Layout" value={layout} onChange={setLayout} options={[{ id: 'board', label: 'Board', icon: Kanban }, { id: 'list', label: 'List', icon: List }]} />
        <SearchBox value={query} onChange={setQuery} placeholder="Find a task" />
        <Select aria-label="Whose tasks" value={who} onChange={(e) => setWho(e.target.value)}>
          <option value="all">Everyone</option>
          <option value="mine">Only mine</option>
          {people.filter((id) => id !== me.id).map((id) => <option key={id} value={id}>{personName(id)}</option>)}
        </Select>
        <Select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="all">Any status</option>
          <option value="late">Late</option>
          {STATUSES.map((s) => <option key={s}>{s}</option>)}
        </Select>
      </div>
      {tasks.length === 0 ? (
        <Empty icon={CheckSquare} title="No tasks match" action={<Button icon={Plus} onClick={() => setCreating(true)}>New task</Button>}>Change the filters above, or add the first one.</Empty>
      ) : layout === 'board' ? (
        <TaskBoard tasks={tasks} onOpen={setOpen} onMove={move} />
      ) : (
        <DataTable label="Tasks" rows={tasks} columns={columns} rowId={(t) => t.id} onOpen={(t) => setOpen(t.id)} initialSort={{ id: 'due' }} />
      )}
      <TaskDrawer id={open} onClose={() => setOpen('')} onOpen={setOpen} />
      <TaskForm open={creating} onClose={() => setCreating(false)} />
      {dialog}
    </Page>
  );
};

export default Tasks;
