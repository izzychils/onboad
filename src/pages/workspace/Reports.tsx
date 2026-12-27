import React from 'react';
import { Link } from 'react-router-dom';
import { Download } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { toCsv } from '../../lib/csv';
import { addDays, dayShort, daysBetween, download, localDate, percent, plural, quarterEnd, quarterLabel, quarterMonths, quarterOf, today } from '../../lib/format';
import { attainment, scorecard } from '../../lib/goals';
import { useOrgPath } from '../../lib/hooks';
import { Badge, Button, Empty, Meter, Page, Panel, PersonChip, Stat, Stats } from '../../components/ui/kit';
import { Bars, Columns } from '../../components/ui/charts';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { planProgress } from '../../components/work/OnboardingParts';
import { isLate } from '../../components/work/TaskParts';

interface Load { id: string; open: number; late: number; done: number; hours: number; goals: number | null }

const average = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null);

const Reports: React.FC = () => {
  const { view, inUnit, inQuarter, filters, can, personName } = useWorkspace();
  const { to } = useOrgPath();
  const tasks = view.tasks.filter((t) => inUnit(t.unitId));
  const done = tasks.filter((t) => t.status === 'Done' && t.completedAt && inQuarter(t.completedAt));
  const onTime = done.filter((t) => localDate(t.completedAt ?? '') <= t.due).length;
  const cases = view.tickets.filter((t) => inUnit(t.unitId) && inQuarter(t.createdAt));
  const replies = cases.filter((c) => c.firstResponseAt).map((c) => (new Date(c.firstResponseAt ?? '').getTime() - new Date(c.createdAt).getTime()) / 3600000);
  const goals = view.goals.filter((g) => g.quarter === filters.quarter && inUnit(g.unitId));
  const card = scorecard(goals);

  // Six weeks ending now, or at the end of an older quarter.
  const end = quarterEnd(filters.quarter) < today() ? quarterEnd(filters.quarter) : today();
  const weeks = Array.from({ length: 6 }, (_, i) => addDays(end, -7 * (5 - i)));
  const inWeek = (iso: string | undefined, last: string) => { if (!iso) return false; const gap = daysBetween(iso, last); return gap >= 0 && gap < 7; };

  const load: Load[] = view.members
    .filter((m) => m.status === 'active')
    .map((m) => {
      const own = tasks.filter((t) => t.assigneeId === m.id);
      const open = own.filter((t) => t.status !== 'Done');
      const mine = goals.filter((g) => g.ownerId === m.id);
      return { id: m.id, open: open.length, late: open.filter(isLate).length, done: own.filter((t) => done.includes(t)).length, hours: open.reduce((n, t) => n + Math.max(0, t.estimateHours - t.actualHours), 0), goals: average(mine.map(attainment)) };
    })
    .filter((row) => row.open + row.done > 0 || row.goals !== null);

  const columns: Column<Load>[] = [
    { id: 'who', label: 'Person', cell: (r) => <PersonChip id={r.id} />, sort: (r) => personName(r.id) },
    { id: 'open', label: 'Open tasks', cell: (r) => r.open, sort: (r) => r.open, align: 'end' },
    { id: 'late', label: 'Late', cell: (r) => (r.late ? <Badge tone="bad">{String(r.late)}</Badge> : 0), sort: (r) => r.late, align: 'end' },
    { id: 'hours', label: 'Hours left', cell: (r) => r.hours, sort: (r) => r.hours, align: 'end', minor: true },
    { id: 'done', label: 'Finished', cell: (r) => r.done, sort: (r) => r.done, align: 'end' },
    { id: 'goals', label: 'Goal progress', cell: (r) => (r.goals === null ? <span className="ob-muted">No goals</span> : <span className="ob-meter-cell"><Meter value={r.goals} label={`${personName(r.id)} goals`} />{percent(r.goals)}</span>), sort: (r) => r.goals ?? -1 },
  ];

  const exportCsv = () => download(`team-report-${filters.quarter}.csv`, toCsv([['Person', 'Open tasks', 'Late', 'Hours left', 'Finished', 'Goal progress'], ...load.map((r) => [personName(r.id), r.open, r.late, r.hours, r.done, percent(r.goals)])]));
  const units = view.units.filter((u) => inUnit(u.id));

  return (
    <Page title="Team reports" lead={`How work is moving in ${quarterLabel(filters.quarter)}. Use it to share the load, not to rank people.`} aside={<Button icon={Download} onClick={exportCsv}>Download CSV</Button>}>
      <Stats>
        <Stat label="Finished on time" value={percent(done.length ? onTime / done.length : null)} note={`${onTime} of ${plural(done.length, 'task')}`} />
        <Stat label="Open now" value={String(tasks.filter((t) => t.status !== 'Done').length)} note={`${tasks.filter(isLate).length} late`} to={to('work/tasks')} />
        <Stat label="Goals achieved" value={percent(card.successRate)} note={`${card.achieved} of ${card.committed}`} to={to('work/goals')} />
        {can('support.view') && <Stat label="First reply to customers" value={replies.length ? `${(average(replies) ?? 0).toFixed(1)} hrs` : 'N/A'} note={plural(cases.length, 'case')} to={to('support')} />}
      </Stats>
      <div className="ob-half">
        <Panel title="Tasks finished against tasks due" note="Each bar is one week">
          <Columns
            title="Tasks finished and due by week"
            labels={weeks.map(dayShort)}
            format={(v) => String(v)}
            series={[
              { id: 'due', label: 'Due', color: 'var(--series-rest)', values: weeks.map((w) => tasks.filter((t) => inWeek(t.due, w)).length) },
              { id: 'done', label: 'Finished', color: 'var(--series-ink)', values: weeks.map((w) => tasks.filter((t) => t.status === 'Done' && inWeek(t.completedAt, w)).length) },
            ]}
          />
        </Panel>
        <Panel title="Goal progress by unit" note="Average distance covered towards each target">
          {goals.length === 0 ? <p className="ob-muted">No goals this quarter.</p> : (
            <Bars format={(v) => `${Math.round(v)}%`} max={100} rows={units.map((u) => ({ u, own: goals.filter((g) => g.unitId === u.id) })).filter(({ own }) => own.length).map(({ u, own }) => ({ id: u.id, label: u.name, value: (average(own.map(attainment)) ?? 0) * 100, note: plural(own.length, 'goal'), color: `var(--series-${u.slot})` }))} />
          )}
        </Panel>
      </div>
      <Panel title="Who is carrying what" bare>
        {load.length ? <DataTable label="Workload by person" rows={load} columns={columns} rowId={(r) => r.id} initialSort={{ id: 'open', desc: true }} /> : <Empty icon={Download} title="No work to report yet">Tasks and goals will fill this in.</Empty>}
      </Panel>
      {view.onboarding.length > 0 && quarterMonths(filters.quarter).some((m) => quarterOf(`${m}-01`) === quarterOf(today())) && (
        <Panel title="New people" note="Share of onboarding steps finished" action={<Link className="ob-link" to={to('work/onboarding')}>Open checklists</Link>}>
          <Bars format={(v) => `${Math.round(v)}%`} max={100} rows={view.onboarding.map((p) => { const s = planProgress(p); return { id: p.memberId, label: personName(p.memberId), value: s.share * 100, note: s.late ? `${plural(s.late, 'step')} late` : 'Nothing late' }; })} />
        </Panel>
      )}
    </Page>
  );
};

export default Reports;
