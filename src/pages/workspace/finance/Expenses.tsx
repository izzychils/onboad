import React, { useEffect, useState } from 'react';
import { Banknote, Check, Plus, Repeat, X } from 'lucide-react';
import { useWorkspace } from '../../../context/WorkspaceContext';
import { call, changed } from '../../../lib/api/client';
import { useApi } from '../../../lib/api/query';
import type { CurrencyCode, ExpenseDetail, ExpenseRequest, Project, RecurringPage, RecurringPayment } from '../../../types/api';
import { addDays, dateTime, day, daysBetween, money, moneyInput, moneyShort, parseMoney, plural, today } from '../../../lib/format';
import { useCreateFlag, useOrgPath } from '../../../lib/hooks';
import { AccountOptions, useAccounts } from '../../../components/finance/accounts';
import { TxForm } from '../../../components/finance/TxParts';
import { DataTable, type Column } from '../../../components/ui/DataTable';
import { FormDialog, Waiting, useAct, useForm } from '../../../components/ui/forms';
import { Badge, Button, Empty, Facts, Field, Input, LinkButton, Notice, Page, PersonChip, Row, RowList, Segmented, Select, Stat, Stats, TextArea, Timeline, UnitTag, useParam } from '../../../components/ui/kit';
import { Drawer, ReasonDialog } from '../../../components/ui/overlay';

const LABEL = { requested: 'Requested', approved: 'Approved, payment waiting', rejected: 'Declined', paid: 'Paid' } as const;
const TONE = { requested: 'warn', approved: 'good', rejected: 'bad', paid: 'neutral' } as const;
const StatusBadge: React.FC<{ of: ExpenseRequest }> = ({ of }) => <Badge tone={TONE[of.status]}>{LABEL[of.status]}</Badge>;

const fits = (r: ExpenseRequest) => (r.fitsBudget === null ? null : r.fitsBudget ? 'Fits the budget' : `${moneyShort(r.amount - Math.max(0, r.budgetLeft ?? 0))} over budget`);

/* ----------------------------------------------------------------- asking */

const AskForm: React.FC<{ open: boolean; onClose: () => void; onSaved: (id: string) => void }> = ({ open, onClose, onSaved }) => {
  const { at, units, unitFilter } = useWorkspace();
  const { accounts, hidden } = useAccounts();
  const form = useForm();
  const projects = useApi<Project[]>(open ? at('/projects') : null).data ?? [];
  const blank = { title: '', vendor: '', amount: '', unitId: unitFilter ?? units[0]?.id ?? '', accountId: '', projectId: '', neededBy: addDays(today(), 7), reason: '' };
  const [draft, setDraft] = useState(blank);
  useEffect(() => {
    if (open) setDraft(blank);
    // Filled once, when the form opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const set = (change: Partial<typeof blank>) => setDraft((prev) => ({ ...prev, ...change }));
  const save = async () => {
    const amount = parseMoney(draft.amount) ?? 0;
    if (!draft.title.trim()) return form.refuse('Say what you need.', 'title');
    if (!draft.vendor.trim()) return form.refuse('Say who you would buy it from.', 'vendor');
    if (amount <= 0) return form.refuse('Enter the amount in naira.', 'amount');
    if (!draft.accountId) return form.refuse('Choose the category it belongs to.', 'accountId');
    if (draft.reason.trim().length < 5) return form.refuse('Say why it is needed, so it can be decided quickly.', 'reason');
    const sent = await form.submit(() => call<ExpenseDetail>('POST', at('/expense-requests'), { title: draft.title.trim(), vendor: draft.vendor.trim(), amount, unitId: draft.unitId, accountId: draft.accountId, projectId: draft.projectId || null, neededBy: draft.neededBy, reason: draft.reason.trim() }));
    if (!sent) return;
    onClose();
    onSaved(sent.id);
  };
  return (
    <FormDialog open={open} onClose={onClose} title="Ask for something" note="Ask before you spend. Someone else decides." form={form} save="Send request" disabled={hidden} onSave={() => void save()}>
      {hidden && <Notice tone="warn">Your role cannot open the list of categories yet, and a request needs one. Ask someone in finance to send it for you.</Notice>}
      <div className="ob-form">
        <Field label="What do you need?" wide error={form.errorOf('title')}><Input value={draft.title} maxLength={120} onChange={(e) => set({ title: e.target.value })} /></Field>
        <Field label="From whom?" error={form.errorOf('vendor')}><Input value={draft.vendor} maxLength={120} onChange={(e) => set({ vendor: e.target.value })} /></Field>
        <Field label="Amount in naira" error={form.errorOf('amount')}><Input inputMode="decimal" value={draft.amount} onChange={(e) => set({ amount: e.target.value })} /></Field>
        <Field label="Unit" error={form.errorOf('unitId')}><Select value={draft.unitId} onChange={(e) => set({ unitId: e.target.value, projectId: '' })}>{units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></Field>
        <Field label="Category" error={form.errorOf('accountId')}><Select value={draft.accountId} onChange={(e) => set({ accountId: e.target.value })}><option value="">Choose a category</option><AccountOptions accounts={accounts} use="cost" /></Select></Field>
        <Field label="Project"><Select value={draft.projectId} onChange={(e) => set({ projectId: e.target.value })}><option value="">Not for a project</option>{projects.filter((p) => p.unitId === draft.unitId && p.status !== 'Done').map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
        <Field label="Needed by" error={form.errorOf('neededBy')}><Input type="date" value={draft.neededBy} onChange={(e) => e.target.value && set({ neededBy: e.target.value })} /></Field>
        <Field label="Why is it needed?" wide error={form.errorOf('reason')}><TextArea value={draft.reason} maxLength={300} onChange={(e) => set({ reason: e.target.value })} /></Field>
      </div>
    </FormDialog>
  );
};

/* ------------------------------------------------------- regular payments */

const RecurringForm: React.FC<{ open: boolean; onClose: () => void; item?: RecurringPayment }> = ({ open, onClose, item }) => {
  const { at, units, unitFilter } = useWorkspace();
  const { accounts } = useAccounts();
  const form = useForm();
  const blank = { vendor: '', amount: '', currency: 'NGN' as CurrencyCode, unitId: unitFilter ?? units[0]?.id ?? '', accountId: '', cadence: 'Monthly' as RecurringPayment['cadence'], nextDue: addDays(today(), 30), cancelBy: '', active: true };
  const [draft, setDraft] = useState(blank);
  useEffect(() => {
    if (open) setDraft(item ? { vendor: item.vendor, amount: moneyInput(item.amount), currency: item.currency, unitId: item.unitId, accountId: item.accountId, cadence: item.cadence, nextDue: item.nextDue, cancelBy: item.cancelBy ?? '', active: item.active } : blank);
    // Filled once, when the form opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const set = (change: Partial<typeof blank>) => setDraft((prev) => ({ ...prev, ...change }));
  const save = async () => {
    const amount = parseMoney(draft.amount) ?? 0;
    if (!draft.vendor.trim()) return form.refuse('Say who gets the money.', 'vendor');
    if (amount <= 0) return form.refuse('Enter an amount above zero.', 'amount');
    if (!draft.accountId) return form.refuse('Choose a category.', 'accountId');
    const shared = { vendor: draft.vendor.trim(), amount, accountId: draft.accountId, cadence: draft.cadence, nextDue: draft.nextDue, cancelBy: draft.cancelBy || null };
    const done = await form.submit(() =>
      item
        ? call('PATCH', at(`/recurring/${item.id}`), { version: item.version, ...changed<object>(item, { ...shared, active: draft.active }) })
        : call('POST', at('/recurring'), { ...shared, currency: draft.currency, unitId: draft.unitId })
    );
    if (done) onClose();
  };
  return (
    <FormDialog open={open} onClose={onClose} title={item ? `Change ${item.vendor}` : 'New regular payment'} note="Onboad reminds you about it. It never pays by itself." form={form} save={item ? 'Save changes' : 'Add it'} onSave={() => void save()}>
      <div className="ob-form">
        <Field label="Who gets the money?" error={form.errorOf('vendor')}><Input value={draft.vendor} maxLength={120} onChange={(e) => set({ vendor: e.target.value })} /></Field>
        <Field label="Amount" error={form.errorOf('amount')}><Input inputMode="decimal" value={draft.amount} onChange={(e) => set({ amount: e.target.value })} /></Field>
        <Field label="Currency"><Select value={draft.currency} disabled={Boolean(item)} onChange={(e) => set({ currency: e.target.value as CurrencyCode })}>{['NGN', 'USD', 'EUR', 'GBP'].map((c) => <option key={c}>{c}</option>)}</Select></Field>
        <Field label="How often"><Select value={draft.cadence} onChange={(e) => set({ cadence: e.target.value as RecurringPayment['cadence'] })}>{['Monthly', 'Quarterly', 'Yearly'].map((c) => <option key={c}>{c}</option>)}</Select></Field>
        <Field label="Unit"><Select value={draft.unitId} disabled={Boolean(item)} onChange={(e) => set({ unitId: e.target.value })}>{units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></Field>
        <Field label="Category" error={form.errorOf('accountId')}><Select value={draft.accountId} onChange={(e) => set({ accountId: e.target.value })}><option value="">Choose a category</option><AccountOptions accounts={accounts} use="cost" keep={[draft.accountId]} /></Select></Field>
        <Field label="Next date"><Input type="date" value={draft.nextDue} onChange={(e) => e.target.value && set({ nextDue: e.target.value })} /></Field>
        <Field label="Last day to stop it" hint="Leave empty if there is none"><Input type="date" value={draft.cancelBy} onChange={(e) => set({ cancelBy: e.target.value })} /></Field>
      </div>
      {item && <label className="ob-check"><input type="checkbox" checked={draft.active} onChange={(e) => set({ active: e.target.checked })} /> Still running. Untick it once you have cancelled it</label>}
    </FormDialog>
  );
};

const Recurring: React.FC = () => {
  const { at, can, unitFilter } = useWorkspace();
  const { accountName, banks } = useAccounts();
  const page = useApi<RecurringPage>(at('/recurring'));
  const [form, setForm] = useState<RecurringPayment | 'new' | null>(null);
  const [due, setDue] = useState<RecurringPayment | null>(null);
  const rows = (page.data?.recurring ?? []).filter((r) => !unitFilter || r.unitId === unitFilter);
  const live = rows.filter((r) => r.active);
  const soon = (r: RecurringPayment) => r.active && r.cancelBy !== null && daysBetween(today(), r.cancelBy) >= 0 && daysBetween(today(), r.cancelBy) <= 7;
  const manage = can('budget.manage');
  return (
    <Waiting of={page}>
      <Stats>
        {(page.data?.monthlyAverage ?? []).map((m) => <Stat key={m.currency} label="Average each month" value={moneyShort(m.amount, m.currency)} note={`Payments in ${m.currency}`} />)}
        <Stat label="Next payment" value={live[0] ? day(live[0].nextDue) : 'None'} note={live[0]?.vendor} />
        <Stat label="Decide this week" value={String(rows.filter(soon).length)} note="Last chance to cancel is within 7 days" />
      </Stats>
      {rows.length === 0 ? <Empty icon={Repeat} title="No regular payments yet" action={manage && <Button icon={Plus} onClick={() => setForm('new')}>Add one</Button>}>Hosting, rent and subscriptions go here, so nobody forgets them.</Empty> : (
        <RowList label="Regular payments">
          {rows.map((r) => (
            <Row
              key={r.id}
              lead={<Repeat size={17} aria-hidden />}
              title={r.vendor}
              detail={r.active ? `${r.cadence}, ${accountName(r.accountId)}, next on ${day(r.nextDue)}` : 'Stopped'}
              end={
                <>
                  {r.active && r.cancelBy && <span className="ob-hide-small"><Badge tone={soon(r) ? 'warn' : 'neutral'}>{daysBetween(today(), r.cancelBy) < 0 ? 'Cancel date has passed' : `Cancel by ${day(r.cancelBy)}`}</Badge></span>}
                  <strong className="ob-num">{money(r.amount, r.currency)}</strong>
                  {r.active && can('finance.record') && <Button size="sm" onClick={() => setDue(r)}>Record payment</Button>}
                  {manage && <Button size="sm" tone="quiet" onClick={() => setForm(r)}>Change</Button>}
                </>
              }
            />
          ))}
        </RowList>
      )}
      {manage && rows.length > 0 && <p><Button icon={Plus} onClick={() => setForm('new')}>Add a regular payment</Button></p>}
      <Notice>Onboad reminds you about these. It never pays them for you.</Notice>
      {manage && <RecurringForm open={form !== null} onClose={() => setForm(null)} item={form && form !== 'new' ? form : undefined} />}
      <TxForm
        key={due?.id ?? 'recurring'}
        open={due !== null}
        onClose={() => setDue(null)}
        title={`Record the ${due?.vendor ?? ''} payment`}
        forRecurring={due?.id}
        preset={due ? { kind: 'payment', amount: due.amount, counterparty: due.vendor, memo: `${due.cadence} payment`, bankAccountId: banks.find((b) => b.currency === due.currency)?.id, splits: [{ accountId: due.accountId, unitId: due.unitId, amount: due.amount }] } : undefined}
      />
    </Waiting>
  );
};

/* --------------------------------------------------------------- the page */

const Expenses: React.FC = () => {
  const { at, can, personName, unitFilter } = useWorkspace();
  const { accountName } = useAccounts();
  const { to } = useOrgPath();
  const { act, busy } = useAct();
  const [tab, setTab] = useParam('tab', 'requests');
  const [open, setOpen] = useParam('open');
  const [creating, setCreating] = useCreateFlag();
  const [declining, setDeclining] = useState<ExpenseRequest | null>(null);
  const [paying, setPaying] = useState<ExpenseRequest | null>(null);
  const page = useApi<ExpenseRequest[]>(at('/expense-requests'));
  const detail = useApi<ExpenseDetail>(open ? at(`/expense-requests/${open}`) : null);
  const requests = (page.data ?? []).filter((r) => !unitFilter || r.unitId === unitFilter);
  const of = (status: ExpenseRequest['status']) => requests.filter((r) => r.status === status);
  const sum = (rows: ExpenseRequest[]) => rows.reduce((n, r) => n + r.amount, 0);
  const picked = detail.data;
  const recurring = can('budget.view') && tab === 'recurring';

  const buttons = (r: ExpenseRequest, size: 'sm' | 'md') =>
    r.canDecide ? (
      <span className="ob-actions">
        <Button size={size} tone="quiet" icon={X} disabled={busy} aria-label={`Decline ${r.title}`} onClick={() => setDeclining(r)}>{size === 'md' ? 'Decline' : undefined}</Button>
        <Button size={size} tone={size === 'md' ? 'ink' : 'glass'} icon={Check} disabled={busy} onClick={() => void act(() => call('POST', at(`/expense-requests/${r.id}/approve`), { version: r.version }))}>Approve</Button>
      </span>
    ) : r.status === 'approved' && can('finance.record') ? <Button size={size} tone={size === 'md' ? 'ink' : 'glass'} onClick={() => setPaying(r)}>Record payment</Button> : null;

  const columns: Column<ExpenseRequest>[] = [
    { id: 'title', label: 'Request', cell: (r) => <span className="ob-cell-two">{r.title}<small>{r.reason}</small></span>, sort: (r) => r.title },
    { id: 'who', label: 'Asked by', cell: (r) => <PersonChip id={r.requestedBy} />, sort: (r) => personName(r.requestedBy) },
    { id: 'unit', label: 'Unit', cell: (r) => <UnitTag id={r.unitId} />, minor: true },
    { id: 'needed', label: 'Needed by', cell: (r) => (r.neededBy ? day(r.neededBy) : ''), sort: (r) => r.neededBy ?? '' },
    { id: 'status', label: 'Status', cell: (r) => <StatusBadge of={r} />, sort: (r) => r.status },
    { id: 'amount', label: 'Amount', align: 'end', cell: (r) => <span className="ob-cell-two">{money(r.amount)}{r.status === 'requested' && fits(r) && <small>{fits(r)}</small>}</span>, sort: (r) => r.amount },
    { id: 'do', label: '', align: 'end', cell: (r) => <span role="presentation" onClick={(e) => e.stopPropagation()}>{buttons(r, 'sm')}</span> },
  ];

  return (
    <Page title="Expense requests" lead="Ask before you spend. An approved request is set aside in the budget until it is paid." aside={<Button tone="ink" icon={Plus} onClick={() => setCreating(true)}>Ask for something</Button>}>
      {can('budget.view') && <Segmented label="Section" value={tab} onChange={setTab} options={[{ id: 'requests', label: 'Requests', count: of('requested').length }, { id: 'recurring', label: 'Regular payments' }]} />}
      {recurring ? <Recurring /> : (
        <Waiting of={page} rows={6}>
          <Stats>
            <Stat label="Waiting for a decision" value={String(of('requested').length)} note={moneyShort(sum(of('requested')))} />
            <Stat label="Approved, not paid" value={moneyShort(sum(of('approved')))} note="Already set aside in budgets" />
            <Stat label="Paid" value={String(of('paid').length)} note={`${plural(requests.length, 'request')} in total`} />
          </Stats>
          <DataTable label="Expense requests" rows={requests} columns={columns} rowId={(r) => r.id} onOpen={(r) => setOpen(r.id)} initialSort={{ id: 'needed', desc: true }} empty={<Empty icon={Banknote} title="No requests yet" action={<Button icon={Plus} onClick={() => setCreating(true)}>Ask for something</Button>}>Need a tool, travel or equipment? Ask here first.</Empty>} />
        </Waiting>
      )}
      <Drawer open={Boolean(open)} onClose={() => setOpen('')} title={picked?.title ?? 'Request'} note={picked && `${picked.vendor}, ${personName(picked.requestedBy)}`} footer={picked && buttons(picked, 'md')}>
        <Waiting of={detail}>
          {picked && (
            <>
              <div className="ob-amount-hero"><strong>{money(picked.amount)}</strong><StatusBadge of={picked} /></div>
              {picked.decision && <Notice tone={picked.status === 'rejected' ? 'warn' : undefined}>{personName(picked.decidedBy)}: {picked.decision}</Notice>}
              {picked.status === 'requested' && picked.fitsBudget !== null && <Notice tone={picked.fitsBudget ? 'good' : 'warn'}>{fits(picked)}. {money(Math.max(0, picked.budgetLeft ?? 0))} is left for {accountName(picked.accountId)}.</Notice>}
              <Facts items={[['Why', picked.reason], ['Needed by', picked.neededBy ? day(picked.neededBy) : 'No date'], ['Unit', <UnitTag key="u" id={picked.unitId} />], ['Category', accountName(picked.accountId)], ['Decided by', picked.decidedBy ? personName(picked.decidedBy) : 'Nobody yet']]} />
              {picked.transactionId && can('ledger.view') && <p><LinkButton size="sm" to={to(`finance/transactions?open=${picked.transactionId}`)}>See the payment</LinkButton></p>}
              <details className="ob-details" open><summary>History</summary><Timeline items={picked.history} format={dateTime} /></details>
            </>
          )}
        </Waiting>
      </Drawer>
      <AskForm open={creating} onClose={() => setCreating(false)} onSaved={setOpen} />
      <ReasonDialog open={declining !== null} onClose={() => setDeclining(null)} title={`Decline ${declining?.title ?? ''}?`} note={`${personName(declining?.requestedBy)} will see your reason.`} confirm="Decline" onConfirm={(reason) => declining && void act(() => call('POST', at(`/expense-requests/${declining.id}/decline`), { version: declining.version, reason }))} />
      <TxForm
        key={paying?.id ?? 'request'}
        open={paying !== null}
        onClose={() => setPaying(null)}
        title={`Record the payment for ${paying?.title ?? ''}`}
        forExpense={paying?.id}
        preset={paying ? { kind: 'payment', amount: paying.amount, counterparty: paying.vendor, memo: paying.title, splits: [{ accountId: paying.accountId, unitId: paying.unitId, activityId: paying.projectId, amount: paying.amount }] } : undefined}
      />
    </Page>
  );
};

export default Expenses;
