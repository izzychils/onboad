import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, Contact, Download, GitMerge, Kanban, List, Plus, Receipt, Trash2 } from 'lucide-react';
import { ActionError, useWorkspace } from '../../../context/WorkspaceContext';
import type { Customer, Stage, TenantData } from '../../../types/workspace';
import { invoiceState } from '../../../lib/finance';
import { toCsv } from '../../../lib/csv';
import { addDays, dateTime, day, daysAway, daysBetween, download, money, moneyShort, patch, plural, relativeDay, today, uid } from '../../../lib/format';
import { useCreateFlag, useOrgNavigate, useOrgPath } from '../../../lib/hooks';
import { DataTable, type Column } from '../../../components/ui/DataTable';
import { Avatar, Badge, Button, Empty, Facts, Field, Input, LinkButton, Notice, Page, Panel, PersonChip, Pill, Row, RowList, SearchBox, Segmented, Select, Stat, Stats, UnitTag, rise, stagger, useParam, type Tone } from '../../../components/ui/kit';
import { Modal, ReasonDialog } from '../../../components/ui/overlay';
import { TaskForm } from '../../../components/work/TaskParts';

const STAGES: Stage[] = ['Lead', 'Contacted', 'Demo', 'Trial', 'Active', 'At risk', 'Churned'];

/** Fixed rules, shown in full, so a score is never a mystery. */
export const healthOf = (customer: Customer, view: TenantData, paid: Map<string, number>): { label: string; tone: Tone; reasons: string[] } => {
  const reasons: string[] = [];
  if (customer.stage === 'Churned') return { label: 'Left', tone: 'neutral', reasons: [customer.lossReason ?? 'No longer a customer'] };
  const late = view.invoices.filter((i) => i.customerId === customer.id).map((i) => invoiceState(i, paid).daysLate).filter(Boolean);
  const urgent = view.tickets.filter((t) => t.customerId === customer.id && t.severity !== 'Minor' && t.status !== 'Closed' && t.status !== 'Resolved').length;
  const quiet = daysBetween(customer.lastContact, today());
  if (late.length) reasons.push(`${plural(late.length, 'invoice')} late, the oldest by ${Math.max(...late)} days`);
  if (urgent) reasons.push(`${plural(urgent, 'serious support case')} open`);
  if (quiet > 21) reasons.push(`No contact for ${quiet} days`);
  if (customer.nextFollowUp && customer.nextFollowUp < today()) reasons.push('A follow-up was missed');
  if (customer.stage === 'At risk') reasons.push('Marked at risk by the team');
  if (reasons.length === 0) return { label: 'Healthy', tone: 'good', reasons: ['Paid up, no serious cases and recent contact'] };
  return reasons.length >= 2 ? { label: 'Needs help', tone: 'bad', reasons } : { label: 'Watch', tone: 'warn', reasons };
};

const HealthBadge: React.FC<{ customer: Customer }> = ({ customer }) => {
  const { view, paid } = useWorkspace();
  const h = healthOf(customer, view, paid);
  return <span title={h.reasons.join('. ')}><Badge tone={h.tone}>{h.label}</Badge></span>;
};

const similar = (a: string, b: string) => {
  const clean = (s: string) => s.toLowerCase().replace(/\b(ltd|limited|school|college|academy|the)\b/g, '').replace(/[^a-z0-9]/g, '');
  const [x, y] = [clean(a), clean(b)];
  return x.length > 2 && (x === y || (x.length > 4 && y.includes(x)) || (y.length > 4 && x.includes(y)));
};

/** Asks for a reason before someone is marked as lost. */
const useStage = () => {
  const { act } = useWorkspace();
  const [losing, setLosing] = useState<Customer | null>(null);
  const move = (customer: Customer, stage: Stage) => {
    if (stage === customer.stage) return;
    if (stage === 'Churned') return setLosing(customer);
    act('Moved a customer', `${customer.name} to ${stage}`, (data) => ({ ...data, customers: patch(data.customers, customer.id, { stage, lossReason: undefined }) }), `Moved to ${stage}`);
  };
  const dialog = <ReasonDialog open={losing !== null} onClose={() => setLosing(null)} title={`Why did ${losing?.name ?? 'they'} leave?`} note="The reason feeds the team's review, so be specific." confirm="Mark as churned" onConfirm={(reason) => losing && act('Marked a customer as churned', `${losing.name}: ${reason}`, (data) => ({ ...data, customers: patch(data.customers, losing.id, { stage: 'Churned', lossReason: reason }) }), 'Marked as churned')} />;
  return { move, dialog };
};

const CustomerForm: React.FC<{ open: boolean; onClose: () => void; customer?: Customer }> = ({ open, onClose, customer }) => {
  const { view, me, act, filters } = useWorkspace();
  const go = useOrgNavigate();
  const empty = (): Customer => ({
    id: '', name: '', legalName: '', type: 'Business', unitId: filters.unitId !== 'all' ? filters.unitId : view.units[0]?.id ?? '', stage: 'Lead', location: '', contacts: [{ id: uid('ct'), name: '', role: '', email: '', phone: '' }], ownerId: me.id, source: 'Referral',
    priority: 'Normal', tags: [], plan: '', quantity: 1, billingPeriod: 'Per term', renewalDate: addDays(today(), 90), lastContact: today(), nextFollowUp: addDays(today(), 3), consent: false, notes: [],
  });
  const [draft, setDraft] = useState<Customer>(customer ?? empty());
  useEffect(() => {
    if (open) setDraft(customer ?? empty());
    // Filled once, when the form opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const set = (change: Partial<Customer>) => setDraft((prev) => ({ ...prev, ...change }));
  const contact = draft.contacts[0];
  const setContact = (change: Partial<typeof contact>) => set({ contacts: [{ ...contact, ...change }, ...draft.contacts.slice(1)] });
  const twin = !customer && draft.name.trim().length > 2 ? view.customers.find((c) => similar(c.name, draft.name)) : undefined;
  const save = () => {
    const id = customer?.id ?? uid('cu');
    const ok = act(customer ? 'Edited a customer' : 'Added a customer', draft.name, (data) => {
      if (!draft.name.trim()) throw new ActionError('Enter the customer name.');
      if (!contact?.name.trim()) throw new ActionError('Add one person you can talk to.');
      if (contact.email && !/^\S+@\S+\.\S+$/.test(contact.email)) throw new ActionError('That email address looks incomplete.');
      const saved = { ...draft, id, name: draft.name.trim(), legalName: draft.legalName.trim() || draft.name.trim() };
      return { ...data, customers: customer ? patch(data.customers, id, saved) : [saved, ...data.customers] };
    }, customer ? 'Saved' : 'Customer added');
    if (!ok) return;
    onClose();
    if (!customer) go(`customers/${id}`);
  };
  return (
    <Modal open={open} onClose={onClose} title={customer ? 'Edit customer' : 'New customer'} wide footer={<><Button onClick={onClose}>Cancel</Button><Button tone="ink" onClick={save}>{customer ? 'Save changes' : 'Add customer'}</Button></>}>
      {twin && <Notice tone="warn" action={<Button size="sm" onClick={() => { onClose(); go(`customers/${twin.id}`); }}>Open {twin.name}</Button>}>This looks like {twin.name}, which you already have.</Notice>}
      <div className="ob-form">
        <Field label="Name"><Input value={draft.name} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="Registered name"><Input value={draft.legalName} onChange={(e) => set({ legalName: e.target.value })} /></Field>
        <Field label="Contact person"><Input value={contact?.name ?? ''} onChange={(e) => setContact({ name: e.target.value })} /></Field>
        <Field label="Their role"><Input value={contact?.role ?? ''} onChange={(e) => setContact({ role: e.target.value })} /></Field>
        <Field label="Email"><Input type="email" value={contact?.email ?? ''} onChange={(e) => setContact({ email: e.target.value })} /></Field>
        <Field label="Phone"><Input type="tel" value={contact?.phone ?? ''} onChange={(e) => setContact({ phone: e.target.value })} /></Field>
        <Field label="Location"><Input value={draft.location} onChange={(e) => set({ location: e.target.value })} /></Field>
        <Field label="How they found us"><Input value={draft.source} onChange={(e) => set({ source: e.target.value })} /></Field>
        <Field label="Unit"><Select value={draft.unitId} onChange={(e) => set({ unitId: e.target.value })}>{view.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></Field>
        <Field label="Account owner"><Select value={draft.ownerId} onChange={(e) => set({ ownerId: e.target.value })}>{view.members.filter((m) => m.status === 'active').map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
        <Field label="Plan"><Input value={draft.plan} onChange={(e) => set({ plan: e.target.value })} /></Field>
        <Field label="Quantity" hint="Students, seats or licences."><Input type="number" min={1} value={draft.quantity} onChange={(e) => set({ quantity: Math.max(1, Number(e.target.value) || 1) })} /></Field>
        <Field label="Renews on"><Input type="date" value={draft.renewalDate} onChange={(e) => set({ renewalDate: e.target.value })} /></Field>
        <Field label="Next follow-up"><Input type="date" value={draft.nextFollowUp} onChange={(e) => set({ nextFollowUp: e.target.value })} /></Field>
        <Field label="Tags" hint="Separate with commas."><Input value={draft.tags.join(', ')} onChange={(e) => set({ tags: e.target.value ? e.target.value.split(',').map((t) => t.trimStart()) : [] })} /></Field>
        <Field label="May we send them news?"><Select value={draft.consent ? 'yes' : 'no'} onChange={(e) => set({ consent: e.target.value === 'yes' })}><option value="no">No, only about their account</option><option value="yes">Yes, they agreed</option></Select></Field>
      </div>
    </Modal>
  );
};

const Customers: React.FC = () => {
  const { view, can, inUnit, paid, personName } = useWorkspace();
  const go = useOrgNavigate();
  const { to } = useOrgPath();
  const manage = can('customers.manage');
  const [layout, setLayout] = useParam('view', 'pipeline');
  const [stage, setStage] = useParam('stage', 'all');
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useCreateFlag(manage);
  const [over, setOver] = useState('');
  const { move, dialog } = useStage();
  const own = view.customers.filter((c) => inUnit(c.unitId));
  const shown = own.filter((c) => (stage === 'all' || c.stage === stage) && `${c.name} ${c.location} ${c.tags.join(' ')} ${c.contacts.map((x) => x.name).join(' ')}`.toLowerCase().includes(query.trim().toLowerCase()));
  const billed = (id: string) => view.invoices.filter((i) => i.customerId === id && i.status === 'issued').reduce((n, i) => n + invoiceState(i, paid).total, 0);
  const active = own.filter((c) => c.stage === 'Active' || c.stage === 'At risk');
  const renewing = active.filter((c) => { const d = daysBetween(today(), c.renewalDate); return d >= 0 && d <= 45; });
  const followUps = own.filter((c) => c.stage !== 'Churned' && c.nextFollowUp <= today());
  const columns: Column<Customer>[] = [
    { id: 'name', label: 'Customer', cell: (c) => <span className="ob-cell-two">{c.name}<small>{c.location}</small></span>, sort: (c) => c.name },
    { id: 'unit', label: 'Unit', cell: (c) => <UnitTag id={c.unitId} />, minor: true },
    { id: 'stage', label: 'Stage', cell: (c) => <Badge>{c.stage}</Badge>, sort: (c) => STAGES.indexOf(c.stage) },
    { id: 'health', label: 'Health', cell: (c) => <HealthBadge customer={c} /> },
    { id: 'owner', label: 'Owner', cell: (c) => <PersonChip id={c.ownerId} />, sort: (c) => personName(c.ownerId), minor: true },
    { id: 'follow', label: 'Follow up', cell: (c) => (c.stage === 'Churned' ? '-' : <span className={`ob-due ${c.nextFollowUp < today() ? 'is-late' : ''}`}>{relativeDay(c.nextFollowUp)}</span>), sort: (c) => c.nextFollowUp },
    ...(can('invoice.view') ? [{ id: 'billed', label: 'Billed', align: 'end' as const, cell: (c: Customer) => money(billed(c.id)), sort: (c: Customer) => billed(c.id) }] : []),
  ];
  const exportCsv = () => download('customers.csv', toCsv([['Name', 'Stage', 'Unit', 'Owner', 'Contact', 'Email', 'Phone', 'Location', 'Plan', 'Quantity', 'Renews', 'Next follow-up', 'Tags'], ...shown.map((c) => [c.name, c.stage, view.units.find((u) => u.id === c.unitId)?.name ?? '', personName(c.ownerId), c.contacts[0]?.name ?? '', c.contacts[0]?.email ?? '', c.contacts[0]?.phone ?? '', c.location, c.plan, c.quantity, c.renewalDate, c.nextFollowUp, c.tags.join('; ')])]));

  return (
    <Page title="Customers" lead="From the first conversation to renewal, with money and support in the same place." aside={<>{can('export') && <Button icon={Download} onClick={exportCsv}>CSV</Button>}{manage && <Button tone="ink" icon={Plus} onClick={() => setCreating(true)}>New customer</Button>}</>}>
      <Stats>
        <Stat label="Active" value={String(active.length)} note={`${active.filter((c) => c.stage === 'At risk').length} at risk`} />
        <Stat label="In conversation" value={String(own.filter((c) => ['Lead', 'Contacted', 'Demo', 'Trial'].includes(c.stage)).length)} note="Lead to trial" />
        <Stat label="Renewing soon" value={String(renewing.length)} note="Within 45 days" />
        <Stat label="To follow up" value={String(followUps.length)} note="Due today or late" />
      </Stats>
      <div className="ob-toolbar">
        <Segmented label="Layout" value={layout} onChange={setLayout} options={[{ id: 'pipeline', label: 'Pipeline', icon: Kanban }, { id: 'list', label: 'List', icon: List }]} />
        <SearchBox value={query} onChange={setQuery} placeholder="Name, contact, city or tag" />
        {layout === 'list' && <Select aria-label="Stage" value={stage} onChange={(e) => setStage(e.target.value)}><option value="all">Every stage</option>{STAGES.map((s) => <option key={s}>{s}</option>)}</Select>}
      </div>
      {shown.length === 0 ? <Empty icon={Contact} title="No customers match">Try another word or stage.</Empty> : layout === 'list' ? (
        <DataTable label="Customers" rows={shown} columns={columns} rowId={(c) => c.id} onOpen={(c) => go(`customers/${c.id}`)} initialSort={{ id: 'follow' }} />
      ) : (
        <motion.div className="ob-board" style={{ '--cols': STAGES.length } as React.CSSProperties} variants={stagger} tabIndex={0} aria-label="Customer pipeline">
          {STAGES.map((s) => {
            const list = shown.filter((c) => c.stage === s);
            return (
              <motion.section key={s} variants={rise} aria-label={s} className={`ob-board-col ${over === s ? 'is-over' : ''}`} onDragOver={(e) => { if (manage) { e.preventDefault(); setOver(s); } }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(''); }} onDrop={(e) => { e.preventDefault(); setOver(''); const c = own.find((x) => x.id === e.dataTransfer.getData('text/customer')); if (c && manage) move(c, s); }}>
                <h3>{s}<em>{list.length}</em></h3>
                <ul>
                  {list.map((c) => (
                    <motion.li key={c.id} layoutId={`cust-${c.id}`} transition={{ type: 'spring', stiffness: 420, damping: 36 }}>
                      <div draggable={manage} onDragStart={(e) => e.dataTransfer.setData('text/customer', c.id)}>
                        <Link className="ob-card" to={to(`customers/${c.id}`)} draggable={false}>
                          <span className="ob-card-title">{c.name}</span>
                          <small className="ob-muted">{c.plan || c.location}</small>
                          <span className="ob-card-foot"><Avatar name={personName(c.ownerId)} size="sm" /><HealthBadge customer={c} /></span>
                        </Link>
                      </div>
                    </motion.li>
                  ))}
                </ul>
                {list.length === 0 && <p className="ob-board-empty">Empty</p>}
              </motion.section>
            );
          })}
        </motion.div>
      )}
      <CustomerForm open={creating} onClose={() => setCreating(false)} />
      {dialog}
    </Page>
  );
};

export const CustomerDetail: React.FC = () => {
  const { id = '' } = useParams();
  const { view, me, can, act, paid, personName } = useWorkspace();
  const { to } = useOrgPath();
  const go = useOrgNavigate();
  const [editing, setEditing] = useState(false);
  const [merging, setMerging] = useState(false);
  const [into, setInto] = useState('');
  const [tasking, setTasking] = useState(false);
  const [note, setNote] = useState('');
  const [adding, setAdding] = useState(false);
  const [contact, setContact] = useState({ name: '', role: '', email: '', phone: '' });
  const { move, dialog } = useStage();
  const customer = view.customers.find((c) => c.id === id);
  if (!customer) return <Page title="Customer"><Empty icon={Contact} title="This customer is not available" action={<LinkButton to={to('customers')}>All customers</LinkButton>}>They may belong to a unit you cannot open, or were joined with another record.</Empty></Page>;
  const manage = can('customers.manage');
  const health = healthOf(customer, view, paid);
  const invoices = view.invoices.filter((i) => i.customerId === id && i.status !== 'void').sort((a, b) => b.issueDate.localeCompare(a.issueDate));
  const states = invoices.filter((i) => i.status === 'issued').map((i) => invoiceState(i, paid));
  const cases = view.tickets.filter((t) => t.customerId === id);
  const contracts = view.contracts.filter((c) => c.customerId === id);
  const events = view.projects.filter((p) => p.customerId === id);
  const files = view.files.filter((f) => !f.trashedAt && f.linked.some((l) => l.kind === 'customer' && l.id === id));
  const addNote = () => {
    if (!note.trim()) return;
    if (act('Added a customer note', customer.name, (data, context) => ({ ...data, customers: patch(data.customers, id, { notes: [...customer.notes, { id: uid('cn'), by: me.id, at: context.now, body: note.trim() }], lastContact: today() }) }), 'Note added')) setNote('');
  };
  const merge = () => {
    const other = view.customers.find((c) => c.id === into);
    if (!other) return;
    const ok = act('Joined two customer records', `${customer.name} into ${other.name}`, (data) => {
      const swap = <T extends { customerId?: string }>(list: T[]): T[] => list.map((x) => (x.customerId === id ? { ...x, customerId: other.id } : x));
      const target = data.customers.find((c) => c.id === other.id) ?? other;
      return {
        ...data,
        customers: patch(data.customers, other.id, { contacts: [...target.contacts, ...customer.contacts], notes: [...target.notes, ...customer.notes].sort((a, b) => a.at.localeCompare(b.at)), tags: Array.from(new Set([...target.tags, ...customer.tags])) }).filter((c) => c.id !== id),
        invoices: swap(data.invoices), transactions: swap(data.transactions), contracts: swap(data.contracts), projects: swap(data.projects), tickets: swap(data.tickets),
        files: data.files.map((f) => ({ ...f, linked: f.linked.map((l) => (l.kind === 'customer' && l.id === id ? { ...l, id: other.id } : l)) })),
      };
    }, 'Records joined');
    if (ok) go(`customers/${other.id}`);
  };
  return (
    <Page
      title={customer.name}
      lead={`${customer.plan || 'No plan yet'}, ${customer.location}`}
      aside={<><LinkButton tone="quiet" icon={ArrowLeft} to={to('customers')}>Customers</LinkButton>{manage && <Button icon={GitMerge} onClick={() => setMerging(true)}>Join</Button>}{manage && <Button onClick={() => setEditing(true)}>Edit</Button>}<Button tone="ink" icon={Plus} onClick={() => setTasking(true)}>Follow-up</Button></>}
    >
      <ol className="ob-stages" aria-label="Stage">
        {STAGES.map((s) => <li key={s}><button type="button" disabled={!manage} aria-pressed={customer.stage === s} className={customer.stage === s ? 'is-on' : STAGES.indexOf(s) < STAGES.indexOf(customer.stage) ? 'is-past' : ''} onClick={() => move(customer, s)}>{customer.stage === s && <motion.i layoutId="ob-stage-on" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}<span>{s}</span></button></li>)}
      </ol>
      <Stats>
        {can('invoice.view') && <Stat label="Billed" value={moneyShort(states.reduce((n, s) => n + s.total, 0))} note={plural(states.length, 'invoice')} />}
        {can('invoice.view') && <Stat label="Owes us" value={moneyShort(states.reduce((n, s) => n + s.outstanding, 0))} note={states.some((s) => s.daysLate) ? 'Some of it is late' : 'Nothing late'} />}
        <Stat label="Renews" value={day(customer.renewalDate)} note={daysAway(customer.renewalDate)} />
        <Stat label="Open cases" value={can('support.view') ? String(cases.filter((t) => t.status !== 'Closed' && t.status !== 'Resolved').length) : 'N/A'} note={can('support.view') ? `${cases.length} in total` : 'Your role does not show cases'} />
      </Stats>
      <div className="ob-split">
        <div className="ob-column">
          <Panel title="Notes" note={`Last contact ${day(customer.lastContact)}`}>
            {manage && <form className="ob-inline-form" onSubmit={(e) => { e.preventDefault(); addNote(); }}><Input aria-label="New note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="What did you talk about?" /><Button type="submit" size="sm" tone="ink" disabled={!note.trim()}>Add</Button></form>}
            {customer.notes.length === 0 ? <p className="ob-muted">No notes yet.</p> : <ul className="ob-comments">{[...customer.notes].reverse().map((n) => <li key={n.id}><Avatar name={personName(n.by)} size="sm" /><div><strong>{personName(n.by)}</strong> <small>{dateTime(n.at)}</small><p>{n.body}</p></div></li>)}</ul>}
          </Panel>
          {can('invoice.view') && <Panel title="Invoices" action={<Link className="ob-link" to={to('finance/invoices')}>All invoices</Link>}>{invoices.length ? <RowList>{invoices.slice(0, 6).map((i) => { const s = invoiceState(i, paid); return <Row key={i.id} lead={<Receipt size={17} aria-hidden />} title={i.number} detail={`Due ${day(i.dueDate)}`} to={to(`finance/invoices/${i.id}`)} end={<><Badge>{s.status}</Badge><span className="ob-num">{money(s.total, i.currency)}</span></>} />; })}</RowList> : <p className="ob-muted">Nothing billed yet.</p>}</Panel>}
          {can('support.view') && cases.length > 0 && <Panel title="Support cases"><RowList>{cases.map((t) => <Row key={t.id} title={t.title} detail={`${t.number}, ${day(t.createdAt)}`} to={to(`support?open=${t.id}`)} end={<Badge>{t.status}</Badge>} />)}</RowList></Panel>}
        </div>
        <div className="ob-column">
          <Panel title="Health"><div className="ob-health"><Badge tone={health.tone}>{health.label}</Badge><ul>{health.reasons.map((r) => <li key={r}>{r}</li>)}</ul><small>Worked out from late invoices, open cases, follow-ups and last contact.</small></div></Panel>
          <Panel title="People there" action={manage && <Button size="sm" tone="quiet" icon={Plus} aria-label="Add a contact" onClick={() => { setContact({ name: '', role: '', email: '', phone: '' }); setAdding(true); }} />}>
            <ul className="ob-contacts">{customer.contacts.map((c) => <li key={c.id}><Avatar name={c.name} title={false} /><div><strong>{c.name}</strong><small>{c.role}</small><small>{[c.email, c.phone].filter(Boolean).join(', ')}</small></div>{manage && customer.contacts.length > 1 && <Button size="sm" tone="quiet" icon={Trash2} aria-label={`Remove ${c.name}`} onClick={() => act('Removed a contact', `${c.name}, ${customer.name}`, (data) => ({ ...data, customers: patch(data.customers, id, { contacts: customer.contacts.filter((x) => x.id !== c.id) }) }), 'Contact removed')} />}</li>)}</ul>
          </Panel>
          <Panel title="Details">
            <Facts items={[['Unit', <UnitTag key="u" id={customer.unitId} />], ['Account owner', personName(customer.ownerId)], ['Quantity', customer.quantity.toLocaleString('en-NG')], ['Billed', customer.billingPeriod], ['Found us through', customer.source], ['Next follow-up', customer.stage === 'Churned' ? 'None' : day(customer.nextFollowUp)], ['News and offers', customer.consent ? 'Agreed to receive' : 'Do not send']]} />
            {customer.tags.length > 0 && <div className="ob-chips" style={{ marginTop: '0.9rem' }}>{customer.tags.map((t) => <Pill key={t}>{t}</Pill>)}</div>}
          </Panel>
          {contracts.length + events.length + files.length > 0 && <Panel title="Linked"><RowList>{contracts.map((c) => <Row key={c.id} title={c.title} detail={`Contract, ends ${day(c.expiryDate)}`} to={to(`contracts?open=${c.id}`)} />)}{events.map((p) => <Row key={p.id} title={p.name} detail={p.kind} to={to(`work/projects/${p.id}`)} />)}{files.map((f) => <Row key={f.id} title={f.title} detail={`Document, ${f.format}`} to={to(`documents/${f.cabinetId}?open=${f.id}`)} />)}</RowList></Panel>}
        </div>
      </div>
      <CustomerForm open={editing} onClose={() => setEditing(false)} customer={customer} />
      <TaskForm open={tasking} onClose={() => setTasking(false)} preset={{ title: `Follow up with ${customer.name}`, unitId: customer.unitId, assigneeId: customer.ownerId, source: customer.name }} />
      <Modal open={adding} onClose={() => setAdding(false)} title="Add a contact" footer={<><Button onClick={() => setAdding(false)}>Cancel</Button><Button tone="ink" onClick={() => { if (act('Added a contact', `${contact.name}, ${customer.name}`, (data) => { if (!contact.name.trim()) throw new ActionError('Enter their name.'); return { ...data, customers: patch(data.customers, id, { contacts: [...customer.contacts, { ...contact, id: uid('ct') }] }) }; }, 'Contact added')) setAdding(false); }}>Add contact</Button></>}>
        <div className="ob-form">{(['name', 'role', 'email', 'phone'] as const).map((k) => <Field key={k} label={{ name: 'Name', role: 'Role', email: 'Email', phone: 'Phone' }[k]}><Input value={contact[k]} onChange={(e) => setContact({ ...contact, [k]: e.target.value })} /></Field>)}</div>
      </Modal>
      <Modal open={merging} onClose={() => setMerging(false)} title="Join with another record" note={`Everything on ${customer.name} moves to the customer you choose, and this record goes away. This cannot be undone.`} footer={<><Button onClick={() => setMerging(false)}>Cancel</Button><Button tone="danger" disabled={!into} onClick={merge}>Join records</Button></>}>
        <Field label="Keep this customer"><Select value={into} onChange={(e) => setInto(e.target.value)}><option value="">Choose a customer</option>{view.customers.filter((c) => c.id !== id && c.unitId === customer.unitId).sort((a, b) => Number(similar(b.name, customer.name)) - Number(similar(a.name, customer.name))).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
      </Modal>
      {dialog}
    </Page>
  );
};

export default Customers;
