import React, { useState } from 'react';
import { Banknote, Check, Plus, Repeat, X } from 'lucide-react';
import { ActionError, useWorkspace } from '../../../context/WorkspaceContext';
import type { ExpenseRequest, RecurringExpense } from '../../../types/workspace';
import { decideExpense, notify } from '../../../lib/actions';
import { addDays, day, daysBetween, localDate, money, moneyShort, parseMoney, patch, plural, today, uid } from '../../../lib/format';
import { useCreateFlag } from '../../../lib/hooks';
import { AccountOptions, TxForm } from '../../../components/finance/TxParts';
import { DataTable, type Column } from '../../../components/ui/DataTable';
import { Badge, Button, Empty, Field, Input, Notice, Page, PersonChip, Row, RowList, Segmented, Select, Stat, Stats, TextArea, UnitTag, useParam } from '../../../components/ui/kit';
import { Modal, ReasonDialog } from '../../../components/ui/overlay';

const LABEL = { requested: 'Requested', approved: 'Approved', rejected: 'Rejected', paid: 'Paid' } as const;
const EVERY = { Monthly: 1, Quarterly: 3, Yearly: 12 } as const;

const nextDate = (iso: string, cadence: RecurringExpense['cadence']) => {
  const at = Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7)) - 1 + EVERY[cadence];
  const month = `${Math.floor(at / 12)}-${String((at % 12) + 1).padStart(2, '0')}`;
  const last = new Date(Date.UTC(Math.floor(at / 12), (at % 12) + 1, 0)).getUTCDate();
  return `${month}-${String(Math.min(last, Number(iso.slice(8, 10)))).padStart(2, '0')}`;
};

const Expenses: React.FC = () => {
  const { view, me, can, act, inUnit, personName, budgetOf } = useWorkspace();
  const [tab, setTab] = useParam('tab', 'requests');
  const [creating, setCreating] = useCreateFlag();
  const [rejecting, setRejecting] = useState<ExpenseRequest | null>(null);
  const [paying, setPaying] = useState<ExpenseRequest | null>(null);
  const [due, setDue] = useState<RecurringExpense | null>(null);
  const blank = { title: '', vendor: '', amount: '', unitId: view.units[0]?.id ?? '', accountId: '', neededBy: addDays(today(), 7), reason: '' };
  const [draft, setDraft] = useState(blank);
  const requests = view.expenseRequests.filter((r) => inUnit(r.unitId));
  const waiting = requests.filter((r) => r.status === 'requested');
  const decide = can('budget.manage') || can('finance.approve');
  const recurring = view.recurring.filter((r) => inUnit(r.unitId)).sort((a, b) => a.nextDue.localeCompare(b.nextDue));
  const monthly = recurring.filter((r) => r.currency === 'NGN').reduce((n, r) => n + r.amount / EVERY[r.cadence], 0);
  const budgetLeft = (r: ExpenseRequest) => {
    const budget = view.budgets.find((b) => b.unitId === r.unitId && b.status === 'approved' && b.quarter === `${r.neededBy.slice(0, 4)}-Q${Math.ceil(Number(r.neededBy.slice(5, 7)) / 3)}`);
    return budget && budgetOf(budget).rows.find((x) => x.accountId === r.accountId)?.remaining;
  };

  const ask = () => {
    const ok = act('Asked for an expense', draft.title, (data, context) => {
      const amount = parseMoney(draft.amount);
      if (!draft.title.trim() || !draft.vendor.trim()) throw new ActionError('Say what you need and who you would buy it from.');
      if (!amount || amount <= 0) throw new ActionError('Enter the amount in naira.');
      if (!draft.accountId) throw new ActionError('Choose the category it belongs to.');
      if (draft.reason.trim().length < 5) throw new ActionError('Say why it is needed, so it can be decided quickly.');
      const request: ExpenseRequest = { ...draft, id: uid('er'), title: draft.title.trim(), vendor: draft.vendor.trim(), reason: draft.reason.trim(), amount, requestedBy: me.id, status: 'requested' };
      const next = { ...data, expenseRequests: [request, ...data.expenseRequests] };
      const lead = data.units.find((u) => u.id === draft.unitId)?.leadId;
      return notify(next, context, lead, `Expense request: ${request.title}`, `${me.name}, ${money(amount)}`, 'home/approvals');
    }, 'Request sent. You will be told when it is decided');
    if (!ok) return;
    setCreating(false);
    setDraft(blank);
  };

  const columns: Column<ExpenseRequest>[] = [
    { id: 'title', label: 'Request', cell: (r) => <span className="ob-cell-two">{r.title}<small>{r.reason}</small></span>, sort: (r) => r.title },
    { id: 'who', label: 'Asked by', cell: (r) => <PersonChip id={r.requestedBy} />, sort: (r) => personName(r.requestedBy) },
    { id: 'unit', label: 'Unit', cell: (r) => <UnitTag id={r.unitId} />, minor: true },
    { id: 'needed', label: 'Needed by', cell: (r) => day(r.neededBy), sort: (r) => r.neededBy },
    { id: 'status', label: 'Status', cell: (r) => <Badge>{LABEL[r.status]}</Badge>, sort: (r) => r.status },
    { id: 'amount', label: 'Amount', align: 'end', cell: (r) => { const left = r.status === 'requested' ? budgetLeft(r) : undefined; return <span className="ob-cell-two">{money(r.amount)}{left !== undefined && <small>{left >= r.amount ? 'Fits the budget' : `${moneyShort(r.amount - Math.max(0, left))} over budget`}</small>}</span>; }, sort: (r) => r.amount },
    {
      id: 'do', label: '', align: 'end',
      cell: (r) => r.status === 'requested' && decide && r.requestedBy !== me.id ? (
        <span className="ob-actions"><Button size="sm" tone="quiet" icon={X} aria-label={`Decline ${r.title}`} onClick={() => setRejecting(r)} /><Button size="sm" icon={Check} onClick={() => act('Approved an expense', r.title, decideExpense(r.id, true), 'Approved. It now counts against the budget')}>Approve</Button></span>
      ) : r.status === 'approved' && can('finance.record') ? <Button size="sm" onClick={() => setPaying(r)}>Record payment</Button> : null,
    },
  ];

  return (
    <Page title="Expense requests" lead="Ask before you spend. An approved request is set aside in the budget until it is paid." aside={<Button tone="ink" icon={Plus} onClick={() => setCreating(true)}>Ask for something</Button>}>
      {can('budget.view') && <Segmented label="Section" value={tab} onChange={setTab} options={[{ id: 'requests', label: 'Requests', count: waiting.length }, { id: 'recurring', label: 'Regular payments', count: recurring.length }]} />}
      {tab === 'recurring' && can('budget.view') ? (
        <>
          <Stats>
            <Stat label="Average each month" value={moneyShort(monthly)} note="Naira payments only" />
            <Stat label="Next payment" value={recurring[0] ? day(recurring[0].nextDue) : 'None'} note={recurring[0]?.vendor} />
            <Stat label="Decide this week" value={String(recurring.filter((r) => { const d = daysBetween(today(), r.cancelBy); return d >= 0 && d <= 7; }).length)} note="Last chance to cancel is within 7 days" />
          </Stats>
          <RowList label="Regular payments">
            {recurring.map((r) => {
              const left = daysBetween(today(), r.cancelBy);
              return <Row key={r.id} lead={<Repeat size={17} aria-hidden />} title={r.vendor} detail={`${r.cadence}, ${view.accounts.find((a) => a.id === r.accountId)?.name}, next on ${day(r.nextDue)}`} end={<><span className="ob-hide-small"><Badge tone={left >= 0 && left <= 7 ? 'warn' : 'neutral'}>{left < 0 ? 'Cancel date has passed' : `Cancel by ${day(r.cancelBy)}`}</Badge></span><strong className="ob-num">{money(r.amount, r.currency)}</strong>{can('finance.record') && <Button size="sm" onClick={() => setDue(r)}>Record payment</Button>}</>} />;
            })}
          </RowList>
          <Notice>Onboad reminds you about these. It never pays them for you.</Notice>
        </>
      ) : (
        <>
          <Stats>
            <Stat label="Waiting for a decision" value={String(waiting.length)} note={moneyShort(waiting.reduce((n, r) => n + r.amount, 0))} />
            <Stat label="Approved, not paid" value={moneyShort(requests.filter((r) => r.status === 'approved').reduce((n, r) => n + r.amount, 0))} note="Already set aside in budgets" />
            <Stat label="Paid" value={String(requests.filter((r) => r.status === 'paid').length)} note={plural(requests.length, 'request') + ' in total'} />
          </Stats>
          <DataTable label="Expense requests" rows={requests} columns={columns} rowId={(r) => r.id} initialSort={{ id: 'needed', desc: true }} empty={<Empty icon={Banknote} title="No requests yet" action={<Button icon={Plus} onClick={() => setCreating(true)}>Ask for something</Button>}>Need a tool, travel or equipment? Ask here first.</Empty>} />
        </>
      )}
      <Modal open={creating} onClose={() => setCreating(false)} title="Ask for something" footer={<><Button onClick={() => setCreating(false)}>Cancel</Button><Button tone="ink" onClick={ask}>Send request</Button></>}>
        <div className="ob-form">
          <Field label="What do you need?" wide><Input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></Field>
          <Field label="From whom?"><Input value={draft.vendor} onChange={(e) => setDraft({ ...draft, vendor: e.target.value })} /></Field>
          <Field label="Amount in naira"><Input inputMode="decimal" value={draft.amount} onChange={(e) => setDraft({ ...draft, amount: e.target.value })} /></Field>
          <Field label="Unit"><Select value={draft.unitId} onChange={(e) => setDraft({ ...draft, unitId: e.target.value })}>{view.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></Field>
          <Field label="Category"><Select value={draft.accountId} onChange={(e) => setDraft({ ...draft, accountId: e.target.value })}><option value="">Choose a category</option><AccountOptions kind="cost" /></Select></Field>
          <Field label="Needed by" wide><Input type="date" value={draft.neededBy} onChange={(e) => setDraft({ ...draft, neededBy: e.target.value })} /></Field>
          <Field label="Why is it needed?" wide><TextArea value={draft.reason} onChange={(e) => setDraft({ ...draft, reason: e.target.value })} /></Field>
        </div>
      </Modal>
      <ReasonDialog open={rejecting !== null} onClose={() => setRejecting(null)} title={`Decline ${rejecting?.title ?? ''}?`} note={`${personName(rejecting?.requestedBy)} will see your reason.`} confirm="Decline" onConfirm={(reason) => rejecting && act('Declined an expense', rejecting.title, decideExpense(rejecting.id, false, reason), 'Declined, with your reason')} />
      <TxForm
        key={paying?.id ?? 'request'}
        open={paying !== null}
        onClose={() => setPaying(null)}
        title={`Record payment for ${paying?.title ?? ''}`}
        preset={paying ? { kind: 'payment', amount: paying.amount, counterparty: paying.vendor, memo: paying.title, splits: [{ accountId: paying.accountId, unitId: paying.unitId, amount: paying.amount }] } : undefined}
        after={(data, id) => (paying ? { ...data, expenseRequests: patch(data.expenseRequests, paying.id, { status: 'paid', txId: id }) } : data)}
      />
      <TxForm
        key={due?.id ?? 'recurring'}
        open={due !== null}
        onClose={() => setDue(null)}
        title={`Record ${due?.vendor ?? ''} payment`}
        preset={due ? { kind: 'payment', amount: due.amount, counterparty: due.vendor, memo: `${due.cadence} payment`, bankAccountId: view.accounts.find((a) => a.isBank && a.currency === due.currency)?.id, splits: [{ accountId: due.accountId, unitId: due.unitId, amount: due.amount }] } : undefined}
        after={(data, id) => {
          const saved = data.transactions.find((t) => t.id === id);
          if (!due || !saved || saved.status === 'draft' || localDate(saved.occurredAt) > today()) return data;
          return { ...data, recurring: patch(data.recurring, due.id, { nextDue: nextDate(due.nextDue, due.cadence), cancelBy: nextDate(due.cancelBy, due.cadence) }) };
        }}
      />
    </Page>
  );
};

export default Expenses;
