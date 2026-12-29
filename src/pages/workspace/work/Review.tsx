import React, { useState } from 'react';
import { Camera, Download, PieChart } from 'lucide-react';
import { useWorkspace } from '../../../context/WorkspaceContext';
import { call, query } from '../../../lib/api/client';
import { useApi } from '../../../lib/api/query';
import type { Review as ReviewData, Task } from '../../../types/api';
import { toCsv } from '../../../lib/csv';
import { dateTime, day, download, money, moneyShort, percent, plural, quarterLabel, quarterOf, today } from '../../../lib/format';
import { OUTCOME_LABEL, measureText } from '../../../lib/goals';
import { useOrgPath } from '../../../lib/hooks';
import { FormDialog, Waiting, useForm } from '../../../components/ui/forms';
import { Button, Empty, Field, LinkButton, Notice, Page, Panel, PersonChip, Row, RowList, Stat, Stats, TextArea } from '../../../components/ui/kit';
import { Bars } from '../../../components/ui/charts';
import { OutcomeBadge } from './Goals';

const Review: React.FC = () => {
  const { at, me, filters, can, personName, unitFilter } = useWorkspace();
  const { to } = useOrgPath();
  const form = useForm();
  const [freezing, setFreezing] = useState(false);
  const [sure, setSure] = useState(false);
  const [note, setNote] = useState('');
  const { quarter } = filters;
  const page = useApi<ReviewData>(at(`/reviews/${quarter}`));
  const review = page.data;
  const late = (useApi<Task[]>(review && !review.frozen ? at(`/tasks${query({ unit: unitFilter })}`) : null).data ?? []).filter((t) => t.late);

  if (!review) return <Page title="Quarterly review"><Waiting of={page} /></Page>;
  if (review.goals.length === 0) {
    return (
      <Page title="Quarterly review">
        <Empty icon={PieChart} title={`Nothing to review for ${quarterLabel(quarter)}`} action={<LinkButton to={to('work/goals')}>See goals</LinkButton>}>Goals set for a quarter show up here as it ends.</Empty>
      </Page>
    );
  }

  const { scores, frozen, figures, warnings } = review;
  const misses = review.goals.filter((g) => g.outcome !== 'achieved');
  const budgets = (review.budgets ?? []).map((b) => ({ ...b, used: b.approved ? (b.spent + b.committed) / b.approved : 0 }));
  const mayFreeze = !frozen && can('goals.freeze') && me.unitIds === 'all' && quarter <= quarterOf(today());

  const freeze = async () => {
    if (await form.submit(() => call('POST', at(`/reviews/${quarter}/freeze`), { note: note.trim() }))) setFreezing(false);
  };

  const exportPack = () =>
    download(`review-${quarter}.csv`, toCsv([
      ['Goal', 'Level', 'Owner', 'Baseline', 'Target', 'Result', 'Outcome', 'Reason'],
      ...review.goals.map((g) => [g.title, g.level, personName(g.ownerId), measureText(g.baseline, g.measure), measureText(g.target, g.measure), measureText(g.actual, g.measure), OUTCOME_LABEL[g.outcome], g.comment]),
      [], ['Success rate', percent(scores.all.successRate)], ['Weighted progress', percent(scores.all.weighted)],
      ...(figures ? [['Revenue', figures.revenue / 100], ['Operating profit', figures.operatingProfit / 100]] : []),
    ]));

  return (
    <Page
      title={`${quarterLabel(quarter)} review`}
      lead={frozen && review.frozenAt ? `Frozen by ${personName(review.frozenBy)} on ${dateTime(review.frozenAt)}. These numbers no longer change.` : 'A live draft for the whole company. It updates until someone freezes it.'}
      aside={<>{can('export') && <Button icon={Download} onClick={exportPack}>Download pack</Button>}{mayFreeze && <Button tone="ink" icon={Camera} onClick={() => { setNote(''); setSure(false); setFreezing(true); }}>Freeze review</Button>}</>}
    >
      {review.note && <Notice tone="good">{review.note}</Notice>}
      <Stats>
        <Stat label="Success rate" value={percent(scores.all.successRate)} note={`${scores.all.achieved} of ${scores.all.committed} goals`} />
        <Stat label="Weighted progress" value={percent(scores.all.weighted)} note="Gives credit for partial results" />
        {figures && <Stat label="Revenue" value={moneyShort(figures.revenue)} />}
        {figures && <Stat label="Operating profit" value={moneyShort(figures.operatingProfit)} note={`${percent(figures.operatingMargin)} margin`} />}
      </Stats>
      <div className="ob-split">
        <div className="ob-column">
          <Panel title="Misses first" note="Goals that were not fully achieved, with the owner's reason">
            <RowList>
              {misses.map((g) => (
                <Row key={g.id} title={g.title} detail={g.comment || 'No reason recorded yet'} to={to(`work/goals?q=${g.quarter}&open=${g.id}`)} end={<><span className="ob-hide-small ob-muted">{measureText(g.actual, g.measure)} of {measureText(g.target, g.measure)}</span><OutcomeBadge goal={g} /></>} />
              ))}
            </RowList>
            {misses.length === 0 && <p className="ob-muted">Every goal was achieved.</p>}
          </Panel>
          {budgets.length > 0 && (
            <Panel title="Budget against actual" note="Share of each approved budget that is spent or promised">
              <Bars format={(v) => `${Math.round(v)}%`} max={Math.max(100, ...budgets.map((b) => b.used * 100))} rows={budgets.map((b) => ({ id: b.id, label: b.name, value: b.used * 100, note: `${money(b.spent)} spent of ${money(b.approved)}, ${b.left >= 0 ? `${money(b.left)} left` : `${money(-b.left)} over`}` }))} />
            </Panel>
          )}
        </div>
        {!frozen && (
          <div className="ob-column">
            <Panel title="Before you freeze">
              {warnings.length === 0 ? <p className="ob-muted">Nothing is missing.</p> : (
                <RowList>
                  {warnings.map((w) => <Row key={w.code} title={w.message} detail={w.goalIds.map((id) => review.goals.find((g) => g.id === id)?.title).filter(Boolean).slice(0, 3).join(', ') || undefined} to={w.goalIds.length ? to(w.goalIds.length === 1 ? `work/goals?open=${w.goalIds[0]}` : 'work/goals?show=open') : undefined} />)}
                </RowList>
              )}
            </Panel>
            {late.length > 0 && (
              <Panel title="Overdue work">
                <RowList>{late.slice(0, 6).map((t) => <Row key={t.id} title={t.title} detail={t.assigneeId ? <PersonChip id={t.assigneeId} /> : 'Nobody yet'} end={t.due && <span className="ob-due is-late">{day(t.due)}</span>} to={to(`work/tasks?open=${t.id}`)} />)}</RowList>
              </Panel>
            )}
          </div>
        )}
      </div>
      <FormDialog
        open={freezing}
        onClose={() => setFreezing(false)}
        title={`Freeze ${quarterLabel(quarter)}?`}
        note="This keeps a permanent copy of the results. Nobody can change these goals afterwards, and it cannot be undone."
        form={form}
        save="Freeze for good"
        disabled={!sure}
        onSave={() => void freeze()}
      >
        {warnings.length > 0 && (
          <Notice tone="warn">
            {plural(warnings.length, 'thing')} still open:
            <ul className="ob-list">{warnings.map((w) => <li key={w.code}>{w.message}</li>)}</ul>
          </Notice>
        )}
        <Field label="What should people remember about this quarter?" error={form.errorOf('note')}><TextArea value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <label className="ob-check"><input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} /> I understand this is final</label>
      </FormDialog>
    </Page>
  );
};

export default Review;
