import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { BadgeCheck, Plus, Target } from 'lucide-react';
import { useWorkspace } from '../../../context/WorkspaceContext';
import { call, changed } from '../../../lib/api/client';
import { useApi } from '../../../lib/api/query';
import type { Goal, GoalDetail, GoalMeasure, GoalsPage, Score, Task } from '../../../types/api';
import { OUTCOME_LABEL, measureText } from '../../../lib/goals';
import { dateTime, day, moneyInput, parseMoney, percent, plural, quarterEnd, quarterLabel } from '../../../lib/format';
import { useCreateFlag, useOrgPath } from '../../../lib/hooks';
import { FormDialog, Problem, Waiting, useAct, useForm } from '../../../components/ui/forms';
import { Avatar, Badge, Button, Empty, Facts, Field, Group, Input, LinkButton, Meter, Notice, Page, Panel, Segmented, Select, TextArea, Timeline, UnitTag, rise, stagger, useParam } from '../../../components/ui/kit';
import { Ring } from '../../../components/ui/charts';
import { Drawer } from '../../../components/ui/overlay';

export const OutcomeBadge: React.FC<{ goal: Pick<Goal, 'outcome'> }> = ({ goal }) => (
  <Badge tone={goal.outcome === 'on_track' ? 'info' : undefined}>{OUTCOME_LABEL[goal.outcome]}</Badge>
);

const toText = (value: number | null, measure: GoalMeasure) => (value === null ? '' : measure === 'money' ? moneyInput(value) : String(value));
const toNumber = (text: string, measure: GoalMeasure) => (measure === 'money' ? parseMoney(text) : text.trim() === '' || Number.isNaN(Number(text)) ? null : Number(text));

/* -------------------------------------------------------------------- form */

interface Draft {
  title: string;
  measure: GoalMeasure;
  source: string;
  from: string;
  target: string;
  ownerId: string;
  unitId: string;
  level: Goal['level'];
  priority: Goal['priority'];
  weight: string;
  threshold: string;
  deadline: string;
}

const GoalForm: React.FC<{ open: boolean; onClose: () => void; goal?: Goal }> = ({ open, onClose, goal }) => {
  const { at, me, units, members, filters } = useWorkspace();
  const form = useForm();
  const quarter = goal?.quarter ?? filters.quarter;
  const wholeCompany = me.unitIds === 'all';
  const start = (): Draft =>
    goal
      ? {
          title: goal.title, measure: goal.measure, source: goal.source, from: toText(goal.baseline, goal.measure), target: toText(goal.target, goal.measure), ownerId: goal.ownerId, unitId: goal.unitId ?? '', level: goal.level,
          priority: goal.priority, weight: String(goal.weight), threshold: String(Number(goal.threshold)), deadline: goal.deadline,
        }
      : {
          title: '', measure: 'number', source: '', from: '', target: '', ownerId: me.id, unitId: filters.unitId !== 'all' ? filters.unitId : units[0]?.id ?? '', level: 'Team',
          priority: 'Must achieve', weight: '5', threshold: '0.6', deadline: quarterEnd(quarter),
        };
  const [draft, setDraft] = useState<Draft>(start);
  const [reason, setReason] = useState('');
  useEffect(() => {
    if (!open) return;
    setDraft(start());
    setReason('');
    // Filled once, when the form opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const set = (change: Partial<Draft>) => setDraft((prev) => ({ ...prev, ...change }));

  const save = async () => {
    const [baseline, target] = [toNumber(draft.from, draft.measure), toNumber(draft.target, draft.measure)];
    if (!draft.title.trim()) return form.refuse('Give the goal a name.', 'title');
    if (baseline === null) return form.refuse('Enter where you are now as a number.', 'baseline');
    if (target === null) return form.refuse('Enter the target as a number.', 'target');
    if (baseline === target) return form.refuse('The target is the same as today, so there is nothing to achieve.', 'target');
    if (!draft.source.trim()) return form.refuse('Say where the number comes from, so anyone can check it.', 'source');
    if (goal && reason.trim().length < 3) return form.refuse('Say why the goal is changing.', 'reason');
    const figures = { title: draft.title.trim(), ownerId: draft.ownerId, baseline, target, threshold: Number(draft.threshold), weight: Number(draft.weight), priority: draft.priority, deadline: draft.deadline, source: draft.source.trim() };
    const saved = await form.submit(() =>
      goal
        ? call<GoalDetail>('PATCH', at(`/goals/${goal.id}`), { version: goal.version, reason: reason.trim(), ...changed<typeof figures>({ ...goal, threshold: Number(goal.threshold) }, figures) })
        : call<GoalDetail>('POST', at('/goals'), { ...figures, quarter, measure: draft.measure, level: draft.level, unitId: draft.level === 'Company' ? null : draft.unitId })
    );
    if (saved) onClose();
  };

  return (
    <FormDialog open={open} onClose={onClose} title={goal ? 'Change goal' : 'New goal'} note={`For ${quarterLabel(quarter)}`} wide form={form} save={goal ? 'Save change' : 'Set goal'} onSave={() => void save()}>
      {goal?.approvedAt && <Notice>The figures of this goal are approved. If you change them, someone has to approve them again.</Notice>}
      <div className="ob-form">
        <Field label="What will be true?" wide error={form.errorOf('title')}><Input value={draft.title} onChange={(e) => set({ title: e.target.value })} placeholder="For example: Grow active schools to 12" /></Field>
        <Field label="Measured in">
          <Select value={draft.measure} disabled={Boolean(goal)} onChange={(e) => set({ measure: e.target.value as GoalMeasure })}>
            <option value="number">A count</option><option value="percent">Percent</option><option value="money">Naira</option><option value="days">Days</option><option value="hours">Hours</option>
          </Select>
        </Field>
        <Field label="Where the number comes from" error={form.errorOf('source')}><Input value={draft.source} onChange={(e) => set({ source: e.target.value })} placeholder="Customer list, support report" /></Field>
        <Field label="Where you are now" error={form.errorOf('baseline')}><Input inputMode="decimal" value={draft.from} onChange={(e) => set({ from: e.target.value })} /></Field>
        <Field label="Target" hint="A target below today's number means lower is better." error={form.errorOf('target')}><Input inputMode="decimal" value={draft.target} onChange={(e) => set({ target: e.target.value })} /></Field>
        <Field label="Owner" error={form.errorOf('ownerId')}><Select value={draft.ownerId} onChange={(e) => set({ ownerId: e.target.value })}>{members.filter((m) => m.status === 'active').map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
        <Field label="Deadline" error={form.errorOf('deadline')}><Input type="date" value={draft.deadline} onChange={(e) => set({ deadline: e.target.value })} /></Field>
        {!goal && (
          <>
            <Field label="Level" error={form.errorOf('level')}>
              <Select value={draft.level} onChange={(e) => set({ level: e.target.value as Goal['level'] })}>{(['Company', 'Product', 'Team'] as const).filter((l) => wholeCompany || l !== 'Company').map((l) => <option key={l}>{l}</option>)}</Select>
            </Field>
            {draft.level !== 'Company' && <Field label="Product or unit" error={form.errorOf('unitId')}><Select value={draft.unitId} onChange={(e) => set({ unitId: e.target.value })}>{units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></Field>}
          </>
        )}
        <Field label="Commitment"><Select value={draft.priority} onChange={(e) => set({ priority: e.target.value as Goal['priority'] })}><option>Must achieve</option><option>Stretch</option></Select></Field>
        <Field label="Weight, 1 to 10" hint="How much it counts towards weighted progress." error={form.errorOf('weight')}><Input type="number" min={1} max={10} value={draft.weight} onChange={(e) => set({ weight: e.target.value })} /></Field>
        <Field label="Partly achieved from" hint="Share of the distance that still earns a partial result."><Select value={draft.threshold} onChange={(e) => set({ threshold: e.target.value })}>{Array.from(new Set(['0.5', '0.6', '0.7', '0.8', '0.9', draft.threshold])).sort().map((t) => <option key={t} value={t}>{percent(Number(t))}</option>)}</Select></Field>
        {goal && <Field label="Why is it changing?" wide hint="Kept in the goal's history with the old figures." error={form.errorOf('reason')}><TextArea value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} /></Field>}
      </div>
    </FormDialog>
  );
};

/* ------------------------------------------------------------------ result */

const ResultForm: React.FC<{ goal: Goal }> = ({ goal }) => {
  const { at } = useWorkspace();
  const form = useForm();
  const [actual, setActual] = useState(toText(goal.actual, goal.measure));
  const [proof, setProof] = useState('');
  const [comment, setComment] = useState(goal.comment);
  const save = async () => {
    const value = toNumber(actual, goal.measure);
    if (value === null && actual.trim() !== '') return form.refuse('Enter the latest result as a number.', 'actual');
    const saved = await form.submit(() =>
      call<GoalDetail>('POST', at(`/goals/${goal.id}/result`), { version: goal.version, actual: value, comment: comment.trim(), evidence: proof.trim() ? [...goal.evidence, proof.trim()] : goal.evidence })
    );
    if (saved) setProof('');
  };
  const value = toNumber(actual, goal.measure);
  const short = value !== null && (goal.direction === 'increase' ? value < goal.target : value > goal.target);
  return (
    <section>
      <Problem problem={form.problem} />
      <div className="ob-form">
        <Field label="Latest result" hint="Leave it empty to take the result away." error={form.errorOf('actual')}><Input inputMode="decimal" value={actual} onChange={(e) => setActual(e.target.value)} /></Field>
        <Field label="Proof" hint="A file name, link or report." error={form.errorOf('evidence')}><Input value={proof} onChange={(e) => setProof(e.target.value)} /></Field>
        <Field label="What explains it?" wide hint={short && !comment.trim() ? 'The target is not reached, so say what happened.' : undefined} error={form.errorOf('comment')}><TextArea value={comment} onChange={(e) => setComment(e.target.value)} /></Field>
        <div className="is-wide"><Button tone="ink" disabled={form.busy} onClick={() => void save()}>{form.busy ? 'Saving' : 'Save result'}</Button></div>
      </div>
    </section>
  );
};

const GoalDrawer: React.FC<{ id: string; onClose: () => void }> = ({ id, onClose }) => {
  const { at, me, can, personName } = useWorkspace();
  const { to } = useOrgPath();
  const { act, busy } = useAct();
  const [editing, setEditing] = useState(false);
  // Keeps the last goal on screen while the panel slides out.
  const [shown, setShown] = useState(id);
  useEffect(() => {
    if (id) setShown(id);
  }, [id]);
  const query = useApi<GoalDetail>(shown ? at(`/goals/${shown}`) : null);
  const goal = query.data;
  const page = useApi<GoalsPage>(goal ? at(`/goals?quarter=${goal.quarter}`) : null).data;
  const tasks = useApi<Task[]>(shown ? at(`/tasks?goal=${shown}&finishedDays=365`) : null).data ?? [];
  if (!shown) return null;
  if (!goal) return <Drawer open={Boolean(id)} onClose={onClose} title="Goal"><Waiting of={query} /></Drawer>;

  const frozen = page?.frozen ?? true;
  const mayManage = can('goals.manage') && (me.unitIds === 'all' || (goal.unitId !== null && me.unitIds.includes(goal.unitId)));
  const mayUpdate = page !== undefined && !frozen && (goal.ownerId === me.id || mayManage);
  const mayApprove = mayManage && !frozen && !goal.approvedAt && (goal.ownerId !== me.id || me.accessRole === 'owner');
  return (
    <>
      <Drawer
        open={Boolean(id)}
        onClose={onClose}
        title={goal.title}
        note={`${goal.level} goal for ${quarterLabel(goal.quarter)}`}
        footer={mayManage && !frozen && (
          <>
            <Button onClick={() => setEditing(true)}>Change goal</Button>
            {mayApprove && <Button tone="ink" icon={BadgeCheck} disabled={busy} onClick={() => void act(() => call('POST', at(`/goals/${goal.id}/approve`), { version: goal.version }))}>Approve figures</Button>}
          </>
        )}
      >
        <div className="ob-goal-hero">
          <Ring value={goal.progress} label="Distance covered" caption="of the way" />
          <div>
            <OutcomeBadge goal={goal} />
            <p><strong>{measureText(goal.actual, goal.measure)}</strong></p>
            <p className="ob-muted">From {measureText(goal.baseline, goal.measure)} to {measureText(goal.target, goal.measure)}</p>
          </div>
        </div>
        <Facts
          items={[
            ['Owner', personName(goal.ownerId)],
            ['Unit', goal.unitId ? <UnitTag key="u" id={goal.unitId} /> : 'The whole company'],
            ['Due', day(goal.deadline)],
            ['Commitment', goal.priority],
            ['Weight', goal.weight],
            ['Source', goal.source || 'Not given'],
            ['Figures', goal.approvedAt ? `Approved by ${personName(goal.approvedBy)}, ${day(goal.approvedAt)}` : 'Not approved yet'],
          ]}
        />
        {page?.frozen && <Notice>{quarterLabel(goal.quarter)} was frozen after its review, so this goal is read only.</Notice>}
        {mayUpdate ? <ResultForm key={`${goal.id}-${goal.version}`} goal={goal} /> : goal.comment && <p>{goal.comment}</p>}
        <section>
          <h3 className="ob-h3">Proof</h3>
          {goal.evidence.length ? <ul className="ob-links">{goal.evidence.map((e) => <li key={e}>{e}</li>)}</ul> : <p className="ob-muted">None attached yet.</p>}
        </section>
        {tasks.length > 0 && (
          <section>
            <h3 className="ob-h3">Work that moves it</h3>
            <ul className="ob-links">{tasks.map((t) => <li key={t.id}><Link className="ob-link" to={to(`work/tasks?open=${t.id}`)}>{t.title}</Link><Badge>{t.status}</Badge></li>)}</ul>
            <p className="ob-muted">Finished tasks do not finish the goal. Only its result does.</p>
          </section>
        )}
        {goal.changes.length > 0 && (
          <section>
            <h3 className="ob-h3">Earlier figures</h3>
            <ul className="ob-links">
              {goal.changes.map((c) => (
                <li key={c.at}>
                  <span>{day(c.at)}</span>
                  <span>
                    {c.before.target !== undefined && `Target was ${measureText(c.before.target, goal.measure)}. `}
                    {c.reason} <small className="ob-muted">{personName(c.by)}</small>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
        <details className="ob-details"><summary>History</summary><Timeline items={goal.history} format={dateTime} /></details>
      </Drawer>
      <GoalForm open={editing} onClose={() => setEditing(false)} goal={goal} />
    </>
  );
};

/* -------------------------------------------------------------------- page */

const Side: React.FC<{ label: string; score: Score }> = ({ label, score }) => (
  <div><dt>{label}</dt><dd>{percent(score.successRate)}<small>{score.achieved} of {score.committed}</small></dd></div>
);

const Goals: React.FC = () => {
  const { at, filters, setFilters, unit, can, person, personName, quarters } = useWorkspace();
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

  const page = useApi<GoalsPage>(at(`/goals?quarter=${filters.quarter}`));
  const goals = (page.data?.goals ?? []).filter((g) => filters.unitId === 'all' || !g.unitId || g.unitId === filters.unitId);
  const achieved = goals.filter((g) => g.outcome === 'achieved').length;
  const shown = goals.filter((g) => show === 'all' || (g.outcome === 'achieved') === (show === 'done'));
  const { all, mustAchieve, stretch } = page.data?.scores ?? {};
  const mayAdd = can('goals.manage') && page.data?.frozen === false;

  return (
    <Page
      title="Goals"
      lead={`What we promised for ${quarterLabel(filters.quarter)}, and how far along each promise is.`}
      aside={<><LinkButton to={to('work/review')}>Quarterly review</LinkButton>{mayAdd && <Button tone="ink" icon={Plus} onClick={() => setCreating(true)}>New goal</Button>}</>}
    >
      {page.data?.frozen && <Notice>{quarterLabel(filters.quarter)} is frozen. Its goals no longer change.</Notice>}
      <Waiting of={page}>
        {goals.length === 0 ? (
          <Empty icon={Target} title={`No goals for ${quarterLabel(filters.quarter)}`}>Pick another quarter in the filter at the top, or set the first goal.</Empty>
        ) : (
          <>
            {all && mustAchieve && stretch && (
              <Panel title={filters.unitId === 'all' ? undefined : 'The whole company'} note={filters.unitId === 'all' ? undefined : `The list below only shows ${unit(filters.unitId)?.name} and company goals`}>
                <div className="ob-score">
                  <Ring value={all.successRate ?? 0} size={148} label="Success rate" caption="success rate" />
                  <div className="ob-score-text">
                    <h2>{all.achieved} of {plural(all.committed, 'goal')} achieved</h2>
                    <p>Success rate counts only goals fully achieved, out of every goal we committed to. Missed and unmeasured goals stay in the count.</p>
                  </div>
                  <dl className="ob-score-side">
                    <Side label="Must achieve" score={mustAchieve} />
                    <Side label="Stretch" score={stretch} />
                    <div><dt>Weighted progress</dt><dd>{percent(all.weighted)}<small>gives part credit</small></dd></div>
                  </dl>
                </div>
              </Panel>
            )}
            <Segmented label="Show" value={show} onChange={setShow} options={[{ id: 'all', label: 'All', count: goals.length }, { id: 'open', label: 'Still open', count: goals.length - achieved }, { id: 'done', label: 'Achieved', count: achieved }]} />
            {(['Company', 'Product', 'Team'] as const).map((level) => {
              const own = shown.filter((g) => g.level === level);
              if (own.length === 0) return null;
              return (
                <Group key={level} label={level} count={own.length}>
                  <motion.div className="ob-goals" variants={stagger}>
                    {own.map((goal) => (
                      <motion.button key={goal.id} type="button" className="ob-goal" variants={rise} whileHover={{ y: -3 }} onClick={() => setOpen(goal.id)}>
                        <span className="ob-goal-top"><strong>{goal.title}</strong>{goal.priority === 'Stretch' && <small>Stretch</small>}</span>
                        <Meter value={goal.progress} label={goal.title} />
                        <span className="ob-goal-foot">
                          <Avatar name={personName(goal.ownerId)} photo={person(goal.ownerId)?.photo} size="sm" />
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
      </Waiting>
      <GoalDrawer id={open} onClose={() => setOpen('')} />
      <GoalForm open={creating} onClose={() => setCreating(false)} />
    </Page>
  );
};

export default Goals;
