import React, { useState } from 'react';
import { CheckSquare, Kanban, List, Plus } from 'lucide-react';
import { useWorkspace } from '../../../context/WorkspaceContext';
import { query } from '../../../lib/api/client';
import { useApi } from '../../../lib/api/query';
import type { Project, Task } from '../../../types/api';
import { plural } from '../../../lib/format';
import { useCreateFlag, useSettled } from '../../../lib/hooks';
import { DataTable, type Column } from '../../../components/ui/DataTable';
import { Waiting } from '../../../components/ui/forms';
import { Badge, Button, Empty, Page, PersonChip, SearchBox, Segmented, Select, UnitTag, useParam } from '../../../components/ui/kit';
import { DueText, STATUSES, TaskBoard, TaskDrawer, TaskForm, useTaskMove } from '../../../components/work/TaskParts';

const RANK = { Urgent: 0, High: 1, Normal: 2, Low: 3 };

const Tasks: React.FC = () => {
  const { at, me, can, members, personName, unitFilter } = useWorkspace();
  const [open, setOpen] = useParam('open');
  const [layout, setLayout] = useParam('view', 'board');
  const [who, setWho] = useParam('who', can('work.all') ? 'all' : 'mine');
  const [status, setStatus] = useParam('status', 'all');
  const [words, setWords] = useState('');
  const [creating, setCreating] = useCreateFlag();
  const { move, placed, dialog } = useTaskMove();
  const typed = useSettled(words);

  const list = useApi<Task[]>(at(`/tasks${query({ unit: unitFilter, assignee: who === 'mine' ? me.id : who, status: status === 'late' ? undefined : status, q: typed.trim() })}`), { keep: true });
  const projects = useApi<Project[]>(at('/projects')).data ?? [];
  const tasks = placed(list.data ?? []).filter((t) => status !== 'late' || t.late);
  const late = tasks.filter((t) => t.late).length;

  const columns: Column<Task>[] = [
    { id: 'title', label: 'Task', cell: (t) => <span className="ob-cell-two">{t.title}<small>{projects.find((p) => p.id === t.projectId)?.name ?? 'No project'}</small></span>, sort: (t) => t.title },
    { id: 'who', label: 'Assigned to', cell: (t) => (t.assigneeId ? <PersonChip id={t.assigneeId} /> : 'Nobody yet'), sort: (t) => (t.assigneeId ? personName(t.assigneeId) : '') },
    { id: 'unit', label: 'Unit', cell: (t) => <UnitTag id={t.unitId} />, minor: true },
    { id: 'priority', label: 'Priority', cell: (t) => t.priority, sort: (t) => RANK[t.priority] },
    { id: 'due', label: 'Due', cell: (t) => <DueText task={t} />, sort: (t) => t.due ?? '9999' },
    { id: 'status', label: 'Status', cell: (t) => <Badge>{t.status}</Badge>, sort: (t) => STATUSES.indexOf(t.status) },
  ];

  return (
    <Page
      title="Tasks"
      lead={list.data ? `${plural(tasks.filter((t) => t.status !== 'Done').length, 'open task')}${late ? `, ${late} late` : ''}` : undefined}
      aside={<Button tone="ink" icon={Plus} onClick={() => setCreating(true)}>New task</Button>}
    >
      <div className="ob-toolbar">
        <Segmented label="Layout" value={layout} onChange={setLayout} options={[{ id: 'board', label: 'Board', icon: Kanban }, { id: 'list', label: 'List', icon: List }]} />
        <SearchBox value={words} onChange={setWords} placeholder="Find a task" />
        <Select aria-label="Whose tasks" value={who} onChange={(e) => setWho(e.target.value)}>
          <option value="all">Everyone</option>
          <option value="mine">Only mine</option>
          {members.filter((m) => m.id !== me.id && m.status === 'active').map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </Select>
        <Select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="all">Any status</option>
          <option value="late">Late</option>
          {STATUSES.map((s) => <option key={s}>{s}</option>)}
        </Select>
      </div>
      <Waiting of={list}>
        {tasks.length === 0 ? (
          <Empty icon={CheckSquare} title="No tasks match" action={<Button icon={Plus} onClick={() => setCreating(true)}>New task</Button>}>Change the filters above, or add the first one.</Empty>
        ) : layout === 'board' ? (
          <TaskBoard tasks={tasks} onOpen={setOpen} onMove={move} />
        ) : (
          <DataTable label="Tasks" rows={tasks} columns={columns} rowId={(t) => t.id} onOpen={(t) => setOpen(t.id)} initialSort={{ id: 'due' }} />
        )}
        {status !== 'late' && tasks.some((t) => t.status === 'Done') && <p className="ob-muted">Finished tasks from the last 30 days are shown.</p>}
      </Waiting>
      <TaskDrawer id={open} onClose={() => setOpen('')} onOpen={setOpen} />
      <TaskForm open={creating} onClose={() => setCreating(false)} />
      {dialog}
    </Page>
  );
};

export default Tasks;
