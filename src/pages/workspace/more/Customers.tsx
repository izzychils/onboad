import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, Contact, Kanban, List, Plus, Receipt, Trash2 } from 'lucide-react';
import { SampleProvider } from '../../../context/SampleContext';
import { useWorkspace } from '../../../context/WorkspaceContext';
import { SAMPLE, call, changed, query } from '../../../lib/api/client';
import { useApi, usePages } from '../../../lib/api/query';
import type { Customer, Invoice, InvoicesPage, Priority, Project, Stage, Statement } from '../../../types/api';
import { addDays, day, dayShort, daysAway, daysBetween, money, moneyShort, plural, relativeDay, today } from '../../../lib/format';
import { useCreateFlag, useOrgNavigate, useOrgPath } from '../../../lib/hooks';
import { CustomerHealth, CustomerNotes, JoinCustomer } from '../../../components/more/CustomerExtras';
import { DataTable, type Column } from '../../../components/ui/DataTable';
import { FileLink } from '../../../components/ui/files';
import { FormDialog, More, Waiting, useAct, useForm } from '../../../components/ui/forms';
import { Avatar, Badge, Button, Empty, Facts, Field, Input, LinkButton, Notice, Page, Panel, PersonChip, Pill, Row, RowList, SearchBox, Segmented, Select, Stat, Stats, UnitTag, rise, stagger, useParam } from '../../../components/ui/kit';
import { ReasonDialog } from '../../../components/ui/overlay';
import { TaskForm } from '../../../components/work/TaskParts';

const STAGES: Stage[] = ['Lead', 'Contacted', 'Demo', 'Trial', 'Active', 'At risk', 'Churned'];

/** Asks for a reason before someone is marked as lost. */
const useStage = () => {
  const { at } = useWorkspace();
  const { act } = useAct({ many: true });
  const [losing, setLosing] = useState<Customer | null>(null);
  const [moving, setMoving] = useState<Record<string, { stage: Stage; version: number }>>({});
  const run = async (customer: Customer, stage: Stage, reason?: string) => {
    setMoving((prev) => ({ ...prev, [customer.id]: { stage, version: customer.version } }));
    const saved = await act(() => call<Customer>('POST', at(`/customers/${customer.id}/stage`), { version: customer.version, stage, ...(reason ? { reason } : {}) }));
    if (!saved) setMoving(({ [customer.id]: _refused, ...rest }) => rest);
  };
  const move = (customer: Customer, stage: Stage) => {
    if (stage === customer.stage) return;
    if (stage === 'Churned') setLosing(customer);
    else void run(customer, stage);
  };
  /** A card sits in its new column while the move is on its way. */
  const placed = (customer: Customer): Customer => (moving[customer.id]?.version === customer.version ? { ...customer, stage: moving[customer.id].stage } : customer);
  const dialog = (
    <ReasonDialog open={losing !== null} onClose={() => setLosing(null)} title={`Why did ${losing?.name ?? 'they'} leave?`} note="The reason feeds the team's review, so be specific." confirm="Mark as churned" onConfirm={(reason) => losing && void run(losing, 'Churned', reason)} />
  );
  return { move, placed, dialog };
};

/* -------------------------------------------------------------------- form */

interface Draft {
  name: string;
  legalName: string;
  type: Customer['type'];
  unitId: string;
  ownerId: string;
  stage: Stage;
  location: string;
  source: string;
  priority: Priority;
  tags: string;
  plan: string;
  quantity: string;
  billingPeriod: string;
  renewalDate: string;
  lastContact: string;
  nextFollowUp: string;
  consent: boolean;
}

const BLANK_CONTACT = { name: '', role: '', email: '', phone: '' };
type ContactDraft = typeof BLANK_CONTACT;

const bodyOf = (d: Draft) => ({
  name: d.name.trim(), legalName: d.legalName.trim(), type: d.type, ownerId: d.ownerId, location: d.location.trim(), source: d.source.trim(), priority: d.priority, tags: d.tags.split(',').map((t) => t.trim()).filter(Boolean), plan: d.plan.trim(),
  quantity: Math.max(1, Math.round(Number(d.quantity)) || 1), billingPeriod: d.billingPeriod.trim(), renewalDate: d.renewalDate || null, lastContact: d.lastContact || null, nextFollowUp: d.nextFollowUp || null, consent: d.consent,
});

const contactProblem = (contact: ContactDraft): [string, string] | null =>
  !contact.name.trim() ? ['Add one person you can talk to.', 'contact'] : contact.email.trim() && !/^\S+@\S+\.\S+$/.test(contact.email.trim()) ? ['That email address looks incomplete.', 'email'] : null;
const contactBody = (contact: ContactDraft) => ({ name: contact.name.trim(), role: contact.role.trim(), phone: contact.phone.trim(), ...(contact.email.trim() ? { email: contact.email.trim() } : {}) });

const CustomerForm: React.FC<{ open: boolean; onClose: () => void; customer?: Customer; onAdded?: (made: Customer & { similar: Array<{ id: string; name: string }> }) => void }> = ({ open, onClose, customer, onAdded }) => {
  const { at, me, units, members, filters } = useWorkspace();
  const form = useForm();
  const start = (): Draft =>
    customer
      ? { ...customer, tags: customer.tags.join(', '), quantity: String(customer.quantity), renewalDate: customer.renewalDate ?? '', lastContact: customer.lastContact ?? '', nextFollowUp: customer.nextFollowUp ?? '' }
      : {
          name: '', legalName: '', type: 'Business', unitId: filters.unitId !== 'all' ? filters.unitId : units[0]?.id ?? '', ownerId: me.id, stage: 'Lead', location: '', source: 'Referral', priority: 'Normal', tags: '', plan: '', quantity: '1',
          billingPeriod: '', renewalDate: '', lastContact: today(), nextFollowUp: addDays(today(), 3), consent: false,
        };
  const [draft, setDraft] = useState<Draft>(start);
  const [contact, setContact] = useState<ContactDraft>(BLANK_CONTACT);
  useEffect(() => {
    if (!open) return;
    setDraft(start());
    setContact(BLANK_CONTACT);
    // Filled once, when the form opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const set = (change: Partial<Draft>) => setDraft((prev) => ({ ...prev, ...change }));

  const save = async () => {
    if (!draft.name.trim()) return form.refuse('Enter the customer name.', 'name');
    const wrong = customer ? null : contactProblem(contact);
    if (wrong) return form.refuse(...wrong);
    if (customer) {
      const before = bodyOf(start());
      if (await form.submit(() => call('PATCH', at(`/customers/${customer.id}`), { version: customer.version, ...changed<typeof before>(before, bodyOf(draft)) }))) onClose();
      return;
    }
    const made = await form.submit(() => call<Customer & { similar: Array<{ id: string; name: string }> }>('POST', at('/customers'), { ...bodyOf(draft), unitId: draft.unitId, stage: draft.stage, contacts: [contactBody(contact)] }));
    if (!made) return;
    onClose();
    onAdded?.(made);
  };

  return (
    <FormDialog open={open} onClose={onClose} title={customer ? 'Edit customer' : 'New customer'} wide form={form} save={customer ? 'Save changes' : 'Add customer'} onSave={() => void save()}>
      <div className="ob-form">
        <Field label="Name" error={form.errorOf('name')}><Input value={draft.name} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="Registered name"><Input value={draft.legalName} onChange={(e) => set({ legalName: e.target.value })} /></Field>
        {!customer && (
          <>
            <Field label="Contact person" error={form.errorOf('contact') ?? form.errorOf('contacts')}><Input value={contact.name} onChange={(e) => setContact({ ...contact, name: e.target.value })} /></Field>
            <Field label="Their role"><Input value={contact.role} onChange={(e) => setContact({ ...contact, role: e.target.value })} /></Field>
            <Field label="Email" error={form.errorOf('email')}><Input type="email" value={contact.email} onChange={(e) => setContact({ ...contact, email: e.target.value })} /></Field>
            <Field label="Phone"><Input type="tel" value={contact.phone} onChange={(e) => setContact({ ...contact, phone: e.target.value })} /></Field>
            <Field label="Unit" error={form.errorOf('unitId')}><Select value={draft.unitId} onChange={(e) => set({ unitId: e.target.value })}>{units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></Field>
            <Field label="Stage" error={form.errorOf('stage')}><Select value={draft.stage} onChange={(e) => set({ stage: e.target.value as Stage })}>{STAGES.filter((s) => s !== 'Churned').map((s) => <option key={s}>{s}</option>)}</Select></Field>
          </>
        )}
        <Field label="Account owner" error={form.errorOf('ownerId')}><Select value={draft.ownerId} onChange={(e) => set({ ownerId: e.target.value })}>{members.filter((m) => m.status === 'active' || m.id === draft.ownerId).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
        <Field label="They are a"><Select value={draft.type} onChange={(e) => set({ type: e.target.value as Customer['type'] })}><option>Business</option><option>Person</option></Select></Field>
        <Field label="Location"><Input value={draft.location} onChange={(e) => set({ location: e.target.value })} /></Field>
        <Field label="How they found us"><Input value={draft.source} onChange={(e) => set({ source: e.target.value })} /></Field>
        <Field label="Priority"><Select value={draft.priority} onChange={(e) => set({ priority: e.target.value as Priority })}>{['Low', 'Normal', 'High', 'Urgent'].map((p) => <option key={p}>{p}</option>)}</Select></Field>
        <Field label="Plan"><Input value={draft.plan} onChange={(e) => set({ plan: e.target.value })} /></Field>
        <Field label="Quantity" hint="Students, seats or licences." error={form.errorOf('quantity')}><Input type="number" min={1} value={draft.quantity} onChange={(e) => set({ quantity: e.target.value })} /></Field>
        <Field label="Billed" hint="For example: every term."><Input value={draft.billingPeriod} onChange={(e) => set({ billingPeriod: e.target.value })} /></Field>
        <Field label="Renews on" error={form.errorOf('renewalDate')}><Input type="date" value={draft.renewalDate} onChange={(e) => set({ renewalDate: e.target.value })} /></Field>
        <Field label="Last contact"><Input type="date" value={draft.lastContact} onChange={(e) => set({ lastContact: e.target.value })} /></Field>
        <Field label="Next follow-up"><Input type="date" value={draft.nextFollowUp} onChange={(e) => set({ nextFollowUp: e.target.value })} /></Field>
        <Field label="Tags" hint="Separate with commas."><Input value={draft.tags} onChange={(e) => set({ tags: e.target.value })} /></Field>
        <Field label="May we send them news?"><Select value={draft.consent ? 'yes' : 'no'} onChange={(e) => set({ consent: e.target.value === 'yes' })}><option value="no">No, only about their account</option><option value="yes">Yes, they agreed</option></Select></Field>
      </div>
    </FormDialog>
  );
};

/* -------------------------------------------------------------------- list */

const Follow: React.FC<{ customer: Customer }> = ({ customer: c }) =>
  c.stage === 'Churned' || !c.nextFollowUp ? <span>-</span> : <span className={`ob-due ${c.nextFollowUp < today() ? 'is-late' : ''}`}>{relativeDay(c.nextFollowUp)}</span>;

const Customers: React.FC = () => {
  const { at, can, filters, person, personName } = useWorkspace();
  const go = useOrgNavigate();
  const { to } = useOrgPath();
  const manage = can('customers.manage');
  const [layout, setLayout] = useParam('view', 'pipeline');
  const [stage, setStage] = useParam('stage', 'all');
  const [words, setWords] = useState('');
  const [creating, setCreating] = useCreateFlag(manage);
  const [over, setOver] = useState('');
  const { move, placed, dialog } = useStage();
  const page = useApi<Customer[]>(at('/customers'));

  const own = (page.data ?? []).map(placed).filter((c) => filters.unitId === 'all' || c.unitId === filters.unitId);
  const shown = own.filter((c) => (layout !== 'list' || stage === 'all' || c.stage === stage) && `${c.name} ${c.legalName} ${c.location} ${c.tags.join(' ')} ${c.contacts.map((x) => x.name).join(' ')}`.toLowerCase().includes(words.trim().toLowerCase()));
  const active = own.filter((c) => c.stage === 'Active' || c.stage === 'At risk');
  const renewing = active.filter((c) => { const left = c.renewalDate ? daysBetween(today(), c.renewalDate) : -1; return left >= 0 && left <= 45; });
  const followUps = own.filter((c) => c.stage !== 'Churned' && c.nextFollowUp && c.nextFollowUp <= today());

  const columns: Column<Customer>[] = [
    { id: 'name', label: 'Customer', cell: (c) => <span className="ob-cell-two">{c.name}<small>{c.location}</small></span>, sort: (c) => c.name },
    { id: 'unit', label: 'Unit', cell: (c) => <UnitTag id={c.unitId} />, minor: true },
    { id: 'stage', label: 'Stage', cell: (c) => <Badge>{c.stage}</Badge>, sort: (c) => STAGES.indexOf(c.stage) },
    { id: 'owner', label: 'Owner', cell: (c) => <PersonChip id={c.ownerId} />, sort: (c) => personName(c.ownerId), minor: true },
    { id: 'renews', label: 'Renews', cell: (c) => (c.renewalDate ? dayShort(c.renewalDate) : '-'), sort: (c) => c.renewalDate ?? '9999', minor: true },
    { id: 'follow', label: 'Follow up', cell: (c) => <Follow customer={c} />, sort: (c) => (c.stage === 'Churned' ? '9999' : c.nextFollowUp ?? '9999') },
  ];

  return (
    <Page
      title="Customers"
      lead="From the first conversation to renewal, with the money in the same place."
      aside={<>{can('export') && <FileLink path={at(`/exports/customers.csv?quarter=${filters.quarter}`)}>CSV</FileLink>}{manage && <Button tone="ink" icon={Plus} onClick={() => setCreating(true)}>New customer</Button>}</>}
    >
      <Waiting of={page}>
        <Stats>
          <Stat label="Active" value={String(active.length)} note={`${active.filter((c) => c.stage === 'At risk').length} at risk`} />
          <Stat label="In conversation" value={String(own.filter((c) => ['Lead', 'Contacted', 'Demo', 'Trial'].includes(c.stage)).length)} note="Lead to trial" />
          <Stat label="Renewing soon" value={String(renewing.length)} note="Within 45 days" />
          <Stat label="To follow up" value={String(followUps.length)} note="Due today or late" />
        </Stats>
        <div className="ob-toolbar">
          <Segmented label="Layout" value={layout} onChange={setLayout} options={[{ id: 'pipeline', label: 'Pipeline', icon: Kanban }, { id: 'list', label: 'List', icon: List }]} />
          <SearchBox value={words} onChange={setWords} placeholder="Name, contact, city or tag" />
          {layout === 'list' && <Select aria-label="Stage" value={stage} onChange={(e) => setStage(e.target.value)}><option value="all">Every stage</option>{STAGES.map((s) => <option key={s}>{s}</option>)}</Select>}
        </div>
        {shown.length === 0 ? (
          <Empty icon={Contact} title={own.length ? 'No customers match' : 'No customers yet'} action={own.length === 0 && manage && <Button icon={Plus} onClick={() => setCreating(true)}>New customer</Button>}>{own.length ? 'Try another word or stage.' : 'Add the first person or business you are talking to.'}</Empty>
        ) : layout === 'list' ? (
          <DataTable label="Customers" rows={shown} columns={columns} rowId={(c) => c.id} onOpen={(c) => go(`customers/${c.id}`)} initialSort={{ id: 'follow' }} />
        ) : (
          <motion.div className="ob-board" style={{ '--cols': STAGES.length } as React.CSSProperties} variants={stagger} tabIndex={0} aria-label="Customer pipeline">
            {STAGES.map((s) => {
              const list = shown.filter((c) => c.stage === s);
              return (
                <motion.section
                  key={s}
                  variants={rise}
                  aria-label={s}
                  className={`ob-board-col ${over === s ? 'is-over' : ''}`}
                  onDragOver={(e) => { if (manage) { e.preventDefault(); setOver(s); } }}
                  onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(''); }}
                  onDrop={(e) => { e.preventDefault(); setOver(''); const c = own.find((x) => x.id === e.dataTransfer.getData('text/customer')); if (c && manage) move(c, s); }}
                >
                  <h3>{s}<em>{list.length}</em></h3>
                  <ul>
                    {list.map((c) => (
                      <motion.li key={c.id} layoutId={`cust-${c.id}`} transition={{ type: 'spring', stiffness: 420, damping: 36 }}>
                        <div draggable={manage} onDragStart={(e) => e.dataTransfer.setData('text/customer', c.id)}>
                          <Link className="ob-card" to={to(`customers/${c.id}`)} draggable={false}>
                            <span className="ob-card-title">{c.name}</span>
                            <small className="ob-muted">{c.plan || c.location}</small>
                            <span className="ob-card-foot"><Follow customer={c} />{(c.priority === 'High' || c.priority === 'Urgent') && <Pill>{c.priority}</Pill>}<Avatar name={personName(c.ownerId)} photo={person(c.ownerId)?.photo} size="sm" /></span>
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
      </Waiting>
      <CustomerForm open={creating} onClose={() => setCreating(false)} onAdded={(made) => go(`customers/${made.id}${made.similar.length ? `?like=${made.similar[0].id}` : ''}`)} />
      {dialog}
    </Page>
  );
};

/* ------------------------------------------------------------ one customer */

const ContactForm: React.FC<{ customer: Customer; open: boolean; onClose: () => void }> = ({ customer, open, onClose }) => {
  const { at } = useWorkspace();
  const form = useForm();
  const [contact, setContact] = useState<ContactDraft>(BLANK_CONTACT);
  useEffect(() => { if (open) setContact(BLANK_CONTACT); }, [open]);
  const save = async () => {
    const wrong = contactProblem(contact);
    if (wrong) return form.refuse(...wrong);
    if (await form.submit(() => call('POST', at(`/customers/${customer.id}/contacts`), contactBody(contact)))) onClose();
  };
  return (
    <FormDialog open={open} onClose={onClose} title="Add a contact" form={form} save="Add contact" onSave={() => void save()}>
      <div className="ob-form">
        {(['name', 'role', 'email', 'phone'] as const).map((k) => <Field key={k} label={{ name: 'Name', role: 'Role', email: 'Email', phone: 'Phone' }[k]} error={form.errorOf(k === 'name' ? 'contact' : k) ?? form.errorOf(k)}><Input type={k === 'email' ? 'email' : k === 'phone' ? 'tel' : 'text'} value={contact[k]} onChange={(e) => setContact({ ...contact, [k]: e.target.value })} /></Field>)}
      </div>
    </FormDialog>
  );
};

const pickInvoices = (answer: InvoicesPage) => answer.invoices;

const CustomerMoney: React.FC<{ customer: Customer; statement?: Statement }> = ({ customer, statement }) => {
  const { at } = useWorkspace();
  const { to } = useOrgPath();
  const invoices = usePages<Invoice, InvoicesPage>(at(`/invoices${query({ customer: customer.id, limit: 6 })}`), pickInvoices);
  return (
    <>
      <Panel title="Invoices" action={<Link className="ob-link" to={to('finance/invoices')}>All invoices</Link>}>
        <Waiting of={invoices} rows={2}>
          {invoices.rows.length === 0 ? <p className="ob-muted">Nothing billed yet.</p> : (
            <RowList>{invoices.rows.map((i) => <Row key={i.id} lead={<Receipt size={17} aria-hidden />} title={i.number} detail={`Due ${day(i.dueDate)}`} to={to(`finance/invoices/${i.id}`)} end={<><Badge>{i.label}</Badge><span className="ob-num">{money(i.total, i.currency)}</span></>} />)}</RowList>
          )}
          <More of={invoices} />
        </Waiting>
      </Panel>
      {statement && statement.lines.length > 0 && (
        <Panel title="Statement" note="Every invoice, payment and credit, with what was owed after it">
          <div className="ob-matrix" tabIndex={0} aria-label="Customer statement">
            <table>
              <thead><tr><th scope="col">Date</th><th scope="col">What</th><th scope="col" className="is-end">Amount</th><th scope="col" className="is-end">Owed</th></tr></thead>
              <tbody>{statement.lines.map((l, i) => <tr key={`${l.ref}-${i}`}><td>{dayShort(l.date)}</td><th scope="row">{l.kind} {l.ref}</th><td className="is-end ob-num">{money(l.amount, l.currency)}</td><td className="is-end ob-num">{money(l.owed, l.currency)}</td></tr>)}</tbody>
            </table>
          </div>
        </Panel>
      )}
    </>
  );
};

/** Different currencies stand side by side and are never added together. */
const sums = (statement: Statement | undefined, pick: 'billed' | 'owed') => (statement?.totals.length ? statement.totals.map((t) => moneyShort(t[pick], t.currency)).join(' + ') : moneyShort(0));

export const CustomerDetail: React.FC = () => {
  const { id = '' } = useParams();
  const { at, can, personName } = useWorkspace();
  const { to } = useOrgPath();
  const [like, setLike] = useParam('like');
  const [editing, setEditing] = useState(false);
  const [tasking, setTasking] = useState(false);
  const [adding, setAdding] = useState(false);
  const { act, busy } = useAct();
  const { move, placed, dialog } = useStage();
  const page = useApi<Customer>(at(`/customers/${id}`));
  const statement = useApi<Statement>(can('invoice.view') ? at(`/customers/${id}/statement`) : null).data;
  const projects = (useApi<Project[]>(at('/projects')).data ?? []).filter((p) => p.customerId === id);
  const twin = useApi<Customer>(like ? at(`/customers/${like}`) : null).data;

  if (!page.data) {
    return (
      <Page title="Customer">
        {page.error?.status === 404 ? <Empty icon={Contact} title="This customer is not available" action={<LinkButton to={to('customers')}>All customers</LinkButton>}>They may belong to a unit you cannot open.</Empty> : <Waiting of={page} />}
      </Page>
    );
  }
  const customer = placed(page.data);
  const manage = can('customers.manage');
  const open = projects.filter((p) => p.status !== 'Done').length;
  const extras = (part: React.ReactNode) => SAMPLE && <SampleProvider>{part}</SampleProvider>;
  return (
    <Page
      title={customer.name}
      lead={[customer.plan || 'No plan yet', customer.location].filter(Boolean).join(', ')}
      aside={<><LinkButton tone="quiet" icon={ArrowLeft} to={to('customers')}>Customers</LinkButton>{manage && extras(<JoinCustomer id={id} />)}{manage && <Button onClick={() => setEditing(true)}>Edit</Button>}<Button tone="ink" icon={Plus} onClick={() => setTasking(true)}>Follow-up</Button></>}
    >
      {twin && <Notice tone="warn" action={<><LinkButton size="sm" to={to(`customers/${twin.id}`)}>Open {twin.name}</LinkButton><Button size="sm" tone="quiet" onClick={() => setLike('')}>They are different</Button></>}>This looks like {twin.name}, which you already have.</Notice>}
      <ol className="ob-stages" aria-label="Stage">
        {STAGES.map((s) => <li key={s}><button type="button" disabled={!manage} aria-pressed={customer.stage === s} className={customer.stage === s ? 'is-on' : STAGES.indexOf(s) < STAGES.indexOf(customer.stage) ? 'is-past' : ''} onClick={() => move(customer, s)}>{customer.stage === s && <motion.i layoutId="ob-stage-on" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}<span>{s}</span></button></li>)}
      </ol>
      {customer.stage === 'Churned' && customer.lossReason && <Notice>They left because: {customer.lossReason}</Notice>}
      <Stats>
        {can('invoice.view') && <Stat label="Billed" value={sums(statement, 'billed')} note="All invoices so far" />}
        {can('invoice.view') && <Stat label="Owes us" value={sums(statement, 'owed')} note={statement?.totals.some((t) => t.owed > 0) ? 'Still to be paid' : 'Nothing to pay'} />}
        <Stat label="Renews" value={customer.renewalDate ? day(customer.renewalDate) : 'Not set'} note={customer.renewalDate ? daysAway(customer.renewalDate) : undefined} />
        <Stat label="Projects" value={String(open)} note={`${plural(projects.length, 'project')} in total`} />
      </Stats>
      <div className="ob-split">
        <div className="ob-column">
          {extras(<CustomerNotes id={id} />)}
          {can('invoice.view') && <CustomerMoney customer={customer} statement={statement} />}
          {projects.length > 0 && <Panel title="Projects"><RowList>{projects.map((p) => <Row key={p.id} title={p.name} detail={`${p.kind}, ends ${day(p.end)}`} to={to(`work/projects/${p.id}`)} end={<Badge>{p.status}</Badge>} />)}</RowList></Panel>}
        </div>
        <div className="ob-column">
          {extras(<CustomerHealth id={id} />)}
          <Panel title="People there" action={manage && <Button size="sm" tone="quiet" icon={Plus} aria-label="Add a contact" onClick={() => setAdding(true)} />}>
            <ul className="ob-contacts">
              {customer.contacts.map((c) => (
                <li key={c.id}>
                  <Avatar name={c.name} title={false} />
                  <div><strong>{c.name}</strong><small>{c.role}</small><small>{[c.email, c.phone].filter(Boolean).join(', ')}</small></div>
                  {manage && customer.contacts.length > 1 && <Button size="sm" tone="quiet" icon={Trash2} disabled={busy} aria-label={`Remove ${c.name}`} onClick={() => void act(() => call('DELETE', at(`/customers/${id}/contacts/${c.id}`)))} />}
                </li>
              ))}
            </ul>
          </Panel>
          <Panel title="Details">
            <Facts items={[['Unit', <UnitTag key="u" id={customer.unitId} />], ['Account owner', personName(customer.ownerId)], ['Registered name', customer.legalName || customer.name], ['Quantity', customer.quantity.toLocaleString('en-NG')], ['Billed', customer.billingPeriod || 'Not set'], ['Found us through', customer.source || 'Not known'], ['Last contact', customer.lastContact ? day(customer.lastContact) : 'None yet'], ['Next follow-up', customer.stage === 'Churned' || !customer.nextFollowUp ? 'None' : day(customer.nextFollowUp)], ['News and offers', customer.consent ? 'Agreed to receive' : 'Do not send']]} />
            {customer.tags.length > 0 && <div className="ob-chips" style={{ marginTop: '0.9rem' }}>{customer.tags.map((t) => <Pill key={t}>{t}</Pill>)}</div>}
          </Panel>
        </div>
      </div>
      <CustomerForm open={editing} onClose={() => setEditing(false)} customer={customer} />
      <TaskForm open={tasking} onClose={() => setTasking(false)} preset={{ title: `Follow up with ${customer.name}`, unitId: customer.unitId, assigneeId: customer.ownerId }} />
      <ContactForm customer={customer} open={adding} onClose={() => setAdding(false)} />
      {dialog}
    </Page>
  );
};

export default Customers;
