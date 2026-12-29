import React, { useState } from 'react';
import { GitMerge } from 'lucide-react';
import { useSample } from '../../context/SampleContext';
import type { Customer, TenantData } from '../../types/workspace';
import { invoiceState } from '../../lib/finance';
import { dateTime, day, daysBetween, patch, plural, today, uid } from '../../lib/format';
import { useOrgNavigate, useOrgPath } from '../../lib/hooks';
import { Avatar, Badge, Button, Field, Input, Panel, Row, RowList, Select, type Tone } from '../ui/kit';
import { Modal } from '../ui/overlay';

/* Notes, health, support cases and joining two records are not in the backend
   yet. The sample site keeps them, so nothing that worked there goes away. */

/** Fixed rules, shown in full, so a score is never a mystery. */
const healthOf = (customer: Customer, view: TenantData, paid: Map<string, number>): { label: string; tone: Tone; reasons: string[] } => {
  const reasons: string[] = [];
  if (customer.stage === 'Churned') return { label: 'Left', tone: 'neutral', reasons: [customer.lossReason ?? 'No longer a customer'] };
  const late = view.invoices.filter((i) => i.customerId === customer.id).map((i) => invoiceState(i, paid).daysLate).filter(Boolean);
  const urgent = view.tickets.filter((t) => t.customerId === customer.id && t.severity !== 'Minor' && t.status !== 'Closed' && t.status !== 'Resolved').length;
  const quiet = customer.lastContact ? daysBetween(customer.lastContact, today()) : 0;
  if (late.length) reasons.push(`${plural(late.length, 'invoice')} late, the oldest by ${Math.max(...late)} days`);
  if (urgent) reasons.push(`${plural(urgent, 'serious support case')} open`);
  if (quiet > 21) reasons.push(`No contact for ${quiet} days`);
  if (customer.nextFollowUp && customer.nextFollowUp < today()) reasons.push('A follow-up was missed');
  if (customer.stage === 'At risk') reasons.push('Marked at risk by the team');
  if (reasons.length === 0) return { label: 'Healthy', tone: 'good', reasons: ['Paid up, no serious cases and recent contact'] };
  return reasons.length >= 2 ? { label: 'Needs help', tone: 'bad', reasons } : { label: 'Watch', tone: 'warn', reasons };
};

export const CustomerNotes: React.FC<{ id: string }> = ({ id }) => {
  const { view, me, can, act, personName } = useSample();
  const { to } = useOrgPath();
  const [note, setNote] = useState('');
  const customer = view.customers.find((c) => c.id === id);
  if (!customer) return null;
  const cases = view.tickets.filter((t) => t.customerId === id);
  const add = () => {
    if (!note.trim()) return;
    if (act('Added a customer note', customer.name, (data, context) => ({ ...data, customers: patch(data.customers, id, { notes: [...customer.notes, { id: uid('cn'), by: me.id, at: context.now, body: note.trim() }], lastContact: today() }) }), 'Note added')) setNote('');
  };
  return (
    <>
      <Panel title="Notes" note={customer.lastContact ? `Last contact ${day(customer.lastContact)}` : undefined}>
        {can('customers.manage') && <form className="ob-inline-form" onSubmit={(e) => { e.preventDefault(); add(); }}><Input aria-label="New note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="What did you talk about?" /><Button type="submit" size="sm" tone="ink" disabled={!note.trim()}>Add</Button></form>}
        {customer.notes.length === 0 ? <p className="ob-muted">No notes yet.</p> : <ul className="ob-comments">{[...customer.notes].reverse().map((n) => <li key={n.id}><Avatar name={personName(n.by)} size="sm" /><div><strong>{personName(n.by)}</strong> <small>{dateTime(n.at)}</small><p>{n.body}</p></div></li>)}</ul>}
      </Panel>
      {can('support.view') && cases.length > 0 && <Panel title="Support cases"><RowList>{cases.map((t) => <Row key={t.id} title={t.title} detail={`${t.number}, ${day(t.createdAt)}`} to={to(`support?open=${t.id}`)} end={<Badge>{t.status}</Badge>} />)}</RowList></Panel>}
    </>
  );
};

export const CustomerHealth: React.FC<{ id: string }> = ({ id }) => {
  const { view, paid } = useSample();
  const { to } = useOrgPath();
  const customer = view.customers.find((c) => c.id === id);
  if (!customer) return null;
  const health = healthOf(customer, view, paid);
  const contracts = view.contracts.filter((c) => c.customerId === id);
  const files = view.files.filter((f) => !f.trashedAt && f.linked.some((l) => l.kind === 'customer' && l.id === id));
  return (
    <>
      <Panel title="Health"><div className="ob-health"><Badge tone={health.tone}>{health.label}</Badge><ul>{health.reasons.map((r) => <li key={r}>{r}</li>)}</ul><small>Worked out from late invoices, open cases, follow-ups and last contact.</small></div></Panel>
      {contracts.length + files.length > 0 && <Panel title="Contracts and files"><RowList>{contracts.map((c) => <Row key={c.id} title={c.title} detail={`Contract, ends ${day(c.expiryDate)}`} to={to(`contracts?open=${c.id}`)} />)}{files.map((f) => <Row key={f.id} title={f.title} detail={`Document, ${f.format}`} to={to(`documents/${f.cabinetId}?open=${f.id}`)} />)}</RowList></Panel>}
    </>
  );
};

export const JoinCustomer: React.FC<{ id: string }> = ({ id }) => {
  const { view, act } = useSample();
  const go = useOrgNavigate();
  const [open, setOpen] = useState(false);
  const [into, setInto] = useState('');
  const customer = view.customers.find((c) => c.id === id);
  if (!customer) return null;
  const join = () => {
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
    <>
      <Button icon={GitMerge} onClick={() => setOpen(true)}>Join</Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Join with another record" note={`Everything on ${customer.name} moves to the customer you choose, and this record goes away. This cannot be undone.`} footer={<><Button onClick={() => setOpen(false)}>Cancel</Button><Button tone="danger" disabled={!into} onClick={join}>Join records</Button></>}>
        <Field label="Keep this customer"><Select value={into} onChange={(e) => setInto(e.target.value)}><option value="">Choose a customer</option>{view.customers.filter((c) => c.id !== id && c.unitId === customer.unitId).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
      </Modal>
    </>
  );
};
