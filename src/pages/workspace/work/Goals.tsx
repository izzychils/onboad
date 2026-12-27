import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Plus, Target } from 'lucide-react';
import { ActionError, useWorkspace } from '../../../context/WorkspaceContext';
import type { Goal, GoalMeasure } from '../../../types/workspace';
import { OUTCOME_LABEL, attainment, measureText, outcomeOf, scorecard } from '../../../lib/goals';
import { dateTime, day, moneyInput, parseMoney, patch, percent, plural, quarterEnd, quarterLabel, uid } from '../../../lib/format';
import { useCreateFlag, useOrgPath } from '../../../lib/hooks';
import { Avatar, Badge, Button, Empty, Facts, Field, Group, Input, LinkButton, Meter, Notice, Page, Panel, Segmented, Select, TextArea, Timeline, UnitTag, rise, stagger, useParam } from '../../../components/ui/kit';
import { Ring } from '../../../components/ui/charts';
import { Drawer, Modal } from '../../../components/ui/overlay';

export const OutcomeBadge: React.FC<{ goal: Goal }> = ({ goal }) => {
  const outcome = outcomeOf(goal);
  return <Badge tone={outcome === 'on_track' ? 'info' : undefined}>{OUTCOME_LABEL[outcome]}</Badge>;
};

const toText = (value: number | null, measure: GoalMeasure) => (value === null ? '' : measure === 'money' ? moneyInput(value) : String(value));
const toNumber = (text: string, measure: GoalMeasure) => (measure === 'money' ? parseMoney(text) : text.trim() === '' || Number.isNaN(Number(text)) ? null : Number(text));

const GoalForm: React.FC<{ open: boolean; onClose: () => void; goal?: Goal }> = ({ open, onClose, goal }) => {
  const { view, me, act, filters } = useWorkspace();
  const empty = (): Goal => ({
    id: '', quarter: filters.quarter, title: '', level: 'Team', unitId: filters.unitId !== 'all' ? filters.unitId : view.units[0]?.id ?? '', ownerId: me.id, measure: 'number', direction: 'increase', baseline: 0, target: 0, actual: null,
    threshold: 0.6, weight: 5, priority: 'Must achieve', deadline: quarterEnd(filters.quarter), source: '', evidence: [], taskIds: [], comment: '', history: [],
  });
  const [draft, setDraft] = useState<Goal>(goal ?? empty());
  const [from, setFrom] = useState('');
  const [target, setTarget] = useState('');
  const [reason, setReason] = useState('');
  useEffect(() => {
    if (!open) return;
    const start = goal ?? empty();
    setDraft(start);
    setFrom(goal ? toText(start.baseline, start.measure) : '');
    setTarget(goal ? toText(start.target, start.measure) : '');
    setReason('');
    // Filled once, when the form opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const set = (change: Partial<Goal>) => setDraft((prev) => ({ ...prev, ...change }));

  const save = () => {
    const ok = act(goal ? 'Changed a goal' : 'Set a goal', draft.title, (data, context) => {
      const [a, b] = [toNumber(from, draft.measure), toNumber(target, draft.measure)];
      if (!draft.title.trim()) throw new ActionError('Give the goal a name.');
      if (a === null || b === null) throw new ActionError('Enter where you are now and the target as numbers.');
      if (a === b) throw new ActionError('The target is the same as today, so there is nothing to achieve.');
      if (!draft.source.trim()) throw new ActionError('Say where the number comes from, so anyone can check it.');
      if (goal && reason.trim().length < 3) throw new ActionError('Say why the goal is changing.');
      if (data.reviews.some((r) => r.quarter === draft.quarter)) throw new ActionError(`${quarterLabel(draft.quarter)} is frozen. Its goals cannot change.`);
      const text = goal ? `Changed target from ${measureText(goal.target, goal.measure)} to ${measureText(b, draft.measure)}: ${reason.trim()}` : 'Baseline and target set';
      const saved: Goal = { ...draft, id: goal?.id ?? uid('g'), title: draft.title.trim(), baseline: a, target: b, direction: b >= a ? 'increase' : 'decrease', deadline: quarterEnd(draft.quarter), history: [...draft.history, { at: context.now, by: context.me.id, text }] };
      return { ...data, goals: goal ? patch(data.goals, goal.id, saved) : [...data.goals, saved] };
    }, goal ? 'Goal updated' : 'Goal set');
    if (ok) onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title={goal ? 'Change goal' : 'New goal'} note={`For ${quarterLabel(draft.quarter)}`} wide footer={<><Button onClick={onClose}>Cancel</Button><Button tone="ink" onClick={save}>{goal ? 'Save change' : 'Set goal'}</Button></>}>
      <div className="ob-form">
        <Field label="What will be true?" wide><Input value={draft.title} onChange={(e) => set({ title: e.target.value })} placeholder="For example: Grow active schools to 12" /></Field>
        <Field label="Measured in">
          <Select value={draft.measure} onChange={(e) => set({ measure: e.target.value as GoalMeasure })}>
            <option value="number">A count</option><option value="percent">Percent</option><option value="money">Naira</option><option value="days">Days</option><option value="hours">Hours</option>
          </Select>
        </Field>
        <Field label="Where the number comes from"><Input value={draft.source} onChange={(e) => set({ source: e.target.value })} placeholder="Customer list, support report" /></Field>
        <Field label="Where you are now"><Input inputMode="decimal" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label="Target" hint="A target below today's number means lower is better."><Input inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} /></Field>
        <Field label="Owner"><Select value={draft.ownerId} onChange={(e) => set({ ownerId: e.target.value })}>{view.members.filter((m) => m.status === 'active').map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
        <Field label="Product or unit"><Select value={draft.unitId} onChange={(e) => set({ unitId: e.target.value })}>{view.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></Field>
        <Field label="Level"><Select value={draft.level} onChange={(e) => set({ level: e.target.value as Goal['level'] })}>{['Company', 'Product', 'Team'].map((l) => <option key={l}>{l}</option>)}</Select></Field>
        <Field label="Commitment"><Select value={draft.priority} onChange={(e) => set({ priority: e.target.value as Goal['priority'] })}><option>Must achieve</option><option>Stretch</option></Select></Field>
        <Field label="Weight, 1 to 10" hint="How much it counts towards weighted progress."><Input type="number" min={1} max={10} value={draft.weight} onChange={(e) => set({ weight: Math.min(10, Math.max(1, Number(e.target.value) || 1)) })} /></Field>
        <Field label="Partly achieved from" hint="Share of the distance that still earns a partial result."><Select value={draft.threshold} onChange={(e) => set({ threshold: Number(e.target.value) })}>{[0.5, 0.6, 0.7, 0.8, 0.9].map((t) => <option key={t} value={t}>{t * 100}%</option>)}</Select></Field>
        {goal && <Field label="Why is it changing?" wide hint="Kept in the goal's history with the old target."><TextArea value={reason} onChange={(e) => setReason(e.target.value)} /></Field>}
      </div>
    </Modal>
  );
};

const GoalDrawer: React.FC<{ id: string; onClose: () => void }> = ({ id, onClose }) => {
  const { view, me, can, act, personName } = useWorkspace();
  const { to } = useOrgPath();
  const goal = view.goals.find((g) => g.id === id);
  const [actual, setActual] = useState('');
  const [proof, setProof] = useState('');
  const [comment, setComment] = useState('');
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    setActual(goal ? toText(goal.actual, goal.measure) : '');
    setProof('');
    setComment(goal?.comment ?? '');
    // Reset when another goal is opened, not on every save.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  if (!goal) return null;
  const frozen = view.reviews.some((r) => r.quarter === goal.quarter);
  const mayUpdate = !frozen && (goal.ownerId === me.id || can('goals.manage'));
  const tasks = view.tasks.filter((t) => t.goalId === goal.id);
  const record = () =>
    act('Updated a goal', goal.title, (data, context) => {
      const value = toNumber(actual, goal.measure);
      if (value === null) throw new ActionError('Enter the latest result as a number.');
      return {
        ...data,
        goals: patch(data.goals, goal.id, {
          actual: value, comment: comment.trim(), evidence: proof.trim() ? [...goal.evidence, proof.trim()] : goal.evidence,
          history: [...goal.history, { at: context.now, by: context.me.id, text: `Recorded ${measureText(value, goal.measure)}` }],
        }),
      };
    }, 'Result recorded') && setProof('');
  return (
    <>
      <Drawer open={Boolean(id)} onClose={onClose} title={goal.title} note={`${goal.level} goal for ${quarterLabel(goal.quarter)}`} footer={can('goals.manage') && !frozen && <Button onClick={() => setEditing(true)}>Change goal</Button>}>
        <div className="ob-goal-hero">
          <Ring value={attainment(goal)} label="Distance covered" caption="of the way" />
          <div>
            <OutcomeBadge goal={goal} />
            <p><strong>{measureText(goal.actual, goal.measure)}</strong></p>
            <p className="ob-muted">From {measureText(goal.baseline, goal.measure)} to {measureText(goal.target, goal.measure)}</p>
          </div>
        </div>
        <Facts items={[['Owner', personName(goal.ownerId)], ['Unit', <UnitTag key="u" id={goal.unitId} />], ['Due', day(goal.deadline)], ['Commitment', goal.priority], ['Weight', goal.weight], ['Source', goal.source]]} />
        {frozen && <Notice>{quarterLabel(goal.quarter)} was frozen after its review, so this goal is read only.</Notice>}
        {mayUpdate && (
          <section className="ob-form">
            <Field label="Latest result"><Input inputMode="decimal" value={actual} onChange={(e) => setActual(e.target.value)} /></Field>
            <Field label="Proof" hint="A file name, link or report."><Input value={proof} onChange={(e) => setProof(e.target.value)} /></Field>
            <Field label="What explains it?" wide><TextArea value={comment} onChange={(e) => setComment(e.target.value)} /></Field>
            <div className="is-wide"><Button tone="ink" onClick={record}>Record result</Button></div>
          </section>
        )}
        {!mayUpdate && goal.comment && <p>{goal.comment}</p>}
        <section>
          <h3 className="ob-h3">Proof</h3>
          {goal.evidence.length ? <ul className="ob-links">{goal.evidence.map((e) => <li key={e}>{e}</li>)}</ul> : <p className="ob-muted">None attached yet.</p>}
        </section>
        {tasks.length > 0 && (
          <section>
            <h3 className="ob-h3">Work that moves it</h3>
            <ul className="ob-links">{tasks.map((t) => <li key={t.id}><Link className="ob-link" to={to(`work/tasks?open=${t.id}`)}>{t.title}</Link><Badge>{t.status}</Badge></li>)}</ul>
          </section>
        )}
        <details className="ob-details"><summary>History</summary><Timeline items={goal.history} format={dateTime} /></details>
      </Drawer>
      <GoalForm open={editing} onClose={() => setEditing(false)} goal={goal} />
    </>
  );
};

const Goals: React.FC = () => {
  const { view, filters, setFilters, inUnit, can, personName, quarters } = useWorkspace();
  const { to } = useOrgPath();
  const [linked] = useParam('q');
  const [open, setOpen] = useParam('open');
  const [show, setShow] = useParam('show', 'all');
  const [creating, setCreating] = useCreateFlag(can('goals.manage'));
  // A link to a goal in another quarter moves the filter to that quarter.
  useEffect(() => {
    if (linked && linked !== filters.quarter && quarters.includes(linked)) setFilters({ quarter: linked });
    // Only when the link changes; people can still pick another quarter after.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linked]);

  const goals = view.goals.filter((g) => g.quarter === filters.quarter && inUnit(g.unitId));
  const all = scorecard(goals);
  const must = scorecard(goals.filter((g) => g.priority === 'Must achieve'));
  const stretch = scorecard(goals.filter((g) => g.priority === 'Stretch'));
  const shown = goals.filter((g) => show === 'all' || (show === 'done' ? outcomeOf(g) === 'achieved' : outcomeOf(g) !== 'achieved'));

  return (
    <Page title="Goals" lead={`What we promised for ${quarterLabel(filters.quarter)}, and how far along each promise is.`} aside={<><LinkButton to={to('work/review')}>Quarterly review</LinkButton>{can('goals.manage') && <Button tone="ink" icon={Plus} onClick={() => setCreating(true)}>New goal</Button>}</>}>
      {goals.length === 0 ? (
        <Empty icon={Target} title={`No goals for ${quarterLabel(filters.quarter)}`}>Pick another quarter in the filter at the top, or set the first goal.</Empty>
      ) : (
        <>
          <Panel>
            <div className="ob-score">
              <Ring value={all.successRate ?? 0} size={148} label="Success rate" caption="success rate" />
              <div className="ob-score-text">
                <h2>{all.achieved} of {plural(all.committed, 'goal')} achieved</h2>
                <p>Success rate counts only goals fully achieved, out of every goal we committed to. Missed and unmeasured goals stay in the count.</p>
              </div>
              <dl className="ob-score-side">
                <div><dt>Must achieve</dt><dd>{percent(must.successRate)}<small>{must.achieved} of {must.committed}</small></dd></div>
                <div><dt>Stretch</dt><dd>{percent(stretch.successRate)}<small>{stretch.achieved} of {stretch.committed}</small></dd></div>
                <div><dt>Weighted progress</dt><dd>{percent(all.weighted)}<small>gives part credit</small></dd></div>
              </dl>
            </div>
          </Panel>
          <Segmented label="Show" value={show} onChange={setShow} options={[{ id: 'all', label: 'All', count: goals.length }, { id: 'open', label: 'Still open', count: goals.length - all.achieved }, { id: 'done', label: 'Achieved', count: all.achieved }]} />
          {(['Company', 'Product', 'Team'] as const).map((level) => {
            const own = shown.filter((g) => g.level === level);
            if (own.length === 0) return null;
            return (
              <Group key={level} label={level} count={own.length}>
                <motion.div className="ob-goals" variants={stagger}>
                  {own.map((goal) => (
                    <motion.button key={goal.id} type="button" className="ob-goal" variants={rise} whileHover={{ y: -3 }} onClick={() => setOpen(goal.id)}>
                      <span className="ob-goal-top"><strong>{goal.title}</strong>{goal.priority === 'Stretch' && <small>Stretch</small>}</span>
                      <Meter value={attainment(goal)} label={goal.title} />
                      <span className="ob-goal-foot">
                        <Avatar name={personName(goal.ownerId)} size="sm" />
                        <span>{measureText(goal.actual, goal.measure)} <em>of {measureText(goal.target, goal.measure)}</em></span>
                        <OutcomeBadge goal={goal} />
                      </span>
                    </motion.button>
                  ))}
                </motion.div>
              </Group>
            );
          })}
        </>
      )}
      <GoalDrawer id={open} onClose={() => setOpen('')} />
      <GoalForm open={creating} onClose={() => setCreating(false)} />
    </Page>
  );
};

export default Goals;
