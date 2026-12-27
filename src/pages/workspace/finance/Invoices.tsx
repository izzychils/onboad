import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Banknote, BellRing, CopyPlus, CreditCard, Download, FileMinus, Pencil, Plus, Printer, Receipt, Send, Trash2 } from 'lucide-react';
import { ActionError, useWorkspace } from '../../../context/WorkspaceContext';
import type { Invoice, InvoiceLine, Unit } from '../../../types/workspace';
import { creditInvoice, invoiceNumber, issueInvoice, saveInvoice, voidInvoice } from '../../../lib/actions';
import { toCsv } from '../../../lib/csv';
import { AGING_BUCKETS, agingOf, invoiceState, invoiceTotals, lineTotals, recognitionSchedule, type InvoiceStatus } from '../../../lib/finance';
import { addDays, dateTime, day, download, money, moneyInput, moneyShort, monthName, parseMoney, plural, today, uid } from '../../../lib/format';
import { useCreateFlag, useOrgNavigate, useOrgPath } from '../../../lib/hooks';
import { InvoicePaper } from '../../../components/finance/Paper';
import { TxBadge, TxForm } from '../../../components/finance/TxParts';
import { Bars } from '../../../components/ui/charts';
import { DataTable, type Column } from '../../../components/ui/DataTable';
import { Badge, Button, Empty, Facts, Field, Input, LinkButton, Notice, Page, Panel, Row, RowList, SearchBox, Segmented, Select, Stat, Stats, TextArea, Tick, Timeline, UnitTag, useParam } from '../../../components/ui/kit';
import { Modal, ReasonDialog } from '../../../components/ui/overlay';

const STATUSES: InvoiceStatus[] = ['Draft', 'Approved', 'Issued', 'Part paid', 'Overdue', 'Paid', 'Void'];

interface LineDraft { description: string; qty: string; price: string; discount: string; tax: string; accountId: string }
const defaultAccount = (unit?: Unit) => (unit?.id === 'iv' ? 'a-4010' : unit?.id === 'cs' ? 'a-4020' : 'a-4000');
const toDraft = (l: InvoiceLine): LineDraft => ({ description: l.description, qty: String(l.qty), price: moneyInput(l.unitPrice), discount: l.discountPct ? String(l.discountPct) : '', tax: l.taxPct ? String(l.taxPct) : '', accountId: l.accountId });
const toLine = (l: LineDraft): InvoiceLine => ({ description: l.description.trim(), qty: Number(l.qty) || 0, unitPrice: parseMoney(l.price) ?? 0, discountPct: Number(l.discount) || 0, taxPct: Number(l.tax) || 0, accountId: l.accountId });

const LineEditor: React.FC<{ lines: LineDraft[]; onChange: (lines: LineDraft[]) => void }> = ({ lines, onChange }) => {
  const { view } = useWorkspace();
  const set = (i: number, change: Partial<LineDraft>) => onChange(lines.map((l, k) => (k === i ? { ...l, ...change } : l)));
  return (
    <div className="ob-lines">
      {lines.map((l, i) => (
        <div key={i} className="ob-line">
          <Field label="What is it for?"><Input value={l.description} onChange={(e) => set(i, { description: e.target.value })} /></Field>
          <Field label="Quantity"><Input inputMode="decimal" value={l.qty} onChange={(e) => set(i, { qty: e.target.value })} /></Field>
          <Field label="Price each"><Input inputMode="decimal" value={l.price} onChange={(e) => set(i, { price: e.target.value })} /></Field>
          <Field label="Discount %"><Input inputMode="decimal" value={l.discount} onChange={(e) => set(i, { discount: e.target.value })} placeholder="0" /></Field>
          <Field label="VAT %"><Input inputMode="decimal" value={l.tax} onChange={(e) => set(i, { tax: e.target.value })} placeholder="0" /></Field>
          <Field label="Counts as"><Select value={l.accountId} onChange={(e) => set(i, { accountId: e.target.value })}>{view.accounts.filter((a) => a.type === 'revenue' && a.group === 'Revenue').map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select></Field>
          <div className="ob-line-end"><strong className="ob-num">{money(lineTotals(toLine(l)).total)}</strong>{lines.length > 1 && <Button size="sm" tone="quiet" icon={Trash2} aria-label={`Remove line ${i + 1}`} onClick={() => onChange(lines.filter((_, k) => k !== i))} />}</div>
        </div>
      ))}
      <Button size="sm" tone="quiet" icon={Plus} onClick={() => onChange([...lines, { ...lines[lines.length - 1], description: '', qty: '1', price: '', discount: '' }])}>Add a line</Button>
    </div>
  );
};

/** Editor with the finished document beside it, so nothing is a surprise when it prints. */
const InvoiceForm: React.FC<{ open: boolean; onClose: () => void; invoice?: Invoice; customerId?: string }> = ({ open, onClose, invoice, customerId }) => {
  const { view, me, act, filters } = useWorkspace();
  const go = useOrgNavigate();
  const units = view.units.filter((u) => u.id !== view.org.sharedUnitId);
  const blank = (): Invoice => {
    const customer = view.customers.find((c) => c.id === customerId);
    return {
      id: '', number: '', unitId: customer?.unitId ?? (filters.unitId !== 'all' && filters.unitId !== view.org.sharedUnitId ? filters.unitId : units[0]?.id ?? ''), customerId: customerId ?? '', issueDate: today(), dueDate: addDays(today(), 21), status: 'draft',
      currency: 'NGN', fxRate: 1, lines: [], recognition: 'immediate', notes: '', creditNotes: [], createdBy: me.id, history: [],
    };
  };
  const [draft, setDraft] = useState<Invoice>(invoice ?? blank());
  const [lines, setLines] = useState<LineDraft[]>([]);
  useEffect(() => {
    if (!open) return;
    const start = invoice ?? blank();
    setDraft(start);
    setLines(start.lines.length ? start.lines.map(toDraft) : [{ description: '', qty: '1', price: '', discount: '', tax: '', accountId: defaultAccount(units.find((u) => u.id === start.unitId)) }]);
    // Filled once, when the form opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const set = (change: Partial<Invoice>) => setDraft((prev) => ({ ...prev, ...change }));
  const unit = units.find((u) => u.id === draft.unitId);
  const built = { ...draft, lines: lines.map(toLine) };
  const save = (issue: boolean) => {
    const id = draft.id || uid('inv');
    const ok = act(issue ? 'Issued an invoice' : 'Saved a draft invoice', view.customers.find((c) => c.id === draft.customerId)?.name ?? '', (data, context) => {
      const saved = saveInvoice({ ...built, id })(data, context);
      return issue ? issueInvoice(id)(saved, context) : saved;
    }, issue ? 'Issued. Download or print it to send' : 'Draft saved');
    if (!ok) return;
    onClose();
    go(`finance/invoices/${id}`);
  };
  return (
    <Modal open={open} onClose={onClose} title={invoice ? `Edit ${invoice.number}` : 'New invoice'} wide footer={<><Button onClick={() => save(false)}>Save draft</Button><Button tone="ink" onClick={() => save(true)}>Issue invoice</Button></>}>
      <div className="ob-invoice-form">
        <div className="ob-column">
          <div className="ob-form">
            <Field label="From"><Select value={draft.unitId} onChange={(e) => set({ unitId: e.target.value, customerId: '' })}>{units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></Field>
            <Field label="Customer"><Select value={draft.customerId} onChange={(e) => set({ customerId: e.target.value })}><option value="">Choose a customer</option>{view.customers.filter((c) => c.unitId === draft.unitId && c.stage !== 'Churned').map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
            <Field label="Invoice date"><Input type="date" value={draft.issueDate} onChange={(e) => e.target.value && set({ issueDate: e.target.value })} /></Field>
            <Field label="Due"><Input type="date" value={draft.dueDate} onChange={(e) => e.target.value && set({ dueDate: e.target.value })} /></Field>
            <Field label="Earned" hint="A term spreads the revenue over its months."><Select value={draft.recognition} onChange={(e) => set({ recognition: e.target.value as Invoice['recognition'] })}><option value="immediate">All at once</option><option value="term">Over a term</option></Select></Field>
            {draft.recognition === 'term' && <><Field label="Term starts"><Input type="date" value={draft.termStart ?? ''} onChange={(e) => set({ termStart: e.target.value })} /></Field><Field label="Term ends"><Input type="date" value={draft.termEnd ?? ''} onChange={(e) => set({ termEnd: e.target.value })} /></Field></>}
          </div>
          <LineEditor lines={lines} onChange={setLines} />
          <Field label="Note to the customer"><TextArea rows={2} value={draft.notes} onChange={(e) => set({ notes: e.target.value })} /></Field>
        </div>
        <div className="ob-invoice-preview" aria-label="Preview"><InvoicePaper invoice={{ ...built, number: draft.number || invoiceNumber(view, draft.unitId, draft.issueDate) }} unit={unit} customer={view.customers.find((c) => c.id === draft.customerId)} /></div>
      </div>
    </Modal>
  );
};

/** One draft for every chosen customer, using the quantity on each account. */
const BulkForm: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const { view, act } = useWorkspace();
  const units = view.units.filter((u) => u.id !== view.org.sharedUnitId);
  const [unitId, setUnitId] = useState(units[0]?.id ?? '');
  const [skip, setSkip] = useState<string[]>([]);
  const [term, setTerm] = useState({ start: '2027-01-11', end: '2027-04-30', due: addDays(today(), 28), what: 'SchoolPaddi subscription, per student per term', price: '2800' });
  const people = view.customers.filter((c) => c.unitId === unitId && (c.stage === 'Active' || c.stage === 'At risk'));
  const chosen = people.filter((c) => !skip.includes(c.id));
  const price = parseMoney(term.price) ?? 0;
  const last = (customerId: string) => view.invoices.filter((i) => i.customerId === customerId && i.status !== 'void').sort((a, b) => b.issueDate.localeCompare(a.issueDate))[0];
  const priceFor = (customerId: string) => last(customerId)?.lines[0]?.unitPrice ?? price;
  const save = () => {
    const ok = act('Created draft invoices', plural(chosen.length, 'customer'), (data, context) => {
      if (!chosen.length) throw new ActionError('Choose at least one customer.');
      return chosen.reduce((next, c) => {
        if (next.invoices.some((i) => i.customerId === c.id && i.termStart === term.start && i.status !== 'void')) throw new ActionError(`${c.name} already has an invoice for this term. Untick them first.`);
        return saveInvoice({
          id: uid('inv'), number: '', unitId, customerId: c.id, issueDate: today(), dueDate: term.due, status: 'draft', currency: 'NGN', fxRate: 1, recognition: 'term', termStart: term.start, termEnd: term.end, notes: '', creditNotes: [], createdBy: context.me.id, history: [],
          lines: [{ description: term.what, qty: c.quantity, unitPrice: priceFor(c.id), discountPct: 0, taxPct: 0, accountId: defaultAccount(units.find((u) => u.id === unitId)) }],
        })(next, context);
      }, data);
    }, `${plural(chosen.length, 'draft')} created. Check them, then issue`);
    if (ok) onClose();
  };
  return (
    <Modal open={open} onClose={onClose} title="Invoice a whole term" note="Makes drafts only. Nothing reaches a customer until you issue it." wide footer={<><Button onClick={onClose}>Cancel</Button><Button tone="ink" onClick={save}>Create {plural(chosen.length, 'draft')}</Button></>}>
      <div className="ob-form">
        <Field label="Unit"><Select value={unitId} onChange={(e) => { setUnitId(e.target.value); setSkip([]); }}>{units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></Field>
        <Field label="Due"><Input type="date" value={term.due} onChange={(e) => setTerm({ ...term, due: e.target.value })} /></Field>
        <Field label="Term starts"><Input type="date" value={term.start} onChange={(e) => setTerm({ ...term, start: e.target.value })} /></Field>
        <Field label="Term ends"><Input type="date" value={term.end} onChange={(e) => setTerm({ ...term, end: e.target.value })} /></Field>
        <Field label="Description" wide><Input value={term.what} onChange={(e) => setTerm({ ...term, what: e.target.value })} /></Field>
        <Field label="Price for customers with no earlier invoice" wide><Input inputMode="decimal" value={term.price} onChange={(e) => setTerm({ ...term, price: e.target.value })} /></Field>
      </div>
      <ul className="ob-pick">
        {people.map((c) => <li key={c.id}><Tick checked={!skip.includes(c.id)} label={c.name} onChange={() => setSkip((prev) => (prev.includes(c.id) ? prev.filter((x) => x !== c.id) : [...prev, c.id]))} /><span>{c.name}<small>{c.quantity.toLocaleString('en-NG')} at {money(priceFor(c.id))}</small></span><span className="ob-num">{money(c.quantity * priceFor(c.id))}</span></li>)}
      </ul>
      {people.length === 0 && <p className="ob-muted">This unit has no active customers.</p>}
    </Modal>
  );
};

const Invoices: React.FC = () => {
  const { view, can, inUnit, paid, act, filters } = useWorkspace();
  const go = useOrgNavigate();
  const [status, setStatus] = useParam('status', 'all');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulk, setBulk] = useState(false);
  const manage = can('invoice.manage');
  const [creating, setCreating] = useCreateFlag(manage);
  const name = (i: Invoice) => view.customers.find((c) => c.id === i.customerId)?.name ?? '';
  const own = view.invoices.filter((i) => inUnit(i.unitId) && (filters.currency === 'all' || i.currency === filters.currency));
  const shown = own
    .filter((i) => status === 'all' || (status === 'open' ? invoiceState(i, paid).outstanding > 0 : invoiceState(i, paid).status === status))
    .filter((i) => `${i.number} ${name(i)}`.toLowerCase().includes(query.trim().toLowerCase()));
  const issued = own.filter((i) => i.status === 'issued');
  const totals = issued.map((i) => invoiceState(i, paid));
  const sum = (key: 'total' | 'received' | 'outstanding') => totals.reduce((n, s) => n + s[key], 0);
  const aging = agingOf(own, paid);
  const chosen = own.filter((i) => selected.has(i.id));
  const drafts = chosen.filter((i) => i.status === 'draft' || i.status === 'approved');
  const late = chosen.filter((i) => invoiceState(i, paid).daysLate > 0);

  const columns: Column<Invoice>[] = [
    { id: 'who', label: 'Customer', cell: (i) => <span className="ob-cell-two">{name(i)}<small>{i.number}</small></span>, sort: name },
    { id: 'unit', label: 'Unit', cell: (i) => <UnitTag id={i.unitId} />, minor: true },
    { id: 'issued', label: 'Date', cell: (i) => day(i.issueDate), sort: (i) => i.issueDate, minor: true },
    { id: 'due', label: 'Due', cell: (i) => { const s = invoiceState(i, paid); return s.daysLate ? <span className="ob-due is-late">{plural(s.daysLate, 'day')} late</span> : day(i.dueDate); }, sort: (i) => i.dueDate },
    { id: 'status', label: 'Status', cell: (i) => <Badge>{invoiceState(i, paid).status}</Badge>, sort: (i) => invoiceState(i, paid).status },
    { id: 'owed', label: 'Still owed', align: 'end', cell: (i) => { const s = invoiceState(i, paid); return s.outstanding ? money(s.outstanding, i.currency) : <span className="ob-muted">None</span>; }, sort: (i) => invoiceState(i, paid).outstanding },
    { id: 'total', label: 'Total', align: 'end', cell: (i) => money(invoiceTotals(i).total, i.currency), sort: (i) => invoiceTotals(i).total },
  ];
  const chase = () => {
    const ok = act('Asked for overdue invoices to be chased', plural(late.length, 'invoice'), (data, context) => {
      const fresh = late.filter((i) => !data.tasks.some((t) => t.source === i.number && t.status !== 'Done'));
      if (!fresh.length) throw new ActionError('Each of these already has an open follow-up task.');
      return { ...data, tasks: [...fresh.map((i) => ({ id: uid('k'), title: `Chase ${name(i)} for ${i.number}`, description: `${money(invoiceState(i, paid).outstanding)} is late. Call first, then send the invoice again.`, unitId: i.unitId, assigneeId: data.customers.find((c) => c.id === i.customerId)?.ownerId ?? context.me.id, createdBy: context.me.id, status: 'Ready' as const, priority: 'High' as const, due: addDays(today(), 1), estimateHours: 1, actualHours: 0, dependsOn: [], subtasks: [], acceptance: [], comments: [], source: i.number, history: [{ at: context.now, by: context.me.id, text: `Created from ${i.number}` }] })), ...data.tasks] };
    }, 'Follow-up tasks created for each account owner');
    if (ok) setSelected(new Set());
  };
  const exportCsv = () => download('invoices.csv', toCsv([['Number', 'Customer', 'Unit', 'Date', 'Due', 'Status', 'Currency', 'Total', 'Paid', 'Credited', 'Still owed', 'Days late'], ...(chosen.length ? chosen : shown).map((i) => { const s = invoiceState(i, paid); return [i.number, name(i), view.units.find((u) => u.id === i.unitId)?.name ?? '', i.issueDate, i.dueDate, s.status, i.currency, s.total / 100, s.received / 100, s.credited / 100, s.outstanding / 100, s.daysLate]; })]));

  return (
    <Page title="Invoices" lead="What you have billed, what has come in, and who to call today." aside={<>{can('export') && <Button icon={Download} onClick={exportCsv}>CSV</Button>}{manage && <Button icon={CopyPlus} onClick={() => setBulk(true)}>Invoice a term</Button>}{manage && <Button tone="ink" icon={Plus} onClick={() => setCreating(true)}>New invoice</Button>}</>}>
      <>
        <Stats>
          <Stat label="Billed" value={moneyShort(sum('total'))} note={plural(issued.length, 'issued invoice')} />
          <Stat label="Collected" value={moneyShort(sum('received'))} note={sum('total') ? `${Math.round((sum('received') / sum('total')) * 100)}% of what was billed` : undefined} />
          <Stat label="Still owed" value={moneyShort(sum('outstanding'))} note={plural(totals.filter((s) => s.outstanding).length, 'invoice')} />
          <Stat label="Late" value={moneyShort(aging.slice(1).reduce((a, b) => a + b, 0))} note={plural(totals.filter((s) => s.daysLate).length, 'invoice')} />
        </Stats>
        <Panel title="By how late it is"><div className="ob-aging"><Bars format={moneyShort} rows={AGING_BUCKETS.map((label, i) => ({ id: label, label, value: aging[i], color: i === 0 ? 'var(--series-rest)' : 'var(--series-ink)' }))} /></div></Panel>
      </>
      <div className="ob-toolbar">
        <Segmented label="Status" value={status} onChange={(s) => { setStatus(s); setSelected(new Set()); }} options={[{ id: 'all', label: 'All' }, { id: 'open', label: 'Owed' }, ...STATUSES.filter((s) => own.some((i) => invoiceState(i, paid).status === s)).map((s) => ({ id: s as string, label: s as string, count: own.filter((i) => invoiceState(i, paid).status === s).length }))]} />
        <SearchBox value={query} onChange={setQuery} placeholder="Customer or number" />
      </div>
      {chosen.length > 0 && (
        <Notice action={<span className="ob-actions">{drafts.length > 0 && <Button size="sm" tone="ink" icon={Send} onClick={() => { if (act('Issued invoices', plural(drafts.length, 'invoice'), (data, context) => drafts.reduce((next, i) => issueInvoice(i.id)(next, context), data), `${plural(drafts.length, 'invoice')} issued`)) setSelected(new Set()); }}>Issue {drafts.length}</Button>}{late.length > 0 && <Button size="sm" icon={BellRing} onClick={chase}>Chase {late.length}</Button>}<Button size="sm" tone="quiet" onClick={() => setSelected(new Set())}>Clear</Button></span>}>
          {plural(chosen.length, 'invoice')} chosen, {money(chosen.reduce((n, i) => n + invoiceTotals(i).total, 0))}
        </Notice>
      )}
      <DataTable label="Invoices" rows={shown} columns={columns} rowId={(i) => i.id} onOpen={(i) => go(`finance/invoices/${i.id}`)} initialSort={{ id: 'issued', desc: true }} selected={manage ? selected : undefined} onSelect={manage ? (id) => setSelected((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; }) : undefined} empty={<Empty icon={Receipt} title="No invoices match">Try another status, or clear the search.</Empty>} />
      <InvoiceForm open={creating} onClose={() => setCreating(false)} />
      <BulkForm open={bulk} onClose={() => setBulk(false)} />
    </Page>
  );
};

export const InvoiceDetail: React.FC = () => {
  const { id = '' } = useParams();
  const { view, can, act, paid, unit, personName } = useWorkspace();
  const { to } = useOrgPath();
  const [mode, setMode] = useState<'edit' | 'pay' | 'credit' | 'void' | null>(null);
  const [credit, setCredit] = useState({ amount: '', reason: '' });
  const invoice = view.invoices.find((i) => i.id === id);
  if (!invoice) return <Page title="Invoice"><Empty icon={Receipt} title="This invoice is not available" action={<LinkButton to={to('finance/invoices')}>All invoices</LinkButton>}>It may belong to a unit you cannot open.</Empty></Page>;
  const s = invoiceState(invoice, paid);
  const customer = view.customers.find((c) => c.id === invoice.customerId);
  const payments = view.transactions.filter((t) => t.allocations.some((a) => a.invoiceId === id));
  const schedule = recognitionSchedule(invoice);
  const manage = can('invoice.manage');
  const draft = invoice.status === 'draft' || invoice.status === 'approved';
  const stamp = s.status === 'Paid' ? 'Paid' : s.status === 'Void' ? 'Void' : s.status === 'Draft' ? 'Draft' : s.status === 'Overdue' ? 'Overdue' : undefined;
  return (
    <Page
      title={invoice.number}
      lead={`${customer?.name ?? ''}, ${money(s.total, invoice.currency)}`}
      aside={<><LinkButton tone="quiet" icon={ArrowLeft} to={to('finance/invoices')}>Invoices</LinkButton><Button icon={Printer} onClick={() => window.print()}>Print or save PDF</Button>{manage && draft && <Button icon={Pencil} onClick={() => setMode('edit')}>Edit</Button>}{manage && draft && <Button tone="ink" icon={Send} onClick={() => act('Issued an invoice', invoice.number, issueInvoice(id), 'Issued')}>Issue</Button>}{can('finance.record') && s.outstanding > 0 && <Button tone="ink" icon={Banknote} onClick={() => setMode('pay')}>Record payment</Button>}</>}
    >
      <div className="ob-split">
        <InvoicePaper invoice={invoice} unit={unit(invoice.unitId)} customer={customer} received={s.received} credited={s.credited} stamp={stamp} />
        <div className="ob-column">
          <Panel>
            <Facts items={[['Status', <Badge key="b">{s.status}</Badge>], ['Still owed', money(s.outstanding, invoice.currency)], ['Customer', customer ? <Link key="c" className="ob-link" to={to(`customers/${customer.id}`)}>{customer.name}</Link> : 'Unknown'], ['Created by', personName(invoice.createdBy)], ['Issued by', invoice.approvedBy ? personName(invoice.approvedBy) : 'Not issued']]} />
            {invoice.voidReason && <Notice>Voided: {invoice.voidReason}</Notice>}
            {manage && invoice.status === 'issued' && <div className="ob-actions" style={{ marginTop: '1rem' }}>{s.outstanding > 0 && <Button size="sm" icon={FileMinus} onClick={() => { setCredit({ amount: '', reason: '' }); setMode('credit'); }}>Credit note</Button>}{s.received === 0 && <Button size="sm" tone="quiet" onClick={() => setMode('void')}>Void</Button>}</div>}
          </Panel>
          <Panel title="Payments">
            {payments.length ? <RowList>{payments.map((t) => <Row key={t.id} title={t.receiptNo ?? t.ref} detail={`${day(t.occurredAt)}, ${t.channel}`} to={t.receiptNo ? to(`finance/receipts/${t.id}`) : to(`finance/transactions?open=${t.id}`)} end={<>{t.status !== 'posted' && t.status !== 'reconciled' && <TxBadge tx={t} />}<span className="ob-num">{money(t.allocations.find((a) => a.invoiceId === id)?.amount ?? 0, t.currency)}</span></>} />)}</RowList> : <p className="ob-muted">{can('ledger.view') || s.received === 0 ? 'Nothing received yet.' : `${money(s.received, invoice.currency)} received. Your role does not show the payments.`}</p>}
            {invoice.creditNotes.map((n) => <Row key={n.id} title={`Credit note ${n.number}`} detail={`${day(n.date)}, ${n.reason}`} end={<span className="ob-num">{money(n.amount, invoice.currency)}</span>} />)}
          </Panel>
          {schedule.length > 0 && (
            <Panel title="When it is earned" note="The invoice is paid once, and the revenue counts month by month">
              <Bars format={(v) => money(v, invoice.currency)} rows={schedule.map((step) => ({ id: step.period, label: monthName(step.period), value: step.amount, color: step.period <= today().slice(0, 7) ? 'var(--series-ink)' : 'var(--series-rest)' }))} />
            </Panel>
          )}
          <Panel title="Online payment"><p className="ob-muted">Card payment links are off in this phase. Customers pay by transfer and you record it here.</p><p><Button size="sm" icon={CreditCard} disabled>Paystack link</Button></p></Panel>
          <Panel title="History"><Timeline items={invoice.history} format={dateTime} /></Panel>
        </div>
      </div>
      <InvoiceForm open={mode === 'edit'} onClose={() => setMode(null)} invoice={invoice} />
      <TxForm open={mode === 'pay'} onClose={() => setMode(null)} title={`Record a payment for ${invoice.number}`} preset={{ kind: 'receipt', customerId: invoice.customerId, counterparty: customer?.name ?? '', amount: s.outstanding, memo: `Payment for ${invoice.number}`, allocations: [{ invoiceId: id, amount: s.outstanding }] }} />
      <Modal open={mode === 'credit'} onClose={() => setMode(null)} title="Add a credit note" note="Lowers what the customer owes. The invoice itself does not change." footer={<><Button onClick={() => setMode(null)}>Cancel</Button><Button tone="ink" onClick={() => { if (act('Added a credit note', invoice.number, creditInvoice(id, parseMoney(credit.amount) ?? 0, credit.reason), 'Credit note added')) setMode(null); }}>Add credit note</Button></>}>
        <div className="ob-form"><Field label="Amount" hint={`Up to ${money(s.outstanding, invoice.currency)}`} wide><Input inputMode="decimal" value={credit.amount} onChange={(e) => setCredit({ ...credit, amount: e.target.value })} /></Field><Field label="Reason" wide><TextArea value={credit.reason} onChange={(e) => setCredit({ ...credit, reason: e.target.value })} /></Field></div>
      </Modal>
      <ReasonDialog open={mode === 'void'} onClose={() => setMode(null)} title={`Void ${invoice.number}?`} note="The number is kept and never used again, so there are no gaps to explain later." confirm="Void invoice" danger onConfirm={(reason) => act('Voided an invoice', `${invoice.number}: ${reason}`, voidInvoice(id, reason), 'Voided')} />
    </Page>
  );
};

export default Invoices;
