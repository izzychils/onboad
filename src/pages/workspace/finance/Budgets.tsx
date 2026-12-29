import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { PieChart, Plus, Trash2 } from 'lucide-react';
import { useWorkspace } from '../../../context/WorkspaceContext';
import { call, query } from '../../../lib/api/client';
import { useApi } from '../../../lib/api/query';
import type { Budget, BudgetDetail, Project } from '../../../types/api';
import { dateTime, money, moneyInput, moneyShort, parseMoney, percent, plural, quarterLabel } from '../../../lib/format';
import { AccountOptions, useAccounts } from '../../../components/finance/accounts';
import { FormDialog, Waiting, useAct, useForm } from '../../../components/ui/forms';
import { Badge, Button, Empty, Field, Input, Meter, Notice, Page, Panel, Select, Stat, Stats, TextArea, Timeline, UnitTag, rise, stagger, useParam } from '../../../components/ui/kit';
import { Drawer } from '../../../components/ui/overlay';

/** A budget is for a quarter, 2026-Q4, or for a whole year, 2026. */
const periodLabel = (period: string) => (period.includes('Q') ? quarterLabel(period) : `All of ${period}`);
const usedOf = (b: { totals: Budget['totals'] }) => (b.totals.approved ? (b.totals.spent + b.totals.committed) / b.totals.approved : 0);

interface LineDraft { accountId: string; approved: string; reforecast: string }
const NEW_LINE: LineDraft = { accountId: '', approved: '', reforecast: '' };

const BudgetForm: React.FC<{ open: boolean; onClose: () => void; budget?: Budget; onSaved: (id: string) => void }> = ({ open, onClose, budget, onSaved }) => {
  const { at, me, units, members, filters, unitFilter } = useWorkspace();
  const { accounts } = useAccounts();
  const form = useForm();
  const projects = useApi<Project[]>(open && !budget ? at('/projects') : null).data ?? [];
  const blank = { name: '', unitId: unitFilter ?? units[0]?.id ?? '', projectId: '', period: filters.quarter as string, ownerId: me.id, fundingSource: '', reason: '' };
  const [draft, setDraft] = useState(blank);
  const [lines, setLines] = useState<LineDraft[]>([NEW_LINE]);
  useEffect(() => {
    if (!open) return;
    setDraft(budget ? { name: budget.name, unitId: budget.unitId, projectId: budget.projectId ?? '', period: budget.period, ownerId: budget.ownerId, fundingSource: budget.fundingSource, reason: '' } : blank);
    // A change that is still waiting is what people want to go on with.
    const from = budget?.waiting?.lines ?? budget?.lines;
    setLines(from?.length ? from.map((l) => ({ accountId: l.accountId, approved: moneyInput(l.approved), reforecast: l.reforecast ? moneyInput(l.reforecast) : '' })) : [NEW_LINE]);
    // Filled once, when the form opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const set = (change: Partial<typeof blank>) => setDraft((prev) => ({ ...prev, ...change }));
  const setLine = (i: number, change: Partial<LineDraft>) => setLines(lines.map((l, k) => (k === i ? { ...l, ...change } : l)));
  const live = budget !== undefined && budget.status !== 'draft';
  const total = lines.reduce((n, l) => n + (parseMoney(l.approved) ?? 0), 0);

  const save = async () => {
    const parsed = lines.filter((l) => l.accountId || l.approved).map((l) => ({ accountId: l.accountId, approved: parseMoney(l.approved) ?? 0, ...(l.reforecast.trim() ? { reforecast: parseMoney(l.reforecast) ?? 0 } : {}) }));
    if (!draft.name.trim()) return form.refuse('Give the budget a name.', 'name');
    if (!parsed.length || parsed.some((l) => !l.accountId || l.approved <= 0)) return form.refuse('Every line needs a category and an amount.', 'lines');
    if (new Set(parsed.map((l) => l.accountId)).size !== parsed.length) return form.refuse('Use each category once. Join the two lines into one.', 'lines');
    if (live && !draft.reason.trim()) return form.refuse('Say why the budget changes.', 'reason');
    const shared = { name: draft.name.trim(), ownerId: draft.ownerId, fundingSource: draft.fundingSource.trim(), lines: parsed };
    const saved = await form.submit(() =>
      budget
        ? call<BudgetDetail>('PUT', at(`/budgets/${budget.id}`), { version: budget.version, ...shared, ...(live ? { reason: draft.reason.trim() } : {}) })
        : call<BudgetDetail>('POST', at('/budgets'), { ...shared, unitId: draft.unitId, projectId: draft.projectId || null, period: draft.period })
    );
    if (!saved) return;
    onClose();
    onSaved(saved.id);
  };

  return (
    <FormDialog open={open} onClose={onClose} title={budget ? `Change ${budget.name}` : 'New budget'} note="Someone else approves it before it counts." wide form={form} save={budget ? 'Save the change' : 'Save budget'} onSave={() => void save()}>
      <div className="ob-form">
        <Field label="Name" error={form.errorOf('name')}><Input value={draft.name} maxLength={120} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="Unit" error={form.errorOf('unitId')}><Select value={draft.unitId} disabled={Boolean(budget)} onChange={(e) => set({ unitId: e.target.value, projectId: '' })}>{units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></Field>
        <Field label="For"><Select value={draft.period} disabled={Boolean(budget)} onChange={(e) => set({ period: e.target.value })}>{Array.from(new Set([draft.period, filters.quarter, filters.quarter.slice(0, 4)])).map((p) => <option key={p} value={p}>{periodLabel(p)}</option>)}</Select></Field>
        <Field label="Looked after by" error={form.errorOf('ownerId')}><Select value={draft.ownerId} onChange={(e) => set({ ownerId: e.target.value })}>{members.filter((m) => m.status === 'active' || m.id === draft.ownerId).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
        {!budget && <Field label="Project" hint="Only if it is for one project"><Select value={draft.projectId} onChange={(e) => set({ projectId: e.target.value })}><option value="">Not for one project</option>{projects.filter((p) => p.unitId === draft.unitId && p.status !== 'Done').map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>}
        <Field label="Where the money comes from"><Input value={draft.fundingSource} maxLength={120} onChange={(e) => set({ fundingSource: e.target.value })} placeholder="Operating account" /></Field>
      </div>
      <div className="ob-splits is-budget">
        {lines.map((l, i) => (
          <div key={i}>
            <Select aria-label="Category" value={l.accountId} onChange={(e) => setLine(i, { accountId: e.target.value })}><option value="">Choose a category</option><AccountOptions accounts={accounts} use="cost" keep={[l.accountId]} /></Select>
            <Input aria-label="Approved amount" inputMode="decimal" placeholder="Amount" value={l.approved} onChange={(e) => setLine(i, { approved: e.target.value })} />
            <Input aria-label="Latest estimate" inputMode="decimal" placeholder="Latest estimate" value={l.reforecast} onChange={(e) => setLine(i, { reforecast: e.target.value })} />
            <Button tone="quiet" icon={Trash2} aria-label="Remove line" onClick={() => setLines(lines.filter((_, k) => k !== i))} />
          </div>
        ))}
        <Button size="sm" tone="quiet" icon={Plus} onClick={() => setLines([...lines, NEW_LINE])}>Add a category</Button>
      </div>
      {form.errorOf('lines') && <p className="ob-problem" role="alert">{form.errorOf('lines')}</p>}
      <p className="ob-muted">{money(total)} together</p>
      {live && <Field label="Why does it change?" hint="The figures in force stay until someone else approves the new ones." error={form.errorOf('reason')}><TextArea value={draft.reason} maxLength={300} onChange={(e) => set({ reason: e.target.value })} /></Field>}
    </FormDialog>
  );
};

const STATUS = { draft: 'Draft', approved: 'Approved', 'change waiting': 'Change waiting' } as const;
const mood = (b: Budget): ['bad' | 'warn' | 'neutral' | 'good', string] => {
  if (b.status !== 'approved') return [b.status === 'draft' ? 'neutral' : 'warn', STATUS[b.status]];
  const used = usedOf(b);
  return used > 1 ? ['bad', 'Over budget'] : used > 0.85 ? ['warn', 'Nearly spent'] : ['good', 'On track'];
};

const BudgetDrawer: React.FC<{ id: string; onClose: () => void }> = ({ id, onClose }) => {
  const { at, me, can, personName } = useWorkspace();
  const { accountName } = useAccounts();
  const { act, busy } = useAct();
  const [editing, setEditing] = useState(false);
  const page = useApi<BudgetDetail>(id ? at(`/budgets/${id}`) : null);
  const b = page.data;
  const waiting = b?.waiting ?? null;
  const mine = b ? b.createdBy === me.id || waiting?.changedBy === me.id : false;
  const may = can('budget.manage') || can('finance.approve');
  const loss = (value: number) => <td className={value < 0 ? 'is-loss' : ''}>{money(value)}</td>;

  return (
    <>
      <Drawer
        open={Boolean(id)}
        onClose={onClose}
        title={b?.name ?? 'Budget'}
        note={b && `${periodLabel(b.period)}, looked after by ${personName(b.ownerId)}`}
        wide
        footer={b && (
          <>
            {can('budget.manage') && <Button onClick={() => setEditing(true)}>Change</Button>}
            {may && waiting && !mine && <Button tone="ink" disabled={busy} onClick={() => void act(() => call('POST', at(`/budgets/${b.id}/approve`), { version: b.version }))}>Approve {b.status === 'draft' ? 'budget' : 'the change'}</Button>}
          </>
        )}
      >
        <Waiting of={page}>
          {b && (
            <>
              {waiting && b.status === 'change waiting' && (
                <Panel title="A change is waiting" note={`${personName(waiting.changedBy)}: ${waiting.reason}`}>
                  <div className="ob-sheet-scroll">
                    <table className="ob-sheet">
                      <thead><tr><th scope="col">Category</th><th scope="col">In force</th><th scope="col">New</th><th scope="col">Difference</th></tr></thead>
                      <tbody>
                        {Array.from(new Set([...b.lines, ...waiting.lines].map((l) => l.accountId))).map((accountId) => {
                          const [now, next] = [b.lines.find((l) => l.accountId === accountId)?.approved ?? 0, waiting.lines.find((l) => l.accountId === accountId)?.approved ?? 0];
                          return <tr key={accountId}><th scope="row">{accountName(accountId)}</th><td>{money(now)}</td><td>{money(next)}</td><td>{next > now ? '+' : ''}{money(next - now)}</td></tr>;
                        })}
                        <tr className="is-total"><th scope="row">Total</th><td>{money(b.totals.approved)}</td><td>{money(waiting.lines.reduce((n, l) => n + l.approved, 0))}</td><td /></tr>
                      </tbody>
                    </table>
                  </div>
                </Panel>
              )}
              {waiting && mine && <Notice>You made or changed this budget, so someone else approves it.</Notice>}
              {b.status !== 'draft' && b.totals.left < 0 && <Notice tone="warn">This budget is over by {money(-b.totals.left)} once promised spending is counted.</Notice>}
              <div className="ob-sheet-scroll">
                <table className="ob-sheet">
                  <thead><tr><th scope="col">Category</th><th scope="col">Approved</th><th scope="col">Promised</th><th scope="col">Spent</th><th scope="col">Left</th><th scope="col">Latest estimate</th></tr></thead>
                  <tbody>
                    {b.lines.map((l) => <tr key={l.accountId}><th scope="row">{accountName(l.accountId)}<Meter value={l.approved ? (l.spent + l.committed) / l.approved : 0} label={accountName(l.accountId)} tone="auto" /></th><td>{money(l.approved)}{l.baseline !== null && l.baseline !== l.approved && <small>first {money(l.baseline)}</small>}</td><td>{money(l.committed)}</td><td>{money(l.spent)}</td>{loss(l.left)}<td>{l.reforecast === null ? <span className="ob-muted">Same</span> : money(l.reforecast)}</td></tr>)}
                    <tr className="is-total"><th scope="row">Total</th><td>{money(b.totals.approved)}</td><td>{money(b.totals.committed)}</td><td>{money(b.totals.spent)}</td>{loss(b.totals.left)}<td /></tr>
                  </tbody>
                </table>
              </div>
              <p className="ob-muted">{b.fundingSource && `Paid for by ${b.fundingSource}. `}Promised means an approved request, or a payment that waits to be approved or posted.</p>
              <Panel title="Versions">
                <ol className="ob-timeline">{[...b.versions].reverse().map((v) => <li key={v.number}><strong>Version {v.number}, {money(v.total)}</strong><span>{personName(v.changedBy)}, {dateTime(v.changedAt)}{v.reason && `. ${v.reason}`}. {v.approvedBy ? `Approved by ${personName(v.approvedBy)}` : 'Not approved yet'}</span></li>)}</ol>
              </Panel>
              <details className="ob-details"><summary>History</summary><Timeline items={b.history} format={dateTime} /></details>
            </>
          )}
        </Waiting>
      </Drawer>
      {b && <BudgetForm open={editing} onClose={() => setEditing(false)} budget={b} onSaved={() => undefined} />}
    </>
  );
};

const Budgets: React.FC = () => {
  const { at, can, filters, unitFilter } = useWorkspace();
  const [open, setOpen] = useParam('open');
  const [creating, setCreating] = useState(false);
  const page = useApi<Budget[]>(at(`/budgets${query({ period: filters.quarter, unit: unitFilter })}`), { keep: true });
  const budgets = page.data ?? [];
  // A draft is not agreed yet, so it is not part of what may be spent.
  const agreed = budgets.filter((b) => b.status !== 'draft');
  const sum = (key: keyof Budget['totals']) => agreed.reduce((n, b) => n + b.totals[key], 0);

  return (
    <Page title="Budgets" lead={`What each part of the company may spend in ${quarterLabel(filters.quarter)}, against what it has spent.`} aside={can('budget.manage') && <Button tone="ink" icon={Plus} onClick={() => setCreating(true)}>New budget</Button>}>
      <Waiting of={page}>
        {budgets.length === 0 ? <Empty icon={PieChart} title={`No budgets for ${quarterLabel(filters.quarter)}`}>Pick another quarter in the filter at the top.</Empty> : (
          <>
            <Stats>
              <Stat label="Approved" value={moneyShort(sum('approved'))} note={plural(agreed.length, 'budget')} />
              <Stat label="Spent" value={moneyShort(sum('spent'))} note={percent(sum('approved') ? sum('spent') / sum('approved') : null)} />
              <Stat label="Promised" value={moneyShort(sum('committed'))} note="Approved but not paid yet" />
              <Stat label="Left" value={moneyShort(sum('left'))} note={sum('left') < 0 ? 'Over budget' : 'after promises'} />
            </Stats>
            <motion.div className="ob-tiles" variants={stagger}>
              {budgets.map((b) => {
                const [tone, label] = mood(b);
                const part = (value: number) => (b.totals.approved ? Math.max(0, Math.min(100, (value / b.totals.approved) * 100)) : 0);
                return (
                  <motion.button key={b.id} type="button" className="ob-tile" variants={rise} whileHover={{ y: -4 }} onClick={() => setOpen(b.id)}>
                    <header><UnitTag id={b.unitId} /><Badge tone={tone}>{label}</Badge></header>
                    <h2>{b.name}</h2>
                    <div className="ob-budget-bar" role="img" aria-label={`${percent(usedOf(b))} used`}>
                      <motion.i initial={{ width: 0 }} animate={{ width: `${part(b.totals.spent)}%` }} transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }} />
                      <motion.i className="is-promised" initial={{ width: 0 }} animate={{ width: `${Math.min(100 - part(b.totals.spent), part(b.totals.committed))}%` }} transition={{ duration: 0.6, delay: 0.5 }} />
                    </div>
                    <p>{!b.period.includes('Q') && `${periodLabel(b.period)}. `}{money(b.totals.spent)} spent{b.totals.committed > 0 && `, ${money(b.totals.committed)} promised`}</p>
                    <footer><strong>{b.totals.left >= 0 ? `${money(b.totals.left)} left` : `${money(-b.totals.left)} over`}</strong><span>of {money(b.totals.approved)}</span></footer>
                  </motion.button>
                );
              })}
            </motion.div>
          </>
        )}
      </Waiting>
      <BudgetDrawer id={open} onClose={() => setOpen('')} />
      <BudgetForm open={creating} onClose={() => setCreating(false)} onSaved={setOpen} />
    </Page>
  );
};

export default Budgets;
