import React, { useContext, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Paperclip, Plus, Trash2 } from 'lucide-react';
import { ExampleContext } from '../../context/NamesContext';
import { useWorkspace } from '../../context/WorkspaceContext';
import { call, changed, query } from '../../lib/api/client';
import { useApi } from '../../lib/api/query';
import type { CurrencyCode, Customer, ID, Invoice, InvoicesPage, Project, Split, Transaction, TransactionDetail, TxStatus } from '../../types/api';
import { dateTime, day, localDate, money, moneyInput, parseMoney, plural, today } from '../../lib/format';
import { useFormKey, useOrgPath } from '../../lib/hooks';
import { FormDialog, Waiting, useAct, useForm } from '../ui/forms';
import { Badge, Button, Facts, Field, Input, Notice, Segmented, Select, TextArea, Timeline } from '../ui/kit';
import { Drawer, ReasonDialog } from '../ui/overlay';
import { AccountOptions, useAccounts } from './accounts';

const LABEL: Record<TxStatus, string> = {
  draft: 'Draft', submitted: 'Submitted', approved: 'Approved', posted: 'Posted', reconciled: 'Reconciled', reversed: 'Reversed', rejected: 'Sent back',
};
export const TxBadge: React.FC<{ tx: { status: TxStatus } }> = ({ tx }) => <Badge>{LABEL[tx.status]}</Badge>;

/** Money out carries a minus, and money in a plus, so colour is never the only cue. */
export const TxAmount: React.FC<{ tx: Pick<Transaction, 'kind' | 'amount' | 'currency'> }> = ({ tx }) => {
  const sign = tx.kind === 'receipt' ? '+' : tx.kind === 'payment' ? '-' : '';
  return <span className={`ob-num ${tx.kind === 'receipt' ? 'ob-in' : ''}`}>{sign}{money(tx.amount, tx.currency)}</span>;
};

const CURRENCY_NAME: Record<CurrencyCode, string> = { NGN: 'naira', USD: 'dollars', EUR: 'euros', GBP: 'pounds' };
const CHANNELS = ['Bank transfer', 'Cash', 'Card', 'Paystack', 'Mobile money'];
type Kind = 'receipt' | 'payment' | 'transfer';

interface SplitDraft { accountId: ID; unitId: ID; activityId: string; amount: string; note: string }

interface Draft {
  kind: Kind;
  occurredAt: string;
  postingDate: string;
  amount: string;
  rate: string;
  fxSource: string;
  bankAccountId: ID;
  toAccountId: ID;
  channel: string;
  externalRef: string;
  customerId: ID;
  counterparty: string;
  memo: string;
  evidence: string;
}

export interface TxPreset {
  kind?: Kind;
  amount?: number;
  occurredAt?: string;
  bankAccountId?: ID;
  externalRef?: string;
  customerId?: ID;
  counterparty?: string;
  memo?: string;
  splits?: Split[];
  allocations?: Array<{ invoiceId: ID; amount: number }>;
}

interface TxFormProps {
  open: boolean;
  onClose: () => void;
  /** A draft, or one that was sent back, to carry on with. */
  tx?: Transaction;
  preset?: TxPreset;
  title?: string;
  /** What the payment belongs to. The backend finishes all of it together. */
  forBankRow?: ID;
  forExpense?: ID;
  forRecurring?: ID;
  onSaved?: (tx: Transaction) => void;
}

/** Records money that has already moved. Nothing here sends or collects it. */
export const TxForm: React.FC<TxFormProps> = ({ open, ...props }) => {
  const example = useContext(ExampleContext);
  const [used, setUsed] = useState(open);
  useEffect(() => { if (open) setUsed(true); }, [open]);
  // Its lists are only fetched once somebody opens it.
  if (!used && !open) return null;
  return example ? <ExampleNote open={open} onClose={props.onClose} /> : <RealForm open={open} {...props} />;
};

const ExampleNote: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const form = useForm();
  return (
    <FormDialog open={open} onClose={onClose} title="This screen shows example data" form={form} save="Close" onSave={onClose}>
      <p>Its figures are not from your company, so nothing here can go into your books. Record real money under Transactions.</p>
    </FormDialog>
  );
};

const RealForm: React.FC<TxFormProps> = ({ open, onClose, tx, preset, title, forBankRow, forExpense, forRecurring, onSaved }) => {
  const { at, me, can, units, company, filters } = useWorkspace();
  const { accounts, banks, account, loading } = useAccounts();
  const form = useForm();
  const key = useFormKey(open);
  const unit = filters.unitId !== 'all' ? filters.unitId : units[0]?.id ?? '';
  const start = (): Draft => {
    const from = tx ?? preset ?? {};
    return {
      kind: (from.kind as Kind | undefined) ?? 'payment', occurredAt: from.occurredAt ?? '', postingDate: tx?.postingDate ?? '', amount: from.amount ? moneyInput(from.amount) : '', rate: tx?.fxRate && Number(tx.fxRate) !== 1 ? String(Number(tx.fxRate)) : '', fxSource: tx?.fxSource ?? '', bankAccountId: from.bankAccountId ?? '',
      toAccountId: tx?.toAccountId ?? '', channel: tx?.channel ?? 'Bank transfer', externalRef: from.externalRef ?? '', customerId: from.customerId ?? '', counterparty: from.counterparty ?? '', memo: from.memo ?? '', evidence: tx?.evidence.join(', ') ?? '',
    };
  };
  const [draft, setDraft] = useState<Draft>(start);
  const [splits, setSplits] = useState<SplitDraft[]>([]);
  const [towards, setTowards] = useState<Record<ID, string>>({});

  useEffect(() => {
    if (!open) return;
    const from = tx ?? preset;
    setDraft(start());
    setTowards(Object.fromEntries((from?.allocations ?? []).map((a) => [a.invoiceId, moneyInput(a.amount)])));
    setSplits(from?.splits?.length ? from.splits.map((s) => ({ accountId: s.accountId, unitId: s.unitId, activityId: s.activityId ?? '', amount: moneyInput(s.amount), note: s.note ?? '' })) : from?.allocations?.length ? [] : [{ accountId: '', unitId: unit, activityId: '', amount: '', note: '' }]);
    // Filled once, when the form opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const set = (change: Partial<Draft>) => setDraft((prev) => ({ ...prev, ...change }));
  const setSplit = (i: number, change: Partial<SplitDraft>) => setSplits(splits.map((s, k) => (k === i ? { ...s, ...change } : s)));
  const bankId = draft.bankAccountId || banks[0]?.id || '';
  const currency = account(bankId)?.currency ?? 'NGN';
  const foreign = currency !== company.baseCurrency;
  const total = parseMoney(draft.amount) ?? 0;
  const transfer = draft.kind === 'transfer';
  // Money out against an invoice gives a customer their money back.
  const refund = draft.kind === 'payment' && Object.keys(towards).length > 0;
  const moved = draft.occurredAt ? localDate(draft.occurredAt) : today();

  const customers = useApi<Customer[]>(open && can('customers.view') ? at('/customers') : null).data ?? [];
  const projects = useApi<Project[]>(open ? at('/projects') : null).data ?? [];
  const invoices = useApi<InvoicesPage>(open && draft.customerId && can('invoice.view') && (draft.kind === 'receipt' || refund) ? at(`/invoices${query({ customer: draft.customerId, limit: 200 })}`) : null).data?.invoices ?? [];
  const room = (i: Invoice) => (refund ? i.received : i.outstanding);
  const bills = invoices.filter((i) => i.currency === currency && (refund ? towards[i.id] !== undefined : i.outstanding > 0 || towards[i.id])).sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  const allocations = transfer ? [] : Object.entries(towards).map(([invoiceId, amount]) => ({ invoiceId, amount: parseMoney(amount) ?? 0 })).filter((a) => a.amount > 0);
  const allocated = allocations.reduce((n, a) => n + a.amount, 0);
  // One category with no amount typed takes whatever is left, so the common case is one field.
  const alone = splits.length === 1 && splits[0].amount.trim() === '';
  const lines = transfer ? [] : splits
    .map((s) => ({ accountId: s.accountId, unitId: s.unitId, activityId: s.activityId || null, note: s.note, amount: alone ? total - allocated : parseMoney(s.amount) ?? 0 }))
    .filter((s) => s.accountId && s.amount !== 0);
  const left = total - allocated - lines.reduce((n, s) => n + s.amount, 0);
  const inNaira = foreign ? Math.round(total * (Number(draft.rate) || 0)) : total;
  const second = company.approvalThreshold !== undefined && inNaira > company.approvalThreshold;

  const bodyOf = () => ({
    kind: draft.kind,
    occurredAt: draft.occurredAt || `${today()}T09:00:00Z`,
    postingDate: draft.postingDate || moved,
    amount: total,
    ...(foreign ? { ...(Number(draft.rate) ? { fxRate: Number(draft.rate) } : {}), fxSource: draft.fxSource.trim() } : {}),
    bankAccountId: bankId,
    ...(transfer ? { toAccountId: draft.toAccountId || null } : {}),
    channel: draft.channel,
    externalRef: draft.externalRef.trim(),
    customerId: draft.customerId || null,
    counterparty: transfer ? 'Own accounts' : draft.counterparty.trim(),
    splits: lines,
    allocations,
    memo: draft.memo.trim(),
    evidence: draft.evidence.split(',').map((x) => x.trim()).filter(Boolean),
  });

  const save = async (then: 'draft' | 'submit' | 'post') => {
    if (total <= 0) return form.refuse('Enter an amount above zero.', 'amount');
    if (!transfer && !draft.counterparty.trim()) return form.refuse('Say who paid you or who you paid.', 'counterparty');
    if (transfer && !draft.toAccountId) return form.refuse('Choose the account the money moved into.', 'toAccountId');
    if (moved > today()) return form.refuse('Record money after it has moved, not before.', 'occurredAt');
    if (then !== 'draft') {
      if (foreign && !Number(draft.rate)) return form.refuse(`Add the ${currency} exchange rate used on the day.`, 'fxRate');
      if (foreign && !draft.fxSource.trim()) return form.refuse('Say where the exchange rate came from.', 'fxSource');
      if (!transfer && left !== 0) return form.refuse(left > 0 ? `${money(left, currency)} still needs a category.` : `${money(-left, currency)} too much is categorised.`, 'splits');
    }
    const body = bodyOf();
    const saved = await form.submit(() => {
      if (tx) {
        const before = {
          kind: tx.kind, occurredAt: tx.occurredAt, postingDate: tx.postingDate, amount: tx.amount, fxRate: Number(tx.fxRate) || undefined, fxSource: tx.fxSource, bankAccountId: tx.bankAccountId, toAccountId: tx.toAccountId, channel: tx.channel, externalRef: tx.externalRef, customerId: tx.customerId, counterparty: tx.counterparty,
          splits: tx.splits, allocations: tx.allocations, memo: tx.memo, evidence: tx.evidence,
        };
        return call<Transaction>('PATCH', at(`/transactions/${tx.id}`), { version: tx.version, ...changed<object>(before, body), then });
      }
      return call<Transaction>(
        'POST',
        at('/transactions'),
        // A bank line can only be matched to something that is in the books.
        { ...body, then, ...(forBankRow && then === 'post' ? { forBankRow } : {}), ...(forExpense ? { forExpense } : {}), ...(forRecurring ? { forRecurring } : {}) },
        // Another button is another request, so it gets a key of its own.
        { 'Idempotency-Key': `${key}-${then}` }
      );
    });
    if (!saved) return;
    onSaved?.(saved);
    onClose();
  };

  const pickCustomer = (id: string) => {
    set({ customerId: id, counterparty: customers.find((c) => c.id === id)?.name ?? '' });
    setTowards({});
  };
  const fill = (i: Invoice) => {
    const others = allocated - (parseMoney(towards[i.id] ?? '') ?? 0);
    setTowards({ ...towards, [i.id]: moneyInput(total > others ? Math.min(room(i), total - others) : room(i)) });
    if (!total) set({ amount: moneyInput(room(i)) });
  };
  const activities = projects.filter((p) => p.status !== 'Done' || splits.some((s) => s.activityId === p.id));

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={title ?? (tx ? `Edit ${tx.ref}` : 'Record a transaction')}
      note="For money that has already moved. Onboad does not send or collect payments."
      wide
      form={form}
      save={second ? 'Send for approval' : 'Post now'}
      onSave={() => void save(second ? 'submit' : 'post')}
      extra={
        <>
          <Button disabled={form.busy} onClick={() => void save('draft')}>Save draft</Button>
          {!second && <Button disabled={form.busy} onClick={() => void save('submit')}>Send for approval</Button>}
        </>
      }
    >
      {!preset?.kind && !refund && <Segmented label="Direction" value={draft.kind} onChange={(kind) => set({ kind })} options={[{ id: 'payment', label: 'Money out' }, { id: 'receipt', label: 'Money in' }, ...(me.unitIds === 'all' ? [{ id: 'transfer' as const, label: 'Between our accounts' }] : [])]} />}
      <div className="ob-form">
        <Field label={transfer ? 'From account' : 'Account'} error={form.errorOf('bankAccountId')}><Select value={bankId} disabled={loading || Boolean(forBankRow)} onChange={(e) => set({ bankAccountId: e.target.value })}>{banks.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field>
        {transfer ? (
          <Field label="To account" error={form.errorOf('toAccountId')}><Select value={draft.toAccountId} onChange={(e) => set({ toAccountId: e.target.value })}><option value="">Choose an account</option>{banks.filter((b) => b.id !== bankId && b.currency === currency).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field>
        ) : draft.kind === 'receipt' && customers.length > 0 ? (
          <Field label="From customer" error={form.errorOf('customerId')}><Select value={draft.customerId} onChange={(e) => pickCustomer(e.target.value)}><option value="">Not a customer</option>{customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
        ) : (
          <Field label={draft.kind === 'receipt' ? 'Received from' : 'Paid to'} error={form.errorOf('counterparty')}><Input value={draft.counterparty} maxLength={120} onChange={(e) => set({ counterparty: e.target.value })} /></Field>
        )}
        {draft.kind === 'receipt' && customers.length > 0 && !draft.customerId && <Field label="Received from" wide error={form.errorOf('counterparty')}><Input value={draft.counterparty} maxLength={120} onChange={(e) => set({ counterparty: e.target.value })} /></Field>}
        <Field label={`Amount in ${CURRENCY_NAME[currency]}`} error={form.errorOf('amount')}><Input inputMode="decimal" value={draft.amount} onChange={(e) => set({ amount: e.target.value })} placeholder="0.00" /></Field>
        <Field label="Date it moved" error={form.errorOf('occurredAt')}><Input type="date" max={today()} value={moved} onChange={(e) => e.target.value && set({ occurredAt: `${e.target.value}T09:00:00Z`, postingDate: e.target.value })} /></Field>
        {foreign && <Field label={`Naira for one ${currency}`} error={form.errorOf('fxRate')} hint={total && Number(draft.rate) ? `${money(inNaira)} in the books` : 'The rate on the day it moved'}><Input inputMode="decimal" value={draft.rate} onChange={(e) => set({ rate: e.target.value.replace(/,/g, '') })} /></Field>}
        {foreign && <Field label="Where the rate came from" error={form.errorOf('fxSource')}><Input value={draft.fxSource} maxLength={120} onChange={(e) => set({ fxSource: e.target.value })} placeholder="CBN, or your bank" /></Field>}
        <Field label="How"><Select value={draft.channel} onChange={(e) => set({ channel: e.target.value })}>{CHANNELS.map((c) => <option key={c}>{c}</option>)}</Select></Field>
        <Field label="Bank reference" hint="Used to match it to the statement." error={form.errorOf('externalRef')}><Input value={draft.externalRef} maxLength={120} onChange={(e) => set({ externalRef: e.target.value })} /></Field>
        {(draft.postingDate && draft.postingDate !== moved) || form.errorOf('postingDate') ? <Field label="Counts in the books on" error={form.errorOf('postingDate')}><Input type="date" value={draft.postingDate || moved} onChange={(e) => set({ postingDate: e.target.value })} /></Field> : null}
        <Field label="What was it for?" wide><TextArea rows={2} maxLength={300} value={draft.memo} onChange={(e) => set({ memo: e.target.value })} /></Field>
      </div>

      {bills.length > 0 && (
        <section>
          <h3 className="ob-h3">{refund ? 'Give back what was paid for' : 'Put it towards invoices'}</h3>
          <ul className="ob-split-list">
            {bills.map((i) => (
              <li key={i.id}>
                <span>{i.number}<small>{refund ? `${money(i.received, i.currency)} received` : `${money(i.outstanding, i.currency)} owed, due ${day(i.dueDate)}`}</small></span>
                <Button size="sm" tone="quiet" onClick={() => fill(i)}>Fill</Button>
                <Input aria-label={`Amount towards ${i.number}`} inputMode="decimal" value={towards[i.id] ?? ''} onChange={(e) => setTowards({ ...towards, [i.id]: e.target.value })} placeholder="0.00" />
              </li>
            ))}
          </ul>
          {form.errorOf('allocations') && <p className="ob-problem" role="alert">{form.errorOf('allocations')}</p>}
        </section>
      )}

      {!transfer && (
        <section>
          <h3 className="ob-h3">{bills.length ? 'Anything else in this payment' : 'Categories'}</h3>
          <div className="ob-splits">
            {splits.map((s, i) => (
              <div key={i}>
                <Select aria-label="Category" value={s.accountId} onChange={(e) => setSplit(i, { accountId: e.target.value })}><option value="">Choose a category</option><AccountOptions accounts={accounts} use={draft.kind === 'receipt' ? 'in' : 'out'} keep={[s.accountId]} /></Select>
                <Select aria-label="Unit" value={s.unitId} onChange={(e) => setSplit(i, { unitId: e.target.value })}>{units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select>
                <Select aria-label="Project" value={s.activityId} onChange={(e) => setSplit(i, { activityId: e.target.value })}><option value="">No project</option>{activities.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
                <Input aria-label="Category amount" inputMode="decimal" value={s.amount} onChange={(e) => setSplit(i, { amount: e.target.value })} placeholder={alone && total ? moneyInput(total - allocated) : '0.00'} />
                <Button tone="quiet" icon={Trash2} aria-label="Remove this category" onClick={() => setSplits(splits.filter((_, k) => k !== i))} />
              </div>
            ))}
            <Button size="sm" tone="quiet" icon={Plus} onClick={() => setSplits([...splits, { accountId: '', unitId: unit, activityId: '', amount: '', note: '' }])}>{splits.length ? 'Split across another category' : 'Add a category'}</Button>
          </div>
          {total > 0 && <p className={left === 0 ? 'ob-muted' : 'ob-problem'} role="status">{left === 0 ? 'Every part has a category.' : left > 0 ? `${money(left, currency)} still needs a category.` : `${money(-left, currency)} too much is categorised.`}</p>}
          <p className="ob-muted">A part can be minus, such as a processor's fee taken off money in.</p>
        </section>
      )}

      <div className="ob-form">
        <Field label="Proof" hint="The name of the receipt or transfer slip. Separate with commas." wide><Input value={draft.evidence} onChange={(e) => set({ evidence: e.target.value })} placeholder="transfer-slip.pdf" /></Field>
      </div>
      {second && <Notice>Above {money(company.approvalThreshold ?? 0)}, so a second person approves it before it is posted.{forBankRow && ' Match it to the bank line after that.'}</Notice>}
    </FormDialog>
  );
};

/* ------------------------------------------------------- one transaction */

export const TxDrawer: React.FC<{ id: string; onClose: () => void; onOpen: (id: string) => void }> = ({ id, onClose, onOpen }) => {
  const { at, me, can, personName, unit } = useWorkspace();
  const { to } = useOrgPath();
  const { accountName } = useAccounts();
  const { act, busy } = useAct();
  const [editing, setEditing] = useState(false);
  const [asking, setAsking] = useState<'reverse' | 'reject' | null>(null);
  const page = useApi<TransactionDetail>(id ? at(`/transactions/${id}`) : null);
  const projects = useApi<Project[]>(id ? at('/projects') : null).data ?? [];
  const invoices = useApi<InvoicesPage>(page.data?.allocations.length && page.data.customerId && can('invoice.view') ? at(`/invoices${query({ customer: page.data.customerId, limit: 200 })}`) : null).data?.invoices ?? [];
  const tx = page.data;

  const step = (path: string, body: object = {}) => act(() => call<Transaction>('POST', at(`/transactions/${id}/${path}`), { version: tx?.version, ...body }));
  const record = can('finance.record');
  const live = tx?.status === 'posted' || tx?.status === 'reconciled';
  const unfinished = tx?.status === 'draft' || tx?.status === 'rejected';
  const mine = tx?.createdBy === me.id;
  const other = tx?.reversedBy ?? tx?.reversalOf ?? (typeof tx?.reversalWaiting === 'string' ? tx.reversalWaiting : null);

  return (
    <>
      <Drawer
        open={Boolean(id)}
        onClose={onClose}
        title={tx?.counterparty || (tx ? tx.ref : 'Transaction')}
        note={tx ? [tx.ref, tx.memo].filter(Boolean).join(', ') : undefined}
        footer={tx && (
          <>
            {record && unfinished && tx.kind !== 'reversal' && <Button onClick={() => setEditing(true)}>Edit</Button>}
            {record && unfinished && <Button tone={tx.needsApproval ? 'ink' : 'glass'} disabled={busy} onClick={() => void step('submit')}>Send for approval</Button>}
            {can('finance.approve') && (tx.status === 'submitted' || tx.status === 'approved') && <Button disabled={busy} onClick={() => setAsking('reject')}>Send back</Button>}
            {can('finance.approve') && tx.status === 'submitted' && !(mine && tx.needsApproval) && <Button tone="ink" disabled={busy} onClick={() => void step('approve')}>Approve</Button>}
            {record && (tx.status === 'approved' || (!tx.needsApproval && (unfinished || tx.status === 'submitted'))) && <Button tone={tx.status === 'submitted' ? 'glass' : 'ink'} disabled={busy} onClick={() => void step('post')}>Post</Button>}
            {record && live && tx.kind !== 'reversal' && !tx.reversalWaiting && <Button disabled={busy} onClick={() => setAsking('reverse')}>Reverse</Button>}
          </>
        )}
      >
        <Waiting of={page}>
          {tx && (
            <>
              <div className="ob-amount-hero"><strong><TxAmount tx={tx} /></strong><TxBadge tx={tx} /></div>
              {tx.currency !== 'NGN' && <p className="ob-muted">{tx.fxRate && tx.baseAmount !== null ? `${money(tx.baseAmount)} at ${Number(tx.fxRate)} naira for one ${tx.currency}. ${tx.fxSource}` : 'No exchange rate yet, so it cannot be posted.'}</p>}
              {tx.reason && <Notice tone={tx.status === 'rejected' ? 'warn' : undefined}>{tx.status === 'rejected' ? 'Sent back: ' : 'Reason: '}{tx.reason}</Notice>}
              {tx.problems.length > 0 && <Notice tone="warn">{tx.problems.length === 1 ? tx.problems[0] : <ul className="ob-list">{tx.problems.map((p) => <li key={p}>{p}</li>)}</ul>}</Notice>}
              {tx.reversalWaiting && <Notice>Someone asked to reverse this. It stays in the books until that is approved and posted.</Notice>}
              {other && <p><button type="button" className="ob-link" onClick={() => onOpen(other)}>{tx.reversedBy ? 'See the entry that cancelled this one' : tx.reversalOf ? 'See the transaction this cancels' : 'See the reversal that is waiting'}</button></p>}
              <Facts
                items={[
                  ['Moved', dateTime(tx.occurredAt)], ['In the books on', day(tx.postingDate)],
                  [tx.kind === 'transfer' ? 'From' : 'Account', accountName(tx.bankAccountId)], ...(tx.toAccountId ? [['To', accountName(tx.toAccountId)] as [string, React.ReactNode]] : []),
                  ['How', tx.channel], ['Bank reference', tx.externalRef || 'None'], ['Recorded by', personName(tx.createdBy)], ['Approved by', tx.approvedBy ? personName(tx.approvedBy) : 'Not needed or not yet'],
                  ...(tx.customerId && can('customers.view') ? [['Customer', <Link key="c" className="ob-link" to={to(`customers/${tx.customerId}`)}>{tx.counterparty}</Link>] as [string, React.ReactNode]] : []),
                  ...(tx.receiptNo ? [['Receipt', <Link key="r" className="ob-link" to={to(`finance/receipts/${tx.id}`)}>{tx.receiptNo}</Link>] as [string, React.ReactNode]] : []),
                ]}
              />
              {tx.splits.length + tx.allocations.length > 0 && (
                <section>
                  <h3 className="ob-h3">What it was for</h3>
                  <ul className="ob-links is-spread">
                    {tx.allocations.map((a) => <li key={a.invoiceId}><Link className="ob-link" to={to(`finance/invoices/${a.invoiceId}`)}>{invoices.find((i) => i.id === a.invoiceId)?.number ?? 'Invoice'}</Link><span className="ob-num">{money(a.amount, tx.currency)}</span></li>)}
                    {tx.splits.map((s, i) => <li key={i}><span>{accountName(s.accountId)}<small>{[unit(s.unitId)?.name, projects.find((p) => p.id === s.activityId)?.name, s.note].filter(Boolean).join(', ')}</small></span><span className="ob-num">{money(s.amount, tx.currency)}</span></li>)}
                  </ul>
                </section>
              )}
              {tx.evidence.length > 0 && <div className="ob-chips">{tx.evidence.map((e) => <span key={e} className="ob-pill"><Paperclip size={12} aria-hidden /> {e}</span>)}</div>}
              {tx.entry.length > 0 && (
                <details className="ob-details">
                  <summary>Ledger entry, {plural(tx.entry.length, 'line')}</summary>
                  <table className="ob-mini"><thead><tr><th>Account</th><th>Debit</th><th>Credit</th></tr></thead><tbody>{tx.entry.map((l, i) => <tr key={i}><td>{accountName(l.accountId)}</td><td>{l.debit ? money(l.debit) : ''}</td><td>{l.credit ? money(l.credit) : ''}</td></tr>)}</tbody></table>
                </details>
              )}
              <details className="ob-details" open><summary>History</summary><Timeline items={tx.history.map((h) => ({ ...h, by: h.by ?? '' }))} format={dateTime} /></details>
              {tx.status === 'submitted' && mine && tx.needsApproval && <p className="ob-muted">You recorded this, so someone else has to approve it.</p>}
            </>
          )}
        </Waiting>
      </Drawer>
      {tx && <TxForm open={editing} onClose={() => setEditing(false)} tx={tx} />}
      <ReasonDialog
        open={asking !== null}
        onClose={() => setAsking(null)}
        title={asking === 'reverse' ? `Reverse ${tx?.ref ?? ''}?` : `Send ${tx?.ref ?? ''} back?`}
        note={asking === 'reverse' ? 'Posted money is never edited or deleted. This adds an equal and opposite entry, and both stay on record. Above the approval limit, a second person says yes first.' : `${personName(tx?.createdBy)} will see your reason and can fix it.`}
        confirm={asking === 'reverse' ? 'Reverse' : 'Send back'}
        danger={asking === 'reverse'}
        onConfirm={(reason) => void step(asking === 'reverse' ? 'reverse' : 'reject', { reason })}
      />
    </>
  );
};
