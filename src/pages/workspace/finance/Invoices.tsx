import React, { useEffect, useState } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Banknote, BellRing, CopyPlus, FileMinus, Pencil, Plus, Printer, Receipt, Send, Trash2, Undo2 } from 'lucide-react';
import { useWorkspace } from '../../../context/WorkspaceContext';
import { call, query } from '../../../lib/api/client';
import { useApi, usePages } from '../../../lib/api/query';
import type { CurrencyCode, Customer, Invoice, InvoiceDetail as Detail, InvoiceLine, InvoicesPage, Receivables, Task, TermPreview, Unit } from '../../../types/api';
import { addDays, dateTime, day, money, moneyInput, moneyShort, monthName, parseMoney, plural, today } from '../../../lib/format';
import { useCreateFlag, useFormKey, useOrgNavigate, useOrgPath, useSettled } from '../../../lib/hooks';
import { AccountOptions, useAccounts } from '../../../components/finance/accounts';
import { InvoicePaper, billTotal, letterheadOf, partyOf } from '../../../components/finance/Paper';
import { LateBars } from '../../../components/finance/Lines';
import { TxBadge, TxForm } from '../../../components/finance/TxParts';
import { Bars } from '../../../components/ui/charts';
import { DataTable, type Column } from '../../../components/ui/DataTable';
import { FileLink } from '../../../components/ui/files';
import { FormDialog, More, Waiting, useAct, useForm } from '../../../components/ui/forms';
import { Badge, Button, Empty, Facts, Field, Input, LinkButton, Notice, Page, Panel, Row, RowList, SearchBox, Segmented, Select, Stat, Stats, TextArea, Tick, Timeline, UnitTag, useParam } from '../../../components/ui/kit';
import { ReasonDialog } from '../../../components/ui/overlay';

const NOT_SENT = 'Onboad does not email it. Open the PDF and send it to your customer yourself.';
const CURRENCIES: CurrencyCode[] = ['NGN', 'USD', 'EUR', 'GBP'];

/* ------------------------------------------------------------- the editor */

interface LineDraft { description: string; qty: string; price: string; discount: string; tax: string; accountId: string }
const NEW_LINE: LineDraft = { description: '', qty: '1', price: '', discount: '', tax: '', accountId: '' };
const toDraft = (l: InvoiceLine): LineDraft => ({ description: l.description, qty: String(Number(l.qty)), price: moneyInput(l.unitPrice), discount: Number(l.discountPct) ? String(Number(l.discountPct)) : '', tax: Number(l.taxPct) ? String(Number(l.taxPct)) : '', accountId: l.accountId });
const toLine = (l: LineDraft): InvoiceLine => ({ description: l.description.trim(), qty: Number(l.qty.replace(/,/g, '')) || 0, unitPrice: parseMoney(l.price) ?? 0, discountPct: Number(l.discount) || 0, taxPct: Number(l.tax) || 0, accountId: l.accountId });

const LineEditor: React.FC<{ lines: LineDraft[]; currency: CurrencyCode; onChange: (lines: LineDraft[]) => void }> = ({ lines, currency, onChange }) => {
  const { accounts } = useAccounts();
  const set = (i: number, change: Partial<LineDraft>) => onChange(lines.map((l, k) => (k === i ? { ...l, ...change } : l)));
  return (
    <div className="ob-lines">
      {lines.map((l, i) => (
        <div key={i} className="ob-line">
          <Field label="What is it for?"><Input value={l.description} maxLength={300} onChange={(e) => set(i, { description: e.target.value })} /></Field>
          <Field label="Quantity"><Input inputMode="decimal" value={l.qty} onChange={(e) => set(i, { qty: e.target.value })} /></Field>
          <Field label="Price each"><Input inputMode="decimal" value={l.price} onChange={(e) => set(i, { price: e.target.value })} /></Field>
          <Field label="Discount %"><Input inputMode="decimal" value={l.discount} onChange={(e) => set(i, { discount: e.target.value })} placeholder="0" /></Field>
          <Field label="VAT %"><Input inputMode="decimal" value={l.tax} onChange={(e) => set(i, { tax: e.target.value })} placeholder="0" /></Field>
          <Field label="Counts as"><Select value={l.accountId} onChange={(e) => set(i, { accountId: e.target.value })}><option value="">Choose one</option><AccountOptions accounts={accounts} use="income" keep={[l.accountId]} /></Select></Field>
          <div className="ob-line-end"><strong className="ob-num">{money(billTotal([toLine(l)]), currency)}</strong>{lines.length > 1 && <Button size="sm" tone="quiet" icon={Trash2} aria-label={`Remove line ${i + 1}`} onClick={() => onChange(lines.filter((_, k) => k !== i))} />}</div>
        </div>
      ))}
      <Button size="sm" tone="quiet" icon={Plus} onClick={() => onChange([...lines, { ...lines[lines.length - 1], description: '', qty: '1', price: '', discount: '' }])}>Add a line</Button>
    </div>
  );
};

interface Draft {
  unitId: string;
  customerId: string;
  issueDate: string;
  dueDate: string;
  currency: CurrencyCode;
  rate: string;
  recognition: 'immediate' | 'term';
  termStart: string;
  termEnd: string;
  notes: string;
}

/** Editor with the finished document beside it, so nothing is a surprise when it prints. */
const InvoiceForm: React.FC<{ open: boolean; onClose: () => void; invoice?: Detail; customerId?: string }> = ({ open, onClose, invoice, customerId }) => {
  const { at, units, unit, unitFilter } = useWorkspace();
  const go = useOrgNavigate();
  const form = useForm();
  const key = useFormKey(open);
  const customers = useApi<Customer[]>(open ? at('/customers') : null).data ?? [];
  const start = (): Draft =>
    invoice
      ? { unitId: invoice.unitId, customerId: invoice.customerId, issueDate: invoice.issueDate, dueDate: invoice.dueDate, currency: invoice.currency, rate: Number(invoice.fxRate) === 1 ? '' : String(Number(invoice.fxRate)), recognition: invoice.recognition, termStart: invoice.termStart ?? '', termEnd: invoice.termEnd ?? '', notes: invoice.notes }
      : { unitId: customers.find((c) => c.id === customerId)?.unitId ?? unitFilter ?? units[0]?.id ?? '', customerId: customerId ?? '', issueDate: today(), dueDate: addDays(today(), 21), currency: 'NGN', rate: '', recognition: 'immediate', termStart: '', termEnd: '', notes: '' };
  const [draft, setDraft] = useState<Draft>(start);
  const [lines, setLines] = useState<LineDraft[]>([NEW_LINE]);
  const [sure, setSure] = useState(false);
  useEffect(() => {
    if (!open) return;
    setDraft(start());
    setLines(invoice?.lines.length ? invoice.lines.map(toDraft) : [NEW_LINE]);
    setSure(false);
    // Filled once, when the form opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const set = (change: Partial<Draft>) => { setSure(false); setDraft((prev) => ({ ...prev, ...change })); };
  // Coming from a customer, the unit is known as soon as the customers are there.
  const known = customers.find((c) => c.id === draft.customerId);
  const unitId = known?.unitId ?? draft.unitId;
  const built = lines.map(toLine);
  const foreign = draft.currency !== 'NGN';
  const term = draft.recognition === 'term';

  const save = async (then: 'draft' | 'issue') => {
    if (!draft.customerId) return form.refuse('Choose a customer.', 'customerId');
    if (draft.dueDate < draft.issueDate) return form.refuse('The due date is before the invoice date.', 'dueDate');
    if (foreign && !Number(draft.rate)) return form.refuse(`Add the ${draft.currency} exchange rate.`, 'fxRate');
    if (term && (!draft.termStart || !draft.termEnd || draft.termEnd < draft.termStart)) return form.refuse('Say when the term starts and ends.', 'termStart');
    if (built.some((l) => !l.description || Number(l.qty) <= 0 || l.unitPrice <= 0)) return form.refuse('Every line needs a description, a quantity and a price.', 'lines');
    if (built.some((l) => !l.accountId)) return form.refuse('Choose what each line counts as.', 'lines');
    if (then === 'issue' && draft.issueDate > today()) return form.refuse('The invoice date is in the future. Save a draft, and issue it on that day.', 'issueDate');
    if (then === 'issue' && !sure) return setSure(true);
    const body = {
      unitId, customerId: draft.customerId, issueDate: draft.issueDate, dueDate: draft.dueDate, currency: draft.currency, fxRate: foreign ? Number(draft.rate) : 1, recognition: draft.recognition, ...(term ? { termStart: draft.termStart, termEnd: draft.termEnd } : {}), notes: draft.notes.trim(), lines: built, then,
    };
    const saved = await form.submit(() =>
      invoice
        ? call<Detail>('PATCH', at(`/invoices/${invoice.id}`), { ...body, version: invoice.version })
        : call<Detail>('POST', at('/invoices'), body, { 'Idempotency-Key': `${key}-${then}` })
    );
    setSure(false);
    if (!saved) return;
    onClose();
    go(`finance/invoices/${saved.id}`);
  };

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={invoice ? `Edit ${invoice.number}` : 'New invoice'}
      wide
      form={form}
      save={sure ? 'Yes, issue it' : 'Issue invoice'}
      onSave={() => void save('issue')}
      extra={<Button disabled={form.busy} onClick={() => void save('draft')}>Save draft</Button>}
    >
      {sure && <Notice tone="warn">After this it cannot be edited. {NOT_SENT} Press the button once more to issue it.</Notice>}
      <div className="ob-invoice-form">
        <div className="ob-column">
          <div className="ob-form">
            <Field label="From"><Select value={unitId} onChange={(e) => set({ unitId: e.target.value, customerId: '' })}>{units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></Field>
            <Field label="Customer" error={form.errorOf('customerId')}><Select value={draft.customerId} onChange={(e) => set({ customerId: e.target.value })}><option value="">Choose a customer</option>{customers.filter((c) => c.unitId === unitId && (c.stage !== 'Churned' || c.id === draft.customerId)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
            <Field label="Invoice date" error={form.errorOf('issueDate')}><Input type="date" value={draft.issueDate} onChange={(e) => e.target.value && set({ issueDate: e.target.value })} /></Field>
            <Field label="Due" error={form.errorOf('dueDate')}><Input type="date" value={draft.dueDate} onChange={(e) => e.target.value && set({ dueDate: e.target.value })} /></Field>
            <Field label="Currency"><Select value={draft.currency} onChange={(e) => set({ currency: e.target.value as CurrencyCode })}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</Select></Field>
            {foreign && <Field label={`Naira for one ${draft.currency}`} error={form.errorOf('fxRate')}><Input inputMode="decimal" value={draft.rate} onChange={(e) => set({ rate: e.target.value.replace(/,/g, '') })} /></Field>}
            <Field label="Earned" hint="A term spreads the revenue over its months."><Select value={draft.recognition} onChange={(e) => set({ recognition: e.target.value as Draft['recognition'] })}><option value="immediate">All at once</option><option value="term">Over a term</option></Select></Field>
            {term && <><Field label="Term starts" error={form.errorOf('termStart')}><Input type="date" value={draft.termStart} onChange={(e) => set({ termStart: e.target.value })} /></Field><Field label="Term ends" error={form.errorOf('termEnd')}><Input type="date" value={draft.termEnd} onChange={(e) => set({ termEnd: e.target.value })} /></Field></>}
          </div>
          <LineEditor lines={lines} currency={draft.currency} onChange={(next) => { setSure(false); setLines(next); }} />
          <Field label="Note to the customer"><TextArea rows={2} maxLength={1000} value={draft.notes} onChange={(e) => set({ notes: e.target.value })} /></Field>
        </div>
        {unit(unitId) && (
          <div className="ob-invoice-preview" aria-label="Preview">
            <InvoicePaper bill={{ ...draft, number: invoice && invoice.unitId === unitId ? invoice.number : '', termStart: draft.termStart || null, termEnd: draft.termEnd || null, lines: built }} brand={(unit(unitId) as Unit).brand} customer={partyOf(known)} />
          </div>
        )}
      </div>
    </FormDialog>
  );
};

/* ------------------------------------------------------------ a whole term */

/** One draft for every chosen customer. The amounts are checked first, and nothing is saved until then. */
const TermForm: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const { at, units, unitFilter } = useWorkspace();
  const { accounts } = useAccounts();
  const go = useOrgNavigate();
  const form = useForm();
  const blank = { unitId: unitFilter ?? units[0]?.id ?? '', due: addDays(today(), 28), start: '', end: '', what: '', price: '', tax: '', accountId: '' };
  const [draft, setDraft] = useState(blank);
  const [skip, setSkip] = useState<string[]>([]);
  const [preview, setPreview] = useState<TermPreview | null>(null);
  useEffect(() => {
    if (!open) return;
    setDraft(blank);
    setSkip([]);
    setPreview(null);
    // Filled once, when the form opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const set = (change: Partial<typeof blank>) => { setPreview(null); setDraft((prev) => ({ ...prev, ...change })); };
  const customers = useApi<Customer[]>(open ? at('/customers') : null).data ?? [];
  const people = customers.filter((c) => c.unitId === draft.unitId && (c.stage === 'Active' || c.stage === 'At risk'));
  const chosen = people.filter((c) => !skip.includes(c.id));
  const rowOf = (id: string) => preview?.invoices.find((i) => i.customerId === id);
  const bad = preview?.invoices.filter((i) => i.problem) ?? [];
  const ready = preview !== null && bad.length === 0;

  const body = (ids: string[]) => ({
    unitId: draft.unitId, customerIds: ids, issueDate: today(), dueDate: draft.due, termStart: draft.start, termEnd: draft.end, accountId: draft.accountId, description: draft.what.trim(), ...(parseMoney(draft.price) ? { unitPrice: parseMoney(draft.price) } : {}), taxPct: Number(draft.tax) || 0,
  });
  const check = async (ids: string[]) => {
    if (!ids.length) return form.refuse('Choose at least one customer.');
    if (!draft.start || !draft.end || draft.end < draft.start) return form.refuse('Say when the term starts and ends.', 'termStart');
    if (!draft.what.trim()) return form.refuse('Write what the customers pay for.', 'description');
    if (!draft.accountId) return form.refuse('Choose what it counts as.', 'accountId');
    const found = await form.submit(() => call<TermPreview>('POST', at('/invoices/term-preview'), body(ids)), '');
    if (found) setPreview(found);
  };
  const save = async () => {
    const made = await form.submit(() => call<Invoice[]>('POST', at('/invoices/term-drafts'), body(chosen.map((c) => c.id))));
    if (!made) return;
    onClose();
    go('finance/invoices?status=Draft');
  };
  const without = () => {
    const left = chosen.filter((c) => !bad.some((b) => b.customerId === c.id)).map((c) => c.id);
    setSkip((prev) => [...prev, ...bad.map((b) => b.customerId)]);
    void check(left);
  };

  return (
    <FormDialog open={open} onClose={onClose} title="Invoice a whole term" note="Makes drafts only. Nothing reaches a customer until you issue and send it." wide form={form} save={ready ? `Create ${plural(chosen.length, 'draft')}` : 'Check the amounts'} onSave={() => void (ready ? save() : check(chosen.map((c) => c.id)))}>
      <div className="ob-form">
        <Field label="Unit"><Select value={draft.unitId} onChange={(e) => { set({ unitId: e.target.value }); setSkip([]); }}>{units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></Field>
        <Field label="Due"><Input type="date" value={draft.due} onChange={(e) => set({ due: e.target.value })} /></Field>
        <Field label="Term starts" error={form.errorOf('termStart')}><Input type="date" value={draft.start} onChange={(e) => set({ start: e.target.value })} /></Field>
        <Field label="Term ends" error={form.errorOf('termEnd')}><Input type="date" value={draft.end} onChange={(e) => set({ end: e.target.value })} /></Field>
        <Field label="What do they pay for?" wide error={form.errorOf('description')}><Input value={draft.what} maxLength={300} onChange={(e) => set({ what: e.target.value })} placeholder="Second term, for each student" /></Field>
        <Field label="Counts as" error={form.errorOf('accountId')}><Select value={draft.accountId} onChange={(e) => set({ accountId: e.target.value })}><option value="">Choose one</option><AccountOptions accounts={accounts} use="income" /></Select></Field>
        <Field label="VAT %"><Input inputMode="decimal" value={draft.tax} onChange={(e) => set({ tax: e.target.value })} placeholder="0" /></Field>
        <Field label="Price for customers with no earlier invoice" wide error={form.errorOf('unitPrice')}><Input inputMode="decimal" value={draft.price} onChange={(e) => set({ price: e.target.value })} placeholder="0.00" /></Field>
      </div>
      {bad.length > 0 && <Notice tone="warn" action={<Button size="sm" onClick={without}>Leave {bad.length === 1 ? 'it' : 'them'} out</Button>}>{bad.length === 1 ? 'One customer cannot be billed like this.' : `${bad.length} customers cannot be billed like this.`}</Notice>}
      <ul className="ob-pick">
        {people.map((c) => {
          const row = rowOf(c.id);
          return (
            <li key={c.id}>
              <Tick checked={!skip.includes(c.id)} label={c.name} onChange={() => { setPreview(null); setSkip((prev) => (prev.includes(c.id) ? prev.filter((x) => x !== c.id) : [...prev, c.id])); }} />
              <span>{c.name}<small className={row?.problem ? 'is-loss' : ''}>{row?.problem || (row ? `${row.quantity.toLocaleString('en-NG')} at ${money(row.unitPrice)}` : `${c.quantity.toLocaleString('en-NG')} on the account`)}</small></span>
              <span className="ob-num">{row && !row.problem ? money(row.total) : ''}</span>
            </li>
          );
        })}
      </ul>
      {people.length === 0 && <p className="ob-muted">This unit has no active customers.</p>}
      {ready && preview && <p className="ob-muted">{plural(preview.invoices.length, 'draft')}, {money(preview.total)} together.</p>}
    </FormDialog>
  );
};

/* ---------------------------------------------------------------- the list */

const Invoices: React.FC = () => {
  const { at, can, filters, unitFilter } = useWorkspace();
  const { to } = useOrgPath();
  const go = useOrgNavigate();
  const [params] = useSearchParams();
  const [status, setStatus] = useParam('status', 'all');
  const [customer, setCustomer] = useParam('customer');
  const [text, setText] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulk, setBulk] = useState(false);
  const [issuing, setIssuing] = useState(false);
  const manage = can('invoice.manage');
  const [creating, setCreating] = useCreateFlag(manage);
  const { act, busy } = useAct();
  const issueForm = useForm();
  const q = useSettled(text.trim(), 300);

  const page = usePages<Invoice, InvoicesPage>(at(`/invoices${query({ unit: unitFilter, customer, status, q })}`), (a) => a.invoices);
  const customers = useApi<Customer[]>(can('customers.view') ? at('/customers') : null).data ?? [];
  const late = useApi<Receivables>(!unitFilter && !customer ? at('/reports/receivables') : null).data;
  const name = (i: Invoice) => customers.find((c) => c.id === i.customerId)?.name ?? 'Customer';

  const open = params.get('open');
  if (open) return <Navigate to={to(`finance/invoices/${open}`)} replace />;

  const inCurrency = (x: { currency: CurrencyCode }) => filters.currency === 'all' || x.currency === filters.currency;
  const rows = page.rows.filter(inCurrency);
  const sums = (page.data?.summary ?? []).filter(inCurrency);
  const chosen = rows.filter((i) => selected.has(i.id));
  const drafts = chosen.filter((i) => i.status === 'draft' || i.status === 'approved');
  const overdue = sums.reduce((n, s) => n + s.overdueCount, 0);
  const issue = async () => {
    const done = await issueForm.submit(() => call<{ issued: string[] }>('POST', at('/invoices/issue-many'), { invoiceIds: drafts.map((i) => i.id) }));
    if (!done) return;
    setIssuing(false);
    setSelected(new Set());
  };

  const columns: Column<Invoice>[] = [
    { id: 'who', label: 'Customer', cell: (i) => <span className="ob-cell-two">{name(i)}<small>{i.number}</small></span>, sort: name },
    { id: 'unit', label: 'Unit', cell: (i) => <UnitTag id={i.unitId} />, minor: true },
    { id: 'issued', label: 'Date', cell: (i) => day(i.issueDate), sort: (i) => i.issueDate, minor: true },
    { id: 'due', label: 'Due', cell: (i) => (i.daysLate ? <span className="ob-due is-late">{plural(i.daysLate, 'day')} late</span> : day(i.dueDate)), sort: (i) => i.dueDate },
    { id: 'status', label: 'Status', cell: (i) => <Badge>{i.label}</Badge>, sort: (i) => i.label },
    { id: 'owed', label: 'Still owed', align: 'end', cell: (i) => (i.outstanding ? money(i.outstanding, i.currency) : <span className="ob-muted">None</span>), sort: (i) => i.outstanding },
    { id: 'total', label: 'Total', align: 'end', cell: (i) => money(i.total, i.currency), sort: (i) => i.total },
  ];

  return (
    <Page
      title="Invoices"
      lead="What you have billed, what has come in, and who to call today."
      aside={<>{can('export') && <FileLink path={at(`/exports/invoices.csv?quarter=${filters.quarter}`)}>CSV</FileLink>}{manage && <Button icon={CopyPlus} onClick={() => setBulk(true)}>Invoice a term</Button>}{manage && <Button tone="ink" icon={Plus} onClick={() => setCreating(true)}>New invoice</Button>}</>}
    >
      {sums.map((s) => (
        <Stats key={s.currency}>
          <Stat label={sums.length > 1 ? `Billed in ${s.currency}` : 'Billed'} value={moneyShort(s.billed, s.currency)} note={s.drafts ? `${plural(s.drafts, 'draft')} not counted` : 'Issued invoices'} />
          <Stat label="Collected" value={moneyShort(s.received, s.currency)} note={s.billed ? `${Math.round((s.received / s.billed) * 100)}% of what was billed` : undefined} />
          <Stat label="Still owed" value={moneyShort(s.outstanding, s.currency)} note="After payments and credit notes" />
          <Stat label="Late" value={moneyShort(s.overdue, s.currency)} note={plural(s.overdueCount, 'invoice')} />
        </Stats>
      ))}
      {late && (
        <Panel title="By how late it is" note="Everything owed, in naira" action={manage && overdue > 0 && <Button size="sm" icon={BellRing} disabled={busy} onClick={() => void act(() => call<Task[]>('POST', at('/invoices/chase')).then((a) => ({ ...a, message: a.data.length ? `${plural(a.data.length, 'follow-up task')} made for the account owners.` : 'Every late invoice is being chased already.' })))}>Chase late invoices</Button>}>
          <div className="ob-aging"><LateBars of={late} /></div>
        </Panel>
      )}
      <div className="ob-toolbar">
        <Segmented label="Status" value={status} onChange={(s) => { setStatus(s); setSelected(new Set()); }} options={[['all', 'All'], ['Unpaid', 'Owed'], ['Overdue', 'Overdue'], ['Draft', 'Drafts'], ['Part paid', 'Part paid'], ['Paid', 'Paid'], ['Void', 'Void']].map(([id, label]) => ({ id, label }))} />
        <SearchBox value={text} onChange={setText} placeholder="Customer or number" />
      </div>
      {customer && <Notice action={<Button size="sm" tone="quiet" onClick={() => setCustomer('')}>Show everyone</Button>}>Only {customers.find((c) => c.id === customer)?.name ?? 'one customer'}</Notice>}
      {chosen.length > 0 && (
        <Notice action={<span className="ob-actions">{drafts.length > 0 && <Button size="sm" tone="ink" icon={Send} onClick={() => setIssuing(true)}>Issue {drafts.length}</Button>}<Button size="sm" tone="quiet" onClick={() => setSelected(new Set())}>Clear</Button></span>}>
          {plural(chosen.length, 'invoice')} chosen{drafts.length < chosen.length && ', and only drafts can be issued'}
        </Notice>
      )}
      <Waiting of={page} rows={8}>
        <DataTable label="Invoices" rows={rows} columns={columns} rowId={(i) => i.id} onOpen={(i) => go(`finance/invoices/${i.id}`)} initialSort={{ id: 'issued', desc: true }} selected={manage ? selected : undefined} onSelect={manage ? (id) => setSelected((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; }) : undefined} empty={<Empty icon={Receipt} title="No invoices match">Try another status, or clear the search.</Empty>} />
        <More of={page} />
      </Waiting>
      {manage && <InvoiceForm open={creating} onClose={() => setCreating(false)} customerId={customer} />}
      {manage && <TermForm open={bulk} onClose={() => setBulk(false)} />}
      <FormDialog open={issuing} onClose={() => setIssuing(false)} title={`Issue ${plural(drafts.length, 'invoice')}?`} form={issueForm} save={`Issue ${drafts.length}`} onSave={() => void issue()}>
        <p>After this they cannot be edited. Onboad does not email them. Open each PDF and send it to your customer yourself.</p>
      </FormDialog>
    </Page>
  );
};

/* ------------------------------------------------------------- one invoice */

const CreditForm: React.FC<{ open: boolean; onClose: () => void; invoice: Detail }> = ({ open, onClose, invoice }) => {
  const { at } = useWorkspace();
  const form = useForm();
  const [draft, setDraft] = useState({ amount: '', reason: '' });
  useEffect(() => { if (open) setDraft({ amount: '', reason: '' }); }, [open]);
  const save = async () => {
    const amount = parseMoney(draft.amount) ?? 0;
    if (amount <= 0) return form.refuse('Enter an amount above zero.', 'amount');
    if (draft.reason.trim().length < 3) return form.refuse('Say why the customer gets this credit.', 'reason');
    if (await form.submit(() => call('POST', at(`/invoices/${invoice.id}/credit-notes`), { version: invoice.version, amount, reason: draft.reason.trim() }))) onClose();
  };
  return (
    <FormDialog open={open} onClose={onClose} title={`Credit note for ${invoice.number}`} note="Lowers what the customer owes. The invoice itself never changes." form={form} save="Add credit note" onSave={() => void save()}>
      <div className="ob-form">
        <Field label="Amount" hint={`Up to ${money(invoice.outstanding, invoice.currency)}`} error={form.errorOf('amount')}><Input inputMode="decimal" value={draft.amount} onChange={(e) => setDraft({ ...draft, amount: e.target.value })} /></Field>
        <Field label="Why?" wide error={form.errorOf('reason')}><TextArea value={draft.reason} maxLength={300} onChange={(e) => setDraft({ ...draft, reason: e.target.value })} /></Field>
      </div>
    </FormDialog>
  );
};

export const InvoiceDetail: React.FC = () => {
  const { id = '' } = useParams();
  const { at, can, unit, personName } = useWorkspace();
  const { banks } = useAccounts();
  const { to } = useOrgPath();
  const { act, busy } = useAct();
  const issueForm = useForm();
  const [mode, setMode] = useState<'edit' | 'pay' | 'refund' | 'credit' | 'void' | 'issue' | null>(null);
  const page = useApi<Detail>(at(`/invoices/${id}`));
  const customers = useApi<Customer[]>(can('customers.view') ? at('/customers') : null).data ?? [];
  const invoice = page.data;
  const back = <LinkButton tone="quiet" icon={ArrowLeft} to={to('finance/invoices')}>Invoices</LinkButton>;
  if (!invoice) return <Page title="Invoice" aside={back}><Waiting of={page} rows={8} /></Page>;

  const close = () => setMode(null);
  const customer = customers.find((c) => c.id === invoice.customerId);
  const who = customer?.name ?? invoice.brand?.customer?.name ?? 'Customer';
  const manage = can('invoice.manage');
  const record = can('finance.record');
  const draft = invoice.status === 'draft' || invoice.status === 'approved';
  const issued = invoice.status === 'issued';
  const show = (value: number) => money(value, invoice.currency);
  const step = (path: string, body: object = {}) => act(() => call<Detail>('POST', at(`/invoices/${id}/${path}`), { version: invoice.version, ...body }));
  const brand = invoice.brand ? letterheadOf(invoice.brand) : unit(invoice.unitId)?.brand;
  const bank = banks.find((b) => b.currency === invoice.currency)?.id;
  const stamp = ['Paid', 'Void', 'Draft', 'Overdue'].includes(invoice.label) ? invoice.label : undefined;

  return (
    <Page
      title={invoice.number}
      lead={`${who}, ${show(invoice.total)}`}
      aside={
        <>
          {back}
          <FileLink icon={Printer} path={at(`/invoices/${id}/pdf`)}>Open the PDF</FileLink>
          {manage && draft && <Button icon={Pencil} onClick={() => setMode('edit')}>Edit</Button>}
          {(manage || can('finance.approve')) && invoice.status === 'draft' && <Button disabled={busy} onClick={() => void step('approve')}>Approve</Button>}
          {manage && draft && <Button tone="ink" icon={Send} onClick={() => setMode('issue')}>Issue</Button>}
          {record && issued && invoice.outstanding > 0 && <Button tone="ink" icon={Banknote} onClick={() => setMode('pay')}>Record payment</Button>}
        </>
      }
    >
      <div className="ob-split">
        {brand && <InvoicePaper bill={invoice} brand={brand} customer={invoice.brand?.customer ?? partyOf(customer)} received={invoice.received} credited={invoice.credited} stamp={stamp} />}
        <div className="ob-column">
          <Panel>
            <Facts
              items={[
                ['Status', <Badge key="b">{invoice.label}</Badge>],
                ['Still owed', show(invoice.outstanding)],
                ...(invoice.daysLate ? [['Late by', plural(invoice.daysLate, 'day')] as [string, React.ReactNode]] : []),
                ['Customer', customer ? <Link key="c" className="ob-link" to={to(`customers/${customer.id}`)}>{customer.name}</Link> : who],
                ['Created by', personName(invoice.createdBy)],
                ...(invoice.approvedBy ? [['Approved by', personName(invoice.approvedBy)] as [string, React.ReactNode]] : []),
                ...(invoice.currency !== 'NGN' ? [['Exchange rate', `${Number(invoice.fxRate)} naira for one ${invoice.currency}`] as [string, React.ReactNode]] : []),
              ]}
            />
            {invoice.voidReason && <Notice>Void: {invoice.voidReason}</Notice>}
            {issued && invoice.received === 0 && invoice.payments.length === 0 && <p className="ob-muted" style={{ marginTop: '0.9rem' }}>{NOT_SENT}</p>}
            <div className="ob-actions" style={{ marginTop: '1rem' }}>
              {manage && issued && invoice.outstanding > 0 && <Button size="sm" icon={FileMinus} onClick={() => setMode('credit')}>Credit note</Button>}
              {record && issued && invoice.received > 0 && <Button size="sm" icon={Undo2} onClick={() => setMode('refund')}>Refund</Button>}
              {manage && (draft || (issued && invoice.received === 0)) && <Button size="sm" tone="quiet" onClick={() => setMode('void')}>Void</Button>}
            </div>
          </Panel>
          <Panel title="Payments">
            {invoice.payments.length ? (
              <RowList>
                {invoice.payments.map((t) => <Row key={t.transactionId} title={t.receiptNo ?? t.ref} detail={`${day(t.date)}, ${t.kind === 'payment' ? 'refund' : t.ref}`} to={t.receiptNo ? to(`finance/receipts/${t.transactionId}`) : can('ledger.view') ? to(`finance/transactions?open=${t.transactionId}`) : undefined} end={<>{t.status !== 'posted' && t.status !== 'reconciled' && <TxBadge tx={t} />}<span className="ob-num">{t.kind === 'payment' ? '-' : ''}{show(t.amount)}</span></>} />)}
              </RowList>
            ) : <p className="ob-muted">Nothing received yet.</p>}
            {invoice.creditNotes.length > 0 && <RowList>{invoice.creditNotes.map((n) => <Row key={n.id} title={`Credit note ${n.number}`} detail={`${day(n.date)}, ${n.reason}`} end={<span className="ob-num">{show(n.amount)}</span>} />)}</RowList>}
          </Panel>
          {invoice.recognition === 'term' && invoice.revenuePlan.length > 0 && (
            <Panel title="When it is earned" note="The invoice is paid once, and the revenue counts month by month">
              <Bars format={show} rows={invoice.revenuePlan.map((p) => ({ id: p.month + p.accountId, label: monthName(p.month.slice(0, 7)), value: p.amount, note: p.posted ? 'In the books' : undefined, color: p.posted ? 'var(--series-ink)' : 'var(--series-rest)' }))} />
            </Panel>
          )}
          <Panel title="History"><Timeline items={invoice.history} format={dateTime} /></Panel>
        </div>
      </div>
      {manage && <InvoiceForm open={mode === 'edit'} onClose={close} invoice={invoice} />}
      <TxForm open={mode === 'pay'} onClose={close} title={`Record a payment for ${invoice.number}`} preset={{ kind: 'receipt', customerId: invoice.customerId, counterparty: who, amount: invoice.outstanding, bankAccountId: bank, memo: `Payment for ${invoice.number}`, allocations: [{ invoiceId: id, amount: invoice.outstanding }] }} />
      <TxForm open={mode === 'refund'} onClose={close} title={`Give money back for ${invoice.number}`} preset={{ kind: 'payment', customerId: invoice.customerId, counterparty: who, amount: invoice.received, bankAccountId: bank, memo: `Refund for ${invoice.number}`, allocations: [{ invoiceId: id, amount: invoice.received }] }} />
      <CreditForm open={mode === 'credit'} onClose={close} invoice={invoice} />
      <ReasonDialog open={mode === 'void'} onClose={close} title={`Void ${invoice.number}?`} note="The number is never used again, and the customer no longer owes it." confirm="Void invoice" danger onConfirm={(reason) => void step('void', { reason })} />
      <FormDialog open={mode === 'issue'} onClose={close} title={`Issue ${invoice.number}?`} form={issueForm} save="Issue invoice" onSave={() => void issueForm.submit(() => call<Detail>('POST', at(`/invoices/${id}/issue`), { version: invoice.version })).then((done) => done && close())}>
        <p>After this it cannot be edited. {NOT_SENT}</p>
      </FormDialog>
    </Page>
  );
};

export default Invoices;
