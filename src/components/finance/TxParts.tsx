import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Paperclip, Plus, Trash2 } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import type { Channel, ID, Split, TenantData, Transaction } from '../../types/workspace';
import { approveTx, baseAmount, needsApproval, postTx, rejectTx, reverseTx, saveTx, submitTx } from '../../lib/actions';
import { invoiceState, postingProblems, splitTotal } from '../../lib/finance';
import { dateTime, day, localDate, money, moneyInput, parseMoney, plural, today } from '../../lib/format';
import { useOrgPath } from '../../lib/hooks';
import { Badge, Button, Facts, Field, Input, Notice, Segmented, Select, TextArea, Timeline } from '../ui/kit';
import { Drawer, Modal, ReasonDialog } from '../ui/overlay';

const LABEL: Record<Transaction['status'], string> = {
  draft: 'Draft', submitted: 'Submitted', approved: 'Approved', posted: 'Posted', reconciled: 'Reconciled', reversed: 'Reversed', rejected: 'Rejected',
};
export const TxBadge: React.FC<{ tx: Transaction }> = ({ tx }) => <Badge>{LABEL[tx.status]}</Badge>;

/** Money out carries a minus, and money in a plus, so colour is never the only cue. */
export const TxAmount: React.FC<{ tx: Transaction }> = ({ tx }) => {
  const sign = tx.kind === 'receipt' ? '+' : tx.kind === 'payment' ? '-' : '';
  return <span className={`ob-num ${tx.kind === 'receipt' ? 'ob-in' : ''}`}>{sign}{money(tx.amount, tx.currency)}</span>;
};

/** Accounts people may choose as the reason for a payment, grouped by kind. */
export const AccountOptions: React.FC<{ kind?: 'in' | 'out' | 'cost' }> = ({ kind }) => {
  const { view } = useWorkspace();
  const skip = new Set(['a-1100', 'a-2100', 'a-2300', 'a-3000']);
  const allowed = view.accounts.filter((a) => {
    if (a.isBank || skip.has(a.id)) return false;
    if (kind === 'cost') return a.type === 'direct_cost' || a.type === 'expense';
    if (kind === 'in') return a.type !== 'expense';
    return true;
  });
  const groups = Array.from(new Set(allowed.map((a) => a.group)));
  return <>{groups.map((g) => <optgroup key={g} label={g}>{allowed.filter((a) => a.group === g).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</optgroup>)}</>;
};

const CHANNELS: Channel[] = ['Bank transfer', 'Cash', 'Card', 'Paystack', 'Mobile money'];

interface SplitDraft { accountId: ID; unitId: ID; activityId: string; amount: string; note?: string }

export interface TxPreset extends Partial<Omit<Transaction, 'splits'>> { splits?: Split[] }

interface TxFormProps {
  open: boolean;
  onClose: () => void;
  /** An unfinished transaction to carry on with. */
  tx?: Transaction;
  preset?: TxPreset;
  title?: string;
  /** Changes that belong to the same step, such as marking a request as paid. */
  after?: (data: TenantData, id: ID) => TenantData;
}

/** Records money that has already moved. Nothing here sends or collects it. */
export const TxForm: React.FC<TxFormProps> = ({ open, onClose, tx, preset, title, after }) => {
  const { view, me, act, filters, paid } = useWorkspace();
  const banks = view.accounts.filter((a) => a.isBank);
  const unit = filters.unitId !== 'all' ? filters.unitId : view.units[0]?.id ?? '';
  const blank = (): Transaction => ({
    id: '', ref: '', kind: 'payment', status: 'draft', occurredAt: `${today()}T09:00:00Z`, postingDate: today(), amount: 0, currency: 'NGN', fxRate: 1, bankAccountId: banks[0]?.id ?? '',
    channel: 'Bank transfer', externalRef: '', counterparty: '', splits: [], allocations: [], evidence: [], memo: '', createdBy: me.id, history: [], ...preset,
  });
  const [draft, setDraft] = useState<Transaction>(blank);
  const [amount, setAmount] = useState('');
  const [rate, setRate] = useState('');
  const [splits, setSplits] = useState<SplitDraft[]>([]);
  const [towards, setTowards] = useState<Record<ID, string>>({});

  useEffect(() => {
    if (!open) return;
    const start = tx ?? blank();
    setDraft(start);
    setAmount(start.amount ? moneyInput(start.amount) : '');
    setRate(start.fxRate && start.fxRate !== 1 ? String(start.fxRate) : '');
    setTowards(Object.fromEntries(start.allocations.map((a) => [a.invoiceId, moneyInput(a.amount)])));
    setSplits(start.splits.length ? start.splits.map((s) => ({ accountId: s.accountId, unitId: s.unitId, activityId: s.activityId ?? '', amount: moneyInput(s.amount), note: s.note })) : start.allocations.length ? [] : [{ accountId: '', unitId: unit, activityId: '', amount: '' }]);
    // Filled once, when the form opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const set = (change: Partial<Transaction>) => setDraft((prev) => ({ ...prev, ...change }));
  const setSplit = (i: number, change: Partial<SplitDraft>) => setSplits(splits.map((s, k) => (k === i ? { ...s, ...change } : s)));
  const bank = banks.find((b) => b.id === draft.bankAccountId);
  const currency = bank?.currency ?? 'NGN';
  const foreign = currency !== view.org.baseCurrency;
  const total = parseMoney(amount) ?? 0;
  const transfer = draft.kind === 'transfer';
  const owed = draft.kind === 'receipt' && draft.customerId
    ? view.invoices.filter((i) => i.customerId === draft.customerId && i.currency === currency && (invoiceState(i, paid).outstanding > 0 || towards[i.id])).sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    : [];
  const allocations = owed.map((i) => ({ invoiceId: i.id, amount: parseMoney(towards[i.id] ?? '') ?? 0 })).filter((a) => a.amount > 0);
  const allocated = allocations.reduce((n, a) => n + a.amount, 0);
  // One category with no amount typed takes whatever is left, so the common case is one field.
  const alone = splits.length === 1 && splits[0].amount.trim() === '';
  const lines: Split[] = transfer ? [] : splits
    .map((s) => ({ accountId: s.accountId, unitId: s.unitId, activityId: s.activityId || undefined, note: s.note, amount: alone ? total - allocated : parseMoney(s.amount) ?? 0 }))
    .filter((s) => s.accountId && s.amount !== 0);
  const left = total - allocated - lines.reduce((n, s) => n + s.amount, 0);

  const ready: Transaction = {
    ...draft, amount: total, currency, fxRate: foreign ? Number(rate) || null : 1, splits: lines, allocations: transfer ? [] : allocations,
    counterparty: transfer ? 'Own accounts' : draft.counterparty, toAccountId: transfer ? draft.toAccountId : undefined,
  };
  const problems = postingProblems(ready, view);
  const second = needsApproval(ready, view);
  const save = (step: 'draft' | 'submit' | 'post') => {
    const said = step === 'draft' ? 'Draft saved' : step === 'submit' ? 'Sent for approval' : 'Posted to the ledger';
    if (act(step === 'draft' ? 'Saved a draft transaction' : 'Recorded a transaction', `${ready.counterparty}, ${money(total, currency)}`, saveTx(ready, step, after), said)) onClose();
  };
  const pickCustomer = (id: string) => {
    const customer = view.customers.find((c) => c.id === id);
    set({ customerId: id || undefined, counterparty: customer?.name ?? '' });
    setTowards({});
  };
  const activities = view.projects.filter((p) => p.kind !== 'Project');

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title ?? (tx ? `Edit ${tx.ref}` : 'Record a transaction')}
      note="For money that has already moved. Onboad does not send or collect payments."
      wide
      footer={
        <>
          <Button onClick={() => save('draft')}>Save draft</Button>
          {second ? <Button tone="ink" onClick={() => save('submit')}>Send for approval</Button> : <><Button onClick={() => save('submit')}>Send for approval</Button><Button tone="ink" onClick={() => save('post')}>Post now</Button></>}
        </>
      }
    >
      {!preset?.kind && <Segmented label="Direction" value={draft.kind} onChange={(kind) => set({ kind })} options={[{ id: 'payment', label: 'Money out' }, { id: 'receipt', label: 'Money in' }, { id: 'transfer', label: 'Between our accounts' }]} />}
      <div className="ob-form">
        <Field label={transfer ? 'From account' : 'Account'}><Select value={draft.bankAccountId} onChange={(e) => set({ bankAccountId: e.target.value })}>{banks.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field>
        {transfer ? (
          <Field label="To account"><Select value={draft.toAccountId ?? ''} onChange={(e) => set({ toAccountId: e.target.value })}><option value="">Choose an account</option>{banks.filter((b) => b.id !== draft.bankAccountId && b.currency === currency).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field>
        ) : draft.kind === 'receipt' ? (
          <Field label="From customer"><Select value={draft.customerId ?? ''} onChange={(e) => pickCustomer(e.target.value)}><option value="">Not a customer</option>{view.customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
        ) : (
          <Field label="Paid to"><Input value={draft.counterparty} onChange={(e) => set({ counterparty: e.target.value })} /></Field>
        )}
        {draft.kind === 'receipt' && !draft.customerId && <Field label="Received from" wide><Input value={draft.counterparty} onChange={(e) => set({ counterparty: e.target.value })} /></Field>}
        <Field label={`Amount in ${currency === 'NGN' ? 'naira' : 'dollars'}`}><Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" /></Field>
        <Field label="Date it moved"><Input type="date" max={today()} value={localDate(draft.occurredAt)} onChange={(e) => e.target.value && set({ occurredAt: `${e.target.value}T09:00:00Z`, postingDate: e.target.value })} /></Field>
        {foreign && <Field label="Naira for one dollar" hint={total && Number(rate) ? `${money(Math.round(total * Number(rate)))} in the books` : 'The rate on the day it moved'}><Input inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} /></Field>}
        {foreign && <Field label="Where the rate came from"><Input value={draft.fxSource ?? ''} onChange={(e) => set({ fxSource: e.target.value })} placeholder="Bank rate on the day" /></Field>}
        <Field label="How"><Select value={draft.channel} onChange={(e) => set({ channel: e.target.value as Channel })}>{CHANNELS.map((c) => <option key={c}>{c}</option>)}</Select></Field>
        <Field label="Bank reference" hint="Used to match it to the statement."><Input value={draft.externalRef} onChange={(e) => set({ externalRef: e.target.value })} /></Field>
        <Field label="What was it for?" wide><TextArea rows={2} value={draft.memo} onChange={(e) => set({ memo: e.target.value })} /></Field>
      </div>

      {owed.length > 0 && (
        <section>
          <h3 className="ob-h3">Put it towards invoices</h3>
          <ul className="ob-split-list">
            {owed.map((i) => {
              const s = invoiceState(i, paid);
              return (
                <li key={i.id}>
                  <span>{i.number}<small>{money(s.outstanding, i.currency)} owed, due {day(i.dueDate)}</small></span>
                  <Button size="sm" tone="quiet" onClick={() => { setTowards({ ...towards, [i.id]: moneyInput(Math.min(s.outstanding, Math.max(0, left + (parseMoney(towards[i.id] ?? '') ?? 0) + (alone ? total - allocated : 0)) || s.outstanding)) }); if (!total) setAmount(moneyInput(s.outstanding)); }}>Fill</Button>
                  <Input aria-label={`Amount towards ${i.number}`} inputMode="decimal" value={towards[i.id] ?? ''} onChange={(e) => setTowards({ ...towards, [i.id]: e.target.value })} placeholder="0.00" />
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {!transfer && (
        <section>
          <h3 className="ob-h3">{owed.length ? 'Anything else in this payment' : 'Categories'}</h3>
          <div className="ob-splits">
            {splits.map((s, i) => (
              <div key={i}>
                <Select aria-label="Category" value={s.accountId} onChange={(e) => setSplit(i, { accountId: e.target.value })}><option value="">Choose a category</option><AccountOptions kind={draft.kind === 'receipt' ? 'in' : 'out'} /></Select>
                <Select aria-label="Unit" value={s.unitId} onChange={(e) => setSplit(i, { unitId: e.target.value })}>{view.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select>
                <Select aria-label="Event or campaign" value={s.activityId} onChange={(e) => setSplit(i, { activityId: e.target.value })}><option value="">No event</option>{activities.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
                <Input aria-label="Category amount" inputMode="decimal" value={s.amount} onChange={(e) => setSplit(i, { amount: e.target.value })} placeholder={alone && total ? moneyInput(total - allocated) : '0.00'} />
                <Button tone="quiet" icon={Trash2} aria-label="Remove this category" onClick={() => setSplits(splits.filter((_, k) => k !== i))} />
              </div>
            ))}
            <Button size="sm" tone="quiet" icon={Plus} onClick={() => setSplits([...splits, { accountId: '', unitId: unit, activityId: '', amount: '' }])}>{splits.length ? 'Split across another category' : 'Add a category'}</Button>
          </div>
          {total > 0 && <p className={left === 0 ? 'ob-muted' : 'ob-problem'} role="status">{left === 0 ? 'Every naira has a category.' : left > 0 ? `${money(left, currency)} still needs a category.` : `${money(-left, currency)} too much is categorised.`}</p>}
        </section>
      )}

      <div className="ob-form">
        <Field label="Proof" hint="The name of the receipt or transfer slip." wide><Input value={draft.evidence.join(', ')} onChange={(e) => set({ evidence: e.target.value ? e.target.value.split(',').map((x) => x.trimStart()) : [] })} placeholder="transfer-slip.pdf" /></Field>
      </div>
      {second && total > 0 && <Notice>Above {money(view.org.approvalThreshold)}, so a second person approves it before it is posted.</Notice>}
      {total > 0 && problems.length > 0 && splitTotal(ready) === total && <Notice tone="warn">{problems.join(' ')}</Notice>}
    </Modal>
  );
};

export const TxDrawer: React.FC<{ id: string; onClose: () => void; onOpen: (id: string) => void }> = ({ id, onClose, onOpen }) => {
  const { view, me, can, act, ledger, personName, unit } = useWorkspace();
  const { to } = useOrgPath();
  const [editing, setEditing] = useState(false);
  const [asking, setAsking] = useState<'reverse' | 'reject' | null>(null);
  const tx = view.transactions.find((t) => t.id === id);
  if (!tx) return null;
  const account = (accountId?: ID) => view.accounts.find((a) => a.id === accountId)?.name ?? '';
  const lines = ledger.filter((l) => l.entryId === tx.id);
  const second = needsApproval(tx, view);
  const live = tx.status === 'posted' || tx.status === 'reconciled';
  const unfinished = tx.status === 'draft' || tx.status === 'rejected';
  const problems = unfinished || tx.status === 'approved' || tx.status === 'submitted' ? postingProblems(tx, view) : [];
  const other = view.transactions.find((t) => t.id === (tx.reversedBy ?? tx.reversalOf));
  const label = `${tx.ref}, ${tx.counterparty}`;

  return (
    <>
      <Drawer
        open={Boolean(id)}
        onClose={onClose}
        title={tx.counterparty}
        note={`${tx.ref}, ${tx.memo}`}
        footer={
          <>
            {can('finance.record') && unfinished && <Button onClick={() => setEditing(true)}>Edit</Button>}
            {can('finance.record') && unfinished && second && <Button tone="ink" onClick={() => act('Submitted a transaction', label, submitTx(tx.id), 'Sent for approval')}>Send for approval</Button>}
            {can('finance.approve') && tx.status === 'submitted' && <Button onClick={() => setAsking('reject')}>Send back</Button>}
            {can('finance.approve') && tx.status === 'submitted' && <Button tone="ink" onClick={() => act('Approved a transaction', label, approveTx(tx.id), 'Approved')}>Approve</Button>}
            {can('finance.record') && (tx.status === 'approved' || (!second && (unfinished || tx.status === 'submitted'))) && <Button tone={tx.status === 'submitted' ? 'glass' : 'ink'} onClick={() => act('Posted a transaction', label, postTx(tx.id), 'Posted to the ledger')}>Post</Button>}
            {can('finance.record') && live && tx.kind !== 'reversal' && <Button onClick={() => setAsking('reverse')}>Reverse</Button>}
          </>
        }
      >
        <div className="ob-amount-hero"><strong><TxAmount tx={tx} /></strong><TxBadge tx={tx} /></div>
        {tx.currency !== 'NGN' && <p className="ob-muted">{tx.fxRate ? `${money(baseAmount(tx))} at ${tx.fxRate} naira to the dollar. ${tx.fxSource ?? ''}` : 'No exchange rate yet, so it cannot be posted.'}</p>}
        {problems.length > 0 && <Notice tone="warn">{problems.join(' ')}</Notice>}
        {tx.reason && <Notice>{tx.status === 'rejected' ? 'Sent back: ' : 'Reason: '}{tx.reason}</Notice>}
        {other && <p><button type="button" className="ob-link" onClick={() => onOpen(other.id)}>{tx.reversedBy ? `Cancelled by ${other.ref}` : `Cancels ${other.ref}`}</button></p>}
        <Facts
          items={[
            ['Moved', dateTime(tx.occurredAt)], ['Posting date', day(tx.postingDate)],
            [tx.kind === 'transfer' ? 'From' : 'Account', account(tx.bankAccountId)], ...(tx.toAccountId ? [['To', account(tx.toAccountId)] as [string, React.ReactNode]] : []),
            ['How', tx.channel], ['Bank reference', tx.externalRef || 'None'], ['Recorded by', personName(tx.createdBy)], ['Approved by', tx.approvedBy ? personName(tx.approvedBy) : 'Not needed or not yet'],
            ...(tx.receiptNo ? [['Receipt', <Link key="r" className="ob-link" to={to(`finance/receipts/${tx.id}`)}>{tx.receiptNo}</Link>] as [string, React.ReactNode]] : []),
          ]}
        />
        {tx.splits.length + tx.allocations.length > 0 && (
          <section>
            <h3 className="ob-h3">What it was for</h3>
            <ul className="ob-links is-spread">
              {tx.allocations.map((a) => { const invoice = view.invoices.find((i) => i.id === a.invoiceId); return <li key={a.invoiceId}><Link className="ob-link" to={to(`finance/invoices/${a.invoiceId}`)}>{invoice?.number ?? 'Invoice'}</Link><span className="ob-num">{money(a.amount, tx.currency)}</span></li>; })}
              {tx.splits.map((s, i) => <li key={i}><span>{account(s.accountId)}<small>{[unit(s.unitId)?.name, view.projects.find((p) => p.id === s.activityId)?.name, s.note].filter(Boolean).join(', ')}</small></span><span className="ob-num">{money(s.amount, tx.currency)}</span></li>)}
            </ul>
          </section>
        )}
        {tx.evidence.length > 0 && <div className="ob-chips">{tx.evidence.map((e) => <span key={e} className="ob-pill"><Paperclip size={12} aria-hidden /> {e}</span>)}</div>}
        {lines.length > 0 && (
          <details className="ob-details">
            <summary>Ledger entry, {plural(lines.length, 'line')}</summary>
            <table className="ob-mini"><thead><tr><th>Account</th><th>Debit</th><th>Credit</th></tr></thead><tbody>{lines.map((l, i) => <tr key={i}><td>{account(l.accountId)}</td><td>{l.debit ? money(l.debit) : ''}</td><td>{l.credit ? money(l.credit) : ''}</td></tr>)}</tbody></table>
          </details>
        )}
        <details className="ob-details" open><summary>History</summary><Timeline items={tx.history} format={dateTime} /></details>
        {tx.status === 'submitted' && tx.createdBy === me.id && second && <p className="ob-muted">You recorded this, so someone else has to approve it.</p>}
      </Drawer>
      <TxForm open={editing} onClose={() => setEditing(false)} tx={tx} />
      <ReasonDialog
        open={asking !== null}
        onClose={() => setAsking(null)}
        title={asking === 'reverse' ? `Reverse ${tx.ref}?` : `Send ${tx.ref} back?`}
        note={asking === 'reverse' ? 'Posted money is never edited or deleted. This adds an equal and opposite entry, and both stay on record.' : `${personName(tx.createdBy)} will see your reason and can fix it.`}
        confirm={asking === 'reverse' ? 'Reverse' : 'Send back'}
        danger={asking === 'reverse'}
        onConfirm={(reason) => (asking === 'reverse' ? act('Reversed a transaction', label, reverseTx(tx.id, reason), 'Reversed. Both entries are kept') : act('Sent back a transaction', label, rejectTx(tx.id, reason), 'Sent back'))}
      />
    </>
  );
};
