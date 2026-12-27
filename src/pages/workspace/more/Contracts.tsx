import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Check, Download, FileSignature, PenLine, Plus } from 'lucide-react';
import { ActionError, useWorkspace } from '../../../context/WorkspaceContext';
import type { Contract } from '../../../types/workspace';
import { nextNumber } from '../../../lib/actions';
import { toCsv } from '../../../lib/csv';
import { addDays, day, daysBetween, download, money, moneyShort, parseMoney, patch, today, daysAway, uid } from '../../../lib/format';
import { useCreateFlag, useOrgPath } from '../../../lib/hooks';
import { DataTable, type Column } from '../../../components/ui/DataTable';
import { Badge, Button, Empty, Facts, Field, Input, Notice, Page, PersonChip, Row, RowList, SearchBox, Segmented, Select, Stat, Stats, Timeline, UnitTag, useParam } from '../../../components/ui/kit';
import { Drawer, Modal, ReasonDialog } from '../../../components/ui/overlay';
import { TaskForm } from '../../../components/work/TaskParts';

const STATUSES: Contract['status'][] = ['Draft', 'Under review', 'Awaiting signatures', 'Active'];
const SOON = 45;

/** Expiring and expired follow from the date, so nobody has to remember. */
export const contractState = (c: Contract): string => {
  if (c.status !== 'Active') return c.status;
  const left = daysBetween(today(), c.expiryDate);
  return left < 0 ? 'Expired' : left <= SOON ? 'Expiring' : 'Active';
};
const TONES = { Expired: 'bad', Expiring: 'warn' } as const;
export const ContractBadge: React.FC<{ contract: Contract }> = ({ contract }) => {
  const state = contractState(contract);
  return <Badge tone={TONES[state as keyof typeof TONES]}>{state}</Badge>;
};

const Contracts: React.FC = () => {
  const { view, me, can, act, inUnit, personName } = useWorkspace();
  const { to } = useOrgPath();
  const manage = can('contracts.manage');
  const [open, setOpen] = useParam('open');
  const [state, setState] = useParam('state', 'all');
  const [type, setType] = useState('all');
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useCreateFlag(manage);
  const [ending, setEnding] = useState(false);
  const [tasking, setTasking] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const blank = { title: '', type: 'Customer' as Contract['type'], counterparty: '', customerId: '', unitId: view.units[0]?.id ?? '', effectiveDate: today(), expiryDate: addDays(today(), 365), value: '' };
  const [draft, setDraft] = useState(blank);
  const [problem, setProblem] = useState('');
  useEffect(() => { if (creating) { setDraft(blank); setProblem(''); }
    // Cleared each time the form opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [creating]);

  const own = view.contracts.filter((c) => inUnit(c.unitId));
  const shown = own.filter((c) => (state === 'all' || contractState(c) === state) && (type === 'all' || c.type === type) && `${c.title} ${c.reference} ${c.counterparty}`.toLowerCase().includes(query.trim().toLowerCase()));
  const contract = view.contracts.find((c) => c.id === open);
  const count = (s: string) => own.filter((c) => contractState(c) === s).length;
  const change = (c: Contract, label: string, next: Partial<Contract>, toast?: string) =>
    act(label, `${c.reference}, ${c.counterparty}`, (data, context) => ({ ...data, contracts: patch(data.contracts, c.id, { ...next, versions: [...c.versions, { at: context.now, by: me.id, text: label }] }) }), toast);
  const sign = (c: Contract, index: number) => {
    const signatories = c.signatories.map((s, i) => (i === index ? { ...s, signedOn: today() } : s));
    change(c, `Recorded a signature from ${c.signatories[index].name}`, { signatories }, 'Signature recorded');
  };
  const activate = (c: Contract) => {
    if (act('Confirmed a contract is signed', c.reference, (data, context) => {
      if (c.signatories.some((s) => !s.signedOn)) throw new ActionError('Record every signature first.');
      return { ...data, contracts: patch(data.contracts, c.id, { status: 'Active', signedDate: today(), signingConfirmedBy: me.id, versions: [...c.versions, { at: context.now, by: me.id, text: 'Signing confirmed' }] }) };
    }, 'The contract is active')) setConfirming(false);
  };
  const create = () => {
    const value = draft.value.trim() ? parseMoney(draft.value) : 0;
    if (!draft.title.trim() || !draft.counterparty.trim()) return setProblem('Enter a title and who it is with.');
    if (value === null || value < 0) return setProblem('Enter the value as a number, such as 1,500,000.');
    if (draft.expiryDate <= draft.effectiveDate) return setProblem('The end date must be after the start date.');
    const id = uid('ct');
    const ok = act('Added a contract', draft.title, (data, context) => ({
      ...data,
      contracts: [{
        id, reference: nextNumber(`CT-${today().slice(0, 4)}-`, data.contracts.map((c) => c.reference), 3), title: draft.title.trim(), type: draft.type, counterparty: draft.counterparty.trim(), customerId: draft.customerId || undefined, unitId: draft.unitId, ownerId: me.id, status: 'Draft' as const,
        effectiveDate: draft.effectiveDate, expiryDate: draft.expiryDate, value, currency: 'NGN' as const, signatories: [{ name: me.name }, { name: draft.counterparty.trim() }], milestones: [], versions: [{ at: context.now, by: me.id, text: 'Draft started' }],
      }, ...data.contracts],
    }), 'Contract added as a draft');
    if (ok) { setCreating(false); setOpen(id); }
  };

  const columns: Column<Contract>[] = [
    { id: 'title', label: 'Contract', cell: (c) => <span className="ob-cell-two">{c.counterparty}<small>{c.title}, {c.reference}</small></span>, sort: (c) => c.counterparty },
    { id: 'type', label: 'Type', cell: (c) => c.type, sort: (c) => c.type, minor: true },
    { id: 'unit', label: 'Unit', cell: (c) => <UnitTag id={c.unitId} />, minor: true },
    { id: 'owner', label: 'Owner', cell: (c) => <PersonChip id={c.ownerId} />, sort: (c) => personName(c.ownerId), minor: true },
    { id: 'state', label: 'Status', cell: (c) => <ContractBadge contract={c} />, sort: contractState },
    { id: 'ends', label: 'Ends', cell: (c) => <span className="ob-cell-two">{day(c.expiryDate)}<small>{daysAway(c.expiryDate)}</small></span>, sort: (c) => c.expiryDate },
    { id: 'value', label: 'Value', align: 'end', cell: (c) => (c.value ? money(c.value, c.currency) : 'No fixed value'), sort: (c) => c.value },
  ];
  const signed = contract?.signatories.filter((s) => s.signedOn).length ?? 0;
  const file = view.files.find((f) => f.id === contract?.fileId);
  const customer = view.customers.find((c) => c.id === contract?.customerId);

  return (
    <Page title="Contracts" lead="What we have promised, who signed it, and when it runs out." aside={<>{can('export') && <Button icon={Download} onClick={() => download('contracts.csv', toCsv([['Reference', 'Title', 'With', 'Type', 'Status', 'Starts', 'Ends', 'Value'], ...shown.map((c) => [c.reference, c.title, c.counterparty, c.type, contractState(c), c.effectiveDate, c.expiryDate, c.value / 100])]))}>CSV</Button>}{manage && <Button tone="ink" icon={Plus} onClick={() => setCreating(true)}>New contract</Button>}</>}>
      <Stats>
        <Stat label="Active" value={String(count('Active') + count('Expiring'))} note="In force today" />
        <Stat label="Ending soon" value={String(count('Expiring'))} note={`Within ${SOON} days`} />
        <Stat label="Waiting" value={String(count('Awaiting signatures') + count('Under review'))} note="For a review or a signature" />
        <Stat label="Value in force" value={moneyShort(own.filter((c) => c.status === 'Active' && c.type === 'Customer').reduce((n, c) => n + c.value, 0))} note="Customer contracts" />
      </Stats>
      <div className="ob-toolbar">
        <Segmented label="Status" value={state} onChange={setState} options={[{ id: 'all', label: 'All' }, { id: 'Active', label: 'Active' }, { id: 'Expiring', label: 'Ending soon', count: count('Expiring') }, { id: 'Awaiting signatures', label: 'To sign', count: count('Awaiting signatures') }, { id: 'Expired', label: 'Expired' }]} />
        <SearchBox value={query} onChange={setQuery} placeholder="Name or reference" />
        <Select aria-label="Type" value={type} onChange={(e) => setType(e.target.value)}><option value="all">Every type</option>{['Customer', 'Supplier', 'Partner', 'Employee', 'Other'].map((t) => <option key={t}>{t}</option>)}</Select>
      </div>
      <DataTable label="Contracts" rows={shown} columns={columns} rowId={(c) => c.id} onOpen={(c) => setOpen(c.id)} initialSort={{ id: 'ends' }} empty={<Empty icon={FileSignature} title="No contracts match">Try another status or type.</Empty>} />

      {contract && (
        <Drawer open onClose={() => setOpen('')} title={contract.counterparty} note={`${contract.title}, ${contract.reference}`} wide footer={manage && contract.status !== 'Terminated' && contract.status !== 'Archived' && <><Button tone="quiet" onClick={() => setEnding(true)}>End contract</Button><Button onClick={() => setTasking(true)}>Set a reminder task</Button></>}>
          <div className="ob-actions"><ContractBadge contract={contract} /><UnitTag id={contract.unitId} /></div>
          {contractState(contract) === 'Expiring' && <Notice tone="warn">This contract has {daysAway(contract.expiryDate)}. Agree a renewal, or plan for it to stop.</Notice>}
          <div className="ob-term" role="img" aria-label={`From ${day(contract.effectiveDate)} to ${day(contract.expiryDate)}`}>
            <span><motion.i initial={{ width: 0 }} animate={{ width: `${Math.min(100, Math.max(0, (daysBetween(contract.effectiveDate, today()) / Math.max(1, daysBetween(contract.effectiveDate, contract.expiryDate))) * 100))}%` }} transition={{ duration: 0.8 }} /></span>
            <small>{day(contract.effectiveDate)}</small><small>{day(contract.expiryDate)}</small>
          </div>
          <Facts items={[['Value', contract.value ? money(contract.value, contract.currency) : 'No fixed value'], ['Type', contract.type], ['Owner', personName(contract.ownerId)], ['Signed', contract.signedDate ? day(contract.signedDate) : 'Not yet'], ['Signing confirmed by', contract.signingConfirmedBy ? personName(contract.signingConfirmedBy) : 'Nobody yet'], ...(customer ? [['Customer', <Link key="c" className="ob-link" to={to(`customers/${customer.id}`)}>{customer.name}</Link>] as [string, React.ReactNode]] : []), ...(file ? [['Signed copy', <Link key="f" className="ob-link" to={to(`documents/${file.cabinetId}?open=${file.id}`)}>{file.title}</Link>] as [string, React.ReactNode]] : [])]} />
          <section>
            <h3 className="ob-h3">Signatures, {signed} of {contract.signatories.length}</h3>
            <ul className="ob-signs">{contract.signatories.map((s, i) => <li key={s.name} className={s.signedOn ? 'is-signed' : ''}><span>{s.signedOn ? <Check size={14} aria-hidden /> : <PenLine size={14} aria-hidden />}</span><div><strong>{s.name}</strong><small>{s.signedOn ? `Signed ${day(s.signedOn)}` : 'Not signed yet'}</small></div>{!s.signedOn && manage && contract.status === 'Awaiting signatures' && <Button size="sm" onClick={() => sign(contract, i)}>Record signature</Button>}</li>)}</ul>
            {manage && contract.status !== 'Active' && contract.status !== 'Terminated' && contract.status !== 'Archived' && (
              <div className="ob-actions">
                <Select aria-label="Status" value={contract.status} onChange={(e) => change(contract, `Moved to ${e.target.value.toLowerCase()}`, { status: e.target.value as Contract['status'] }, 'Status changed')}>{STATUSES.filter((s) => s !== 'Active').map((s) => <option key={s}>{s}</option>)}</Select>
                <Button tone="ink" size="sm" disabled={signed < contract.signatories.length} onClick={() => setConfirming(true)}>Confirm it is signed</Button>
              </div>
            )}
          </section>
          {contract.milestones.length > 0 && <section><h3 className="ob-h3">Milestones</h3><RowList>{contract.milestones.map((m) => { const invoice = view.invoices.find((i) => i.id === m.invoiceId); return <Row key={m.label} title={m.label} detail={day(m.due)} to={invoice ? to(`finance/invoices/${invoice.id}`) : undefined} end={<><Badge tone={m.invoiceId ? 'good' : m.due < today() ? 'warn' : 'neutral'}>{m.invoiceId ? 'Billed' : 'Not billed'}</Badge><span className="ob-num">{money(m.amount, contract.currency)}</span></>} />; })}</RowList></section>}
          <section><h3 className="ob-h3">History</h3><Timeline items={contract.versions} format={day} /></section>
          <Modal open={confirming} onClose={() => setConfirming(false)} title="Confirm this is signed?" note="Your name goes on record as the person who checked it." footer={<><Button onClick={() => setConfirming(false)}>Not yet</Button><Button tone="ink" onClick={() => activate(contract)}>I have seen it</Button></>}><p>Onboad does not collect signatures itself, so make sure you have seen the signed copy.</p></Modal>
          <ReasonDialog open={ending} onClose={() => setEnding(false)} title="End this contract?" note="It stays in the register as terminated, with your reason." confirm="End contract" danger onConfirm={(reason) => change(contract, `Terminated: ${reason}`, { status: 'Terminated' }, 'Contract ended')} />
          <TaskForm open={tasking} onClose={() => setTasking(false)} preset={{ title: `Review the ${contract.counterparty} contract`, unitId: contract.unitId, assigneeId: contract.ownerId, due: [addDays(contract.expiryDate, -30), addDays(today(), 1)].sort().pop(), source: contract.reference }} />
        </Drawer>
      )}
      <Modal open={creating} onClose={() => setCreating(false)} title="New contract" note="It starts as a draft. Nothing is sent to anyone." footer={<><Button onClick={() => setCreating(false)}>Cancel</Button><Button tone="ink" onClick={create}>Add draft</Button></>}>
        <div className="ob-form">
          <Field label="Title" wide><Input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder="Service agreement" /></Field>
          <Field label="Type"><Select value={draft.type} onChange={(e) => setDraft({ ...draft, type: e.target.value as Contract['type'], customerId: '' })}>{['Customer', 'Supplier', 'Partner', 'Other'].map((t) => <option key={t}>{t}</option>)}</Select></Field>
          {draft.type === 'Customer' && view.customers.length > 0 ? <Field label="With"><Select value={draft.customerId} onChange={(e) => { const c = view.customers.find((x) => x.id === e.target.value); setDraft({ ...draft, customerId: e.target.value, counterparty: c?.name ?? '', unitId: c?.unitId ?? draft.unitId }); }}><option value="">Choose a customer</option>{view.customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field> : <Field label="With"><Input value={draft.counterparty} onChange={(e) => setDraft({ ...draft, counterparty: e.target.value })} /></Field>}
          <Field label="Unit"><Select value={draft.unitId} onChange={(e) => setDraft({ ...draft, unitId: e.target.value })}>{view.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></Field>
          <Field label="Value in naira" hint="Leave empty if there is none."><Input inputMode="decimal" value={draft.value} onChange={(e) => setDraft({ ...draft, value: e.target.value })} /></Field>
          <Field label="Starts"><Input type="date" value={draft.effectiveDate} onChange={(e) => setDraft({ ...draft, effectiveDate: e.target.value })} /></Field>
          <Field label="Ends"><Input type="date" value={draft.expiryDate} onChange={(e) => setDraft({ ...draft, expiryDate: e.target.value })} /></Field>
        </div>
        {problem && <p className="ob-problem" role="alert">{problem}</p>}
      </Modal>
    </Page>
  );
};

export default Contracts;
