import React from 'react';
import { Link } from 'react-router-dom';
import { BarChart3 } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { query } from '../../lib/api/client';
import { useApi } from '../../lib/api/query';
import type { OnboardingPlan, TeamReport } from '../../types/api';
import { percent, plural, quarterLabel, quarterOf, today } from '../../lib/format';
import { useOrgPath } from '../../lib/hooks';
import { Badge, Empty, Meter, Page, Panel, PersonChip, Stat, Stats } from '../../components/ui/kit';
import { Bars, Parts } from '../../components/ui/charts';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { FileLink } from '../../components/ui/files';
import { Waiting } from '../../components/ui/forms';
import { planProgress } from '../../components/work/OnboardingParts';

type Load = TeamReport['people'][number];
const hours = (value: number) => Number(value).toLocaleString('en-NG', { maximumFractionDigits: 1 });

const Reports: React.FC = () => {
  const { at, can, filters, unitFilter, unit, personName } = useWorkspace();
  const { to } = useOrgPath();
  const { quarter } = filters;
  const page = useApi<TeamReport>(at(`/reports/team${query({ quarter, unit: unitFilter })}`), { keep: true });
  const plans = useApi<OnboardingPlan[]>(quarter === quarterOf(today()) ? at('/onboarding') : null).data ?? [];
  const report = page.data;
  const sum = (key: 'committed' | 'achieved') => (report?.goals ?? []).reduce((n, g) => n + g[key], 0);
  const who = (r: Load) => (r.memberId ? personName(r.memberId) : 'Nobody yet');

  const columns: Column<Load>[] = [
    { id: 'who', label: 'Person', cell: (r) => (r.memberId ? <PersonChip id={r.memberId} /> : <span className="ob-muted">Nobody yet</span>), sort: who },
    { id: 'open', label: 'Open tasks', cell: (r) => r.open, sort: (r) => r.open, align: 'end' },
    { id: 'late', label: 'Late', cell: (r) => (r.late ? <Badge tone="bad">{String(r.late)}</Badge> : 0), sort: (r) => r.late, align: 'end' },
    { id: 'done', label: 'Finished', cell: (r) => r.finished, sort: (r) => r.finished, align: 'end' },
    { id: 'hours', label: 'Hours, spent of planned', cell: (r) => `${hours(r.actualHours)} of ${hours(r.estimateHours)}`, sort: (r) => r.estimateHours, align: 'end', minor: true },
    { id: 'share', label: 'Finished on time', cell: (r) => (r.onTimeShare === null ? <span className="ob-muted">None with a date</span> : <span className="ob-meter-cell"><Meter value={r.onTimeShare} label={`${who(r)}, finished on time`} />{percent(r.onTimeShare)}</span>), sort: (r) => r.onTimeShare ?? -1 },
  ];

  return (
    <Page
      title="Team reports"
      lead={`How work is moving in ${quarterLabel(quarter)}. Use it to share the load, not to rank people.`}
      aside={can('export') && <><FileLink path={at(`/exports/tasks.csv?quarter=${quarter}`)}>Tasks CSV</FileLink><FileLink path={at(`/exports/goals.csv?quarter=${quarter}`)}>Goals CSV</FileLink></>}
    >
      <Waiting of={page} rows={8}>
        {report && (
          <>
            <Stats>
              <Stat label="Finished on time" value={percent(report.totals.onTimeShare)} note={report.totals.withDue ? `${report.totals.onTime} of ${plural(report.totals.withDue, 'task')} with a due date` : 'No finished task had a due date'} />
              <Stat label="Open now" value={String(report.totals.open)} note={`${report.totals.late} late`} to={to('work/tasks')} />
              <Stat label="Goals achieved" value={sum('committed') ? percent(sum('achieved') / sum('committed')) : 'N/A'} note={`${sum('achieved')} of ${sum('committed')}`} to={to('work/goals')} />
              <Stat label="Hours spent" value={hours(report.totals.actualHours)} note={`of ${hours(report.totals.estimateHours)} planned`} />
            </Stats>
            <div className="ob-half">
              <Panel title="How finished work landed" note={`${plural(report.totals.finished, 'task')} finished this quarter`}>
                <Parts
                  format={(v) => String(v)}
                  rows={[
                    { id: 'on', label: 'On time', value: report.totals.onTime, color: 'var(--series-ink)' },
                    { id: 'late', label: 'After the due date', value: report.totals.withDue - report.totals.onTime, color: 'var(--series-amber)' },
                    { id: 'none', label: 'No due date', value: report.totals.finished - report.totals.withDue, color: 'var(--series-rest)' },
                  ]}
                />
              </Panel>
              <Panel title="Goal progress by unit" note="Average distance covered towards each target">
                {report.goals.length === 0 ? <p className="ob-muted">No goals this quarter.</p> : (
                  <Bars format={(v) => `${Math.round(v)}%`} max={100} rows={report.goals.map((g) => ({ id: g.unitId, label: unit(g.unitId)?.name ?? 'Unit', value: (g.weighted ?? 0) * 100, note: `${g.achieved} of ${plural(g.committed, 'goal')} achieved`, color: `var(--series-${unit(g.unitId)?.slot ?? 'ink'})` }))} />
                )}
              </Panel>
            </div>
            <Panel title="Who is carrying what" bare>
              <DataTable label="Workload by person" rows={report.people} columns={columns} rowId={(r) => r.memberId ?? 'nobody'} initialSort={{ id: 'open', desc: true }} empty={<Empty icon={BarChart3} title="No work to report yet">Tasks and goals will fill this in.</Empty>} />
            </Panel>
          </>
        )}
      </Waiting>
      {plans.length > 0 && (
        <Panel title="New people" note="Share of onboarding steps finished" action={<Link className="ob-link" to={to('work/onboarding')}>Open checklists</Link>}>
          <Bars format={(v) => `${Math.round(v)}%`} max={100} rows={plans.map((p) => { const s = planProgress(p); return { id: p.memberId, label: personName(p.memberId), value: s.share * 100, note: s.late ? `${plural(s.late, 'step')} late` : 'Nothing late' }; })} />
        </Panel>
      )}
    </Page>
  );
};

export default Reports;
