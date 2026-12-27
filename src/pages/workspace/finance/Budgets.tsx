import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { PieChart, Plus, Trash2 } from 'lucide-react';
import { ActionError, useWorkspace } from '../../../context/WorkspaceContext';
import type { Budget } from '../../../types/workspace';
import { dateTime, money, moneyInput, moneyShort, parseMoney, patch, percent, plural, quarterLabel, uid } from '../../../lib/format';
import { AccountOptions } from '../../../components/finance/TxParts';
import { Badge, Button, Empty, Field, Input, Meter, Notice, Page, Panel, Select, Stat, Stats, TextArea, Timeline, UnitTag, rise, stagger, useParam } from '../../../components/ui/kit';
import { Drawer, Modal } from '../../../components/ui/overlay';

interface LineDraft { accountId: string; approved: string; reforecast: string }

const BudgetForm: React.FC<{ budget: Budget | null; onClose: () => void }> = ({ budget, onClose }) => {
  const { view, act } = useWorkspace();
  const [draft, setDraft] = useState<Budget | null>(budget);
  const [lines, setLines] = useState<LineDraft[]>([]);
  const [reason, setReason] = useState('');
  useEffect(() => {
    if (!budget) return;
    setDraft(budget);
    setLines(budget.lines.map((l) => ({ accountId: l.accountId, approved: moneyInput(l.approved), reforecast: l.reforecast ? moneyInput(l.reforecast) : '' })));
    setReason('');
  }, [budget]);
  if (!draft) return null;
  const set = (change: Partial<Budget>) => setDraft({ ...draft, ...change });
  const setLine = (i: number, change: Partial<LineDraft>) => setLines(lines.map((l, k) => (k === i ? { ...l, ...change } : l)));
  const isNew = !draft.id;
  const live = draft.status === 'approved' && !isNew;
  const save = (approve: boolean) => {
    const ok = act(isNew ? 'Created a budget' : approve && !live ? 'Approved a budget' : 'Changed a budget', draft.name, (data, context) => {
      if (!context.can('budget.manage')) throw new ActionError('Your role cannot change budgets.');
      if (!draft.name.trim()) throw new ActionError('Give the budget a name.');
      const parsed = lines.filter((l) => l.accountId).map((l) => ({ accountId: l.accountId, approved: parseMoney(l.approved) ?? 0, reforecast: l.reforecast ? parseMoney(l.reforecast) ?? undefined : undefined }));
      if (!parsed.length || parsed.some((l) => l.approved <= 0)) throw new ActionError('Every line needs a category and an amount.');
      if (new Set(parsed.map((l) => l.accountId)).size !== parsed.length) throw new ActionError('Two lines use the same category. Join them into one.');
      if (live && reason.trim().length < 3) throw new ActionError('Say why an approved budget is changing.');
      const text = isNew ? 'Draft started' : live ? `Version ${draft.version + 1}: ${reason.trim()}` : approve ? 'Baseline approved' : 'Draft edited';
      const saved: Budget = { ...draft, id: draft.id || uid('b'), name: draft.name.trim(), lines: parsed, status: approve || live ? 'approved' : 'draft', version: live ? draft.version + 1 : draft.version, history: [...draft.history, { at: context.now, by: context.me.id, text }] };
      return { ...data, budgets: isNew ? [...data.budgets, saved] : patch(data.budgets, draft.id, saved) };
    }, live ? `Saved as version ${draft.version + 1}` : approve ? 'Budget approved' : 'Draft saved');
    if (ok) onClose();
  };
  return (
    <Modal open={budget !== null} onClose={onClose} title={isNew ? 'New budget' : `Edit ${budget?.name ?? ''}`} note={quarterLabel(draft.quarter)} wide footer={<>{!live && <Button onClick={() => save(false)}>Save draft</Button>}<Button tone="ink" onClick={() => save(true)}>{live ? 'Save new version' : 'Approve budget'}</Button></>}>
      <div className="ob-form">
        <Field label="Name"><Input value={draft.name} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="Unit"><Select value={draft.unitId} disabled={!isNew} onChange={(e) => set({ unitId: e.target.value })}>{view.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></Field>
        <Field label="Owner"><Select value={draft.ownerId} onChange={(e) => set({ ownerId: e.target.value })}>{view.members.filter((m) => m.status === 'active').map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
        <Field label="Paid for by"><Input value={draft.fundingSource} onChange={(e) => set({ fundingSource: e.target.value })} /></Field>
      </div>
      <div className="ob-splits is-budget">
        {lines.map((l, i) => (
          <div key={i}>
            <Select aria-label="Category" value={l.accountId} onChange={(e) => setLine(i, { accountId: e.target.value })}><option value="">Choose a category</option><AccountOptions kind="cost" /></Select>
            <Input aria-label="Approved amount" inputMode="decimal" placeholder="Approved" value={l.approved} onChange={(e) => setLine(i, { approved: e.target.value })} />
            <Input aria-label="Latest estimate" inputMode="decimal" placeholder="Latest estimate" value={l.reforecast} onChange={(e) => setLine(i, { reforecast: e.target.value })} />
            <Button tone="quiet" icon={Trash2} aria-label="Remove line" onClick={() => setLines(lines.filter((_, k) => k !== i))} />
          </div>
        ))}
        <Button size="sm" tone="quiet" icon={Plus} onClick={() => setLines([...lines, { accountId: '', approved: '', reforecast: '' }])}>Add a category</Button>
      </div>
      {live && <Field label="Why is it changing?" hint="The earlier version stays in the history."><TextArea value={reason} onChange={(e) => setReason(e.target.value)} /></Field>}
    </Modal>
  );
};

const Budgets: React.FC = () => {
  const { view, me, can, inUnit, filters, budgetOf, personName } = useWorkspace();
  const [open, setOpen] = useParam('open');
  const [editing, setEditing] = useState<Budget | null>(null);
  const budgets = view.budgets.filter((b) => b.quarter === filters.quarter && inUnit(b.unitId));
  const all = budgets.map((b) => ({ b, p: budgetOf(b) }));
  const sum = (key: 'approved' | 'actual' | 'committed' | 'remaining') => all.reduce((n, { p }) => n + p.total[key], 0);
  const picked = view.budgets.find((b) => b.id === open);
  const detail = picked && budgetOf(picked);
  const name = (id: string) => view.accounts.find((a) => a.id === id)?.name ?? '';
  const start = (): Budget => ({ id: '', name: '', unitId: filters.unitId !== 'all' ? filters.unitId : view.units[0]?.id ?? '', quarter: filters.quarter, ownerId: me.id, fundingSource: 'Operating income', status: 'draft', version: 1, lines: [{ accountId: '', approved: 0 }], history: [] });

  return (
    <Page title="Budgets" lead={`What each part of the company may spend in ${quarterLabel(filters.quarter)}, against what it has spent.`} aside={can('budget.manage') && <Button tone="ink" icon={Plus} onClick={() => setEditing(start())}>New budget</Button>}>
      {all.length === 0 ? <Empty icon={PieChart} title={`No budgets for ${quarterLabel(filters.quarter)}`}>Pick another quarter in the filter at the top.</Empty> : (
        <>
          <Stats>
            <Stat label="Approved" value={moneyShort(sum('approved'))} note={plural(all.length, 'budget')} />
            <Stat label="Spent" value={moneyShort(sum('actual'))} note={percent(sum('approved') ? sum('actual') / sum('approved') : null)} />
            <Stat label="Promised" value={moneyShort(sum('committed'))} note="Approved but not paid yet" />
            <Stat label="Left" value={moneyShort(sum('remaining'))} note={sum('remaining') < 0 ? 'Over budget' : 'after promises'} />
          </Stats>
          <motion.div className="ob-tiles" variants={stagger}>
            {all.map(({ b, p }) => (
              <motion.button key={b.id} type="button" className="ob-tile" variants={rise} whileHover={{ y: -4 }} onClick={() => setOpen(b.id)}>
                <header><UnitTag id={b.unitId} /><Badge tone={p.used > 1 ? 'bad' : p.used > 0.85 ? 'warn' : b.status === 'draft' ? 'neutral' : 'good'}>{b.status === 'draft' ? 'Draft' : p.used > 1 ? 'Over budget' : p.used > 0.85 ? 'Nearly spent' : 'On track'}</Badge></header>
                <h2>{b.name}</h2>
                <div className="ob-budget-bar" role="img" aria-label={`${percent(p.used)} used`}>
                  <motion.i initial={{ width: 0 }} animate={{ width: `${Math.min(100, (p.total.actual / p.total.approved) * 100)}%` }} transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }} />
                  <motion.i className="is-promised" initial={{ width: 0 }} animate={{ width: `${Math.max(0, Math.min(100 - Math.min(100, (p.total.actual / p.total.approved) * 100), (p.total.committed / p.total.approved) * 100))}%` }} transition={{ duration: 0.6, delay: 0.5 }} />
                </div>
                <p>{money(p.total.actual)} spent{p.total.committed > 0 && `, ${money(p.total.committed)} promised`}</p>
                <footer><strong>{p.total.remaining >= 0 ? `${money(p.total.remaining)} left` : `${money(-p.total.remaining)} over`}</strong><span>of {money(p.total.approved)}</span></footer>
              </motion.button>
            ))}
          </motion.div>
        </>
      )}
      {picked && detail && (
        <Drawer open onClose={() => setOpen('')} title={picked.name} note={`${quarterLabel(picked.quarter)}, version ${picked.version}, owned by ${personName(picked.ownerId)}`} wide footer={can('budget.manage') && <Button tone="ink" onClick={() => setEditing(picked)}>{picked.status === 'draft' ? 'Edit or approve' : 'Change budget'}</Button>}>
          {detail.total.remaining < 0 && <Notice tone="warn">This budget is over by {money(-detail.total.remaining)} once promised spending is counted.</Notice>}
          <div className="ob-sheet-scroll">
            <table className="ob-sheet">
              <thead><tr><th scope="col">Category</th><th scope="col">Approved</th><th scope="col">Promised</th><th scope="col">Spent</th><th scope="col">Left</th><th scope="col">Latest estimate</th></tr></thead>
              <tbody>
                {detail.rows.map((r) => <tr key={r.accountId}><th scope="row">{name(r.accountId)}<Meter value={r.approved ? (r.actual + r.committed) / r.approved : 0} label={name(r.accountId)} tone="auto" /></th><td>{money(r.approved)}</td><td>{money(r.committed)}</td><td>{money(r.actual)}</td><td className={r.remaining < 0 ? 'is-loss' : ''}>{money(r.remaining)}</td><td>{r.reforecast ? money(r.reforecast) : <span className="ob-muted">Same</span>}</td></tr>)}
                <tr className="is-total"><th scope="row">Total</th><td>{money(detail.total.approved)}</td><td>{money(detail.total.committed)}</td><td>{money(detail.total.actual)}</td><td className={detail.total.remaining < 0 ? 'is-loss' : ''}>{money(detail.total.remaining)}</td><td /></tr>
              </tbody>
            </table>
          </div>
          <p className="ob-muted">Paid for by {picked.fundingSource.toLowerCase()}. Promised means an approved request, or a payment waiting to be posted.</p>
          <Panel title="Versions"><Timeline items={picked.history} format={dateTime} /></Panel>
        </Drawer>
      )}
      <BudgetForm budget={editing} onClose={() => setEditing(null)} />
    </Page>
  );
};

export default Budgets;
