import React, { useState } from 'react';
import { Camera, Download, PieChart } from 'lucide-react';
import { ActionError, useWorkspace } from '../../../context/WorkspaceContext';
import type { ReviewSnapshot } from '../../../types/workspace';
import { toCsv } from '../../../lib/csv';
import { profitAndLoss } from '../../../lib/finance';
import { dateTime, download, money, moneyShort, percent, plural, quarterEnd, quarterLabel, quarterOf, today } from '../../../lib/format';
import { OUTCOME_LABEL, measureText, outcomeOf, scorecard } from '../../../lib/goals';
import { useOrgPath } from '../../../lib/hooks';
import { Badge, Button, Empty, Field, Notice, Page, Panel, PersonChip, Row, RowList, Stat, Stats, TextArea, Tick } from '../../../components/ui/kit';
import { Bars } from '../../../components/ui/charts';
import { Modal } from '../../../components/ui/overlay';
import { isLate } from '../../../components/work/TaskParts';

const Review: React.FC = () => {
  const { view, filters, can, ledger, budgetOf, act, inUnit, personName } = useWorkspace();
  const { to } = useOrgPath();
  const [freezing, setFreezing] = useState(false);
  const [note, setNote] = useState('');
  const quarter = filters.quarter;
  const frozen = view.reviews.find((r) => r.quarter === quarter);
  const goals = view.goals.filter((g) => g.quarter === quarter && inUnit(g.unitId));
  const card = scorecard(goals);
  const profit = can('finance.overview') ? profitAndLoss(ledger, view.accounts, (l) => quarterOf(l.date) === quarter && inUnit(l.unitId)) : null;
  const late = view.tasks.filter((t) => isLate(t) && inUnit(t.unitId));
  const misses = goals.filter((g) => outcomeOf(g) !== 'achieved');
  const budgets = view.budgets.filter((b) => b.quarter === quarter && inUnit(b.unitId)).map((b) => ({ b, p: budgetOf(b) }));

  const ready = [
    { label: 'Every goal has a result', ok: goals.every((g) => g.actual !== null), hint: `${goals.filter((g) => g.actual === null).length} without a number`, link: 'work/goals?show=open' },
    { label: 'Every miss has a reason', ok: misses.filter((g) => g.actual !== null).every((g) => g.comment), hint: `${misses.filter((g) => g.actual !== null && !g.comment).length} to explain`, link: 'work/goals?show=open' },
    { label: 'No task is overdue', ok: late.length === 0, hint: plural(late.length, 'overdue task'), link: 'work/tasks?view=list&status=late' },
    ...(can('ledger.view') ? [{ label: 'Every bank line is matched', ok: view.bankRows.every((r) => r.status !== 'unmatched'), hint: `${view.bankRows.filter((r) => r.status === 'unmatched').length} unmatched`, link: 'finance/reconciliation' }] : []),
  ];

  const freeze = () => {
    const ok = act('Froze a quarterly review', quarterLabel(quarter), (data, context) => {
      if (!context.can('goals.freeze')) throw new ActionError('Only an owner can freeze a review.');
      if (filters.unitId !== 'all') throw new ActionError('Set the unit filter to All units first. A review covers the whole company.');
      if (data.reviews.some((r) => r.quarter === quarter)) throw new ActionError('This quarter is already frozen.');
      const own = data.goals.filter((g) => g.quarter === quarter);
      const s = scorecard(own);
      const p = profitAndLoss(ledger, data.accounts, (l) => quarterOf(l.date) === quarter);
      const snapshot: ReviewSnapshot = {
        quarter, frozenAt: context.now, frozenBy: context.me.id, committed: s.committed, achieved: s.achieved, successRate: s.successRate ?? 0, weighted: s.weighted ?? 0,
        outcomes: own.map((g) => ({ goalId: g.id, title: g.title, outcome: outcomeOf(g), actual: g.actual, target: g.target })), revenue: p.revenue, operatingProfit: p.operatingProfit, note: note.trim(),
      };
      return { ...data, reviews: [snapshot, ...data.reviews] };
    }, `${quarterLabel(quarter)} is frozen`);
    if (ok) setFreezing(false);
  };

  const exportPack = () =>
    download(`review-${quarter}.csv`, toCsv([
      ['Goal', 'Level', 'Owner', 'Baseline', 'Target', 'Result', 'Outcome', 'Reason'],
      ...goals.map((g) => [g.title, g.level, personName(g.ownerId), measureText(g.baseline, g.measure), measureText(g.target, g.measure), measureText(g.actual, g.measure), OUTCOME_LABEL[outcomeOf(g)], g.comment]),
      [], ['Success rate', percent(card.successRate)], ['Weighted progress', percent(card.weighted)],
      ...(profit ? [['Revenue', profit.revenue / 100], ['Operating profit', profit.operatingProfit / 100]] : []),
    ]));

  if (goals.length === 0) return <Page title="Quarterly review"><Empty icon={PieChart} title={`Nothing to review for ${quarterLabel(quarter)}`}>Goals set for a quarter show up here as it ends.</Empty></Page>;

  return (
    <Page
      title={`${quarterLabel(quarter)} review`}
      lead={frozen ? `Frozen by ${personName(frozen.frozenBy)} on ${dateTime(frozen.frozenAt)}. These numbers no longer change.` : 'A live draft. It updates until someone freezes it.'}
      aside={<>{can('export') && <Button icon={Download} onClick={exportPack}>Download pack</Button>}{can('goals.freeze') && !frozen && <Button tone="ink" icon={Camera} onClick={() => setFreezing(true)}>Freeze review</Button>}</>}
    >
      {frozen?.note && <Notice tone="good">{frozen.note}</Notice>}
      <Stats>
        <Stat label="Success rate" value={percent(frozen?.successRate ?? card.successRate)} note={`${frozen?.achieved ?? card.achieved} of ${frozen?.committed ?? card.committed} goals`} />
        <Stat label="Weighted progress" value={percent(frozen?.weighted ?? card.weighted)} note="Gives credit for partial results" />
        {profit && <Stat label="Revenue" value={moneyShort(frozen?.revenue ?? profit.revenue)} />}
        {profit && <Stat label="Operating profit" value={moneyShort(frozen?.operatingProfit ?? profit.operatingProfit)} note={`${percent(profit.operatingMargin)} margin`} />}
      </Stats>
      <div className="ob-split">
        <div className="ob-column">
          <Panel title="Misses first" note="Goals that were not fully achieved, with the owner's reason">
            <RowList>
              {misses.map((g) => (
                <Row key={g.id} title={g.title} detail={g.comment || 'No reason recorded yet'} to={to(`work/goals?q=${g.quarter}&open=${g.id}`)} end={<><span className="ob-hide-small ob-muted">{measureText(g.actual, g.measure)} of {measureText(g.target, g.measure)}</span><Badge tone={outcomeOf(g) === 'on_track' ? 'info' : undefined}>{OUTCOME_LABEL[outcomeOf(g)]}</Badge></>} />
              ))}
            </RowList>
            {misses.length === 0 && <p className="ob-muted">Every goal was achieved.</p>}
          </Panel>
          {budgets.length > 0 && (
            <Panel title="Budget against actual" note="Share of each approved budget that is spent or promised">
              <Bars format={(v) => `${Math.round(v)}%`} max={Math.max(100, ...budgets.map(({ p }) => p.used * 100))} rows={budgets.map(({ b, p }) => ({ id: b.id, label: b.name, value: p.used * 100, note: `${money(p.total.actual)} spent of ${money(p.total.approved)}, ${p.total.remaining >= 0 ? `${money(p.total.remaining)} left` : `${money(-p.total.remaining)} over`}` }))} />
            </Panel>
          )}
        </div>
        <div className="ob-column">
          {!frozen && (
            <Panel title="Before you freeze" note={quarterEnd(quarter) >= today() ? 'The quarter has not ended yet' : undefined}>
              <RowList>{ready.map((r) => <Row key={r.label} done={r.ok} lead={<Tick checked={r.ok} label={r.label} />} title={r.label} detail={r.ok ? undefined : r.hint} to={r.ok ? undefined : to(r.link)} />)}</RowList>
            </Panel>
          )}
          {late.length > 0 && !frozen && (
            <Panel title="Overdue work">
              <RowList>{late.slice(0, 6).map((t) => <Row key={t.id} title={t.title} detail={<PersonChip id={t.assigneeId} />} to={to(`work/tasks?open=${t.id}`)} />)}</RowList>
            </Panel>
          )}
        </div>
      </div>
      <Modal open={freezing} onClose={() => setFreezing(false)} title={`Freeze ${quarterLabel(quarter)}?`} note="This keeps a permanent copy of the results. Goals in this quarter become read only." footer={<><Button onClick={() => setFreezing(false)}>Cancel</Button><Button tone="ink" onClick={freeze}>Freeze review</Button></>}>
        {ready.some((r) => !r.ok) && <Notice tone="warn">{plural(ready.filter((r) => !r.ok).length, 'check')} still open: {ready.filter((r) => !r.ok).map((r) => r.hint).join(', ')}.</Notice>}
        <Field label="What should people remember about this quarter?"><TextArea value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </Modal>
    </Page>
  );
};

export default Review;
