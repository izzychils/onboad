import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckSquare, Clock, LifeBuoy, Plus } from 'lucide-react';
import { ActionError, useWorkspace } from '../../../context/WorkspaceContext';
import type { SupportTicket, TicketStatus } from '../../../types/workspace';
import { nextNumber, notify } from '../../../lib/actions';
import { addDays, dateTime, day, patch, plural, uid } from '../../../lib/format';
import { useCreateFlag, useOrgPath } from '../../../lib/hooks';
import { Bars } from '../../../components/ui/charts';
import { DataTable, type Column } from '../../../components/ui/DataTable';
import { Avatar, Badge, Button, Empty, Facts, Field, Input, Notice, Page, Panel, PersonChip, SearchBox, Segmented, Select, Stat, Stats, TextArea, UnitTag, useParam, type Tone } from '../../../components/ui/kit';
import { Drawer, Modal, ReasonDialog } from '../../../components/ui/overlay';
import { TaskForm } from '../../../components/work/TaskParts';

const FLOW: TicketStatus[] = ['New', 'Triaged', 'In progress', 'Waiting on customer', 'Resolved', 'Closed'];
const isOpen = (t: SupportTicket) => t.status !== 'Resolved' && t.status !== 'Closed';
const hours = (from: string, to: string) => (new Date(to).getTime() - new Date(from).getTime()) / 3600000;
const span = (h: number) => (h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : h < 48 ? `${Math.round(h)} hrs` : `${Math.round(h / 24)} days`);
const SLA_DAYS = { Critical: 1, Major: 3, Minor: 7 } as const;

/** Time left on the promise we made, or how far past it we are. */
const slaOf = (t: SupportTicket): { label: string; tone: Tone } => {
  if (!isOpen(t)) return t.resolvedAt && t.resolvedAt > t.slaDue ? { label: 'Missed', tone: 'neutral' } : { label: 'Met', tone: 'good' };
  if (t.status === 'Waiting on customer') return { label: 'Paused', tone: 'neutral' };
  const left = hours(new Date().toISOString(), t.slaDue);
  if (left < 0) return { label: `${span(-left)} late`, tone: 'bad' };
  return { label: `${span(left)} left`, tone: left < 24 ? 'warn' : 'info' };
};

const Support: React.FC = () => {
  const { view, me, can, act, inUnit, personName } = useWorkspace();
  const { to } = useOrgPath();
  const manage = can('support.manage');
  const [open, setOpen] = useParam('open');
  const [state, setState] = useParam('state', 'open');
  const [query, setQuery] = useState('');
  const [who, setWho] = useState('all');
  const [creating, setCreating] = useCreateFlag(manage);
  const [reply, setReply] = useState('');
  const [kind, setKind] = useState<'internal' | 'customer'>('internal');
  const [reopening, setReopening] = useState(false);
  const [tasking, setTasking] = useState(false);
  const blank = { title: '', description: '', customerId: '', severity: 'Minor' as SupportTicket['severity'], category: 'Accounts', assigneeId: me.id };
  const [draft, setDraft] = useState(blank);
  const own = view.tickets.filter((t) => inUnit(t.unitId));
  const name = (t: SupportTicket) => view.customers.find((c) => c.id === t.customerId)?.name ?? 'Unknown';
  const shown = own
    .filter((t) => state === 'all' || (state === 'open' ? isOpen(t) : state === 'mine' ? isOpen(t) && t.assigneeId === me.id : t.status === state))
    .filter((t) => who === 'all' || t.assigneeId === who)
    .filter((t) => `${t.number} ${t.title} ${name(t)} ${t.category}`.toLowerCase().includes(query.trim().toLowerCase()));
  const ticket = view.tickets.find((t) => t.id === open);
  useEffect(() => { setReply(''); setKind('internal'); }, [open]);

  const avg = (list: number[]) => (list.length ? span(list.reduce((a, b) => a + b, 0) / list.length) : 'N/A');
  const active = own.filter(isOpen);
  const agents = Array.from(new Set(own.map((t) => t.assigneeId)));
  const change = (t: SupportTicket, label: string, text: string, next: Partial<SupportTicket>, toast?: string) =>
    act(label, `${t.number}, ${t.title}`, (data, context) => {
      if (!context.can('support.manage')) throw new ActionError('Your role cannot change support cases.');
      const saved = { ...data, tickets: patch(data.tickets, t.id, { ...next, thread: [...t.thread, { id: uid('te'), by: me.id, at: context.now, kind: 'system' as const, body: text }] }) };
      return next.assigneeId ? notify(saved, context, next.assigneeId, `Case for you: ${t.title}`, name(t), `support?open=${t.id}`) : saved;
    }, toast);
  const move = (t: SupportTicket, status: TicketStatus, reason?: string) => {
    if (status === t.status) return;
    if (!reason && !isOpen(t) && FLOW.indexOf(status) < 4) return setReopening(true);
    change(t, reason ? 'Reopened a case' : 'Moved a case', reason ? `Reopened: ${reason}` : `Moved to ${status}`, { status, resolvedAt: status === 'Resolved' || status === 'Closed' ? t.resolvedAt ?? new Date().toISOString() : undefined }, `Moved to ${status}`);
  };
  const post = (t: SupportTicket) => {
    if (!reply.trim()) return;
    const ok = act(kind === 'customer' ? 'Logged a customer reply' : 'Added an internal note', t.number, (data, context) => ({
      ...data,
      tickets: patch(data.tickets, t.id, { thread: [...t.thread, { id: uid('te'), by: me.id, at: context.now, kind, body: reply.trim() }], firstResponseAt: kind === 'customer' ? t.firstResponseAt ?? context.now : t.firstResponseAt, status: t.status === 'New' ? 'Triaged' : t.status }),
      customers: kind === 'customer' ? patch(data.customers, t.customerId, { lastContact: context.now.slice(0, 10) }) : data.customers,
    }), kind === 'customer' ? 'Logged. Send it to them from your own email or phone' : 'Note added');
    if (ok) setReply('');
  };
  const create = () => {
    const id = uid('s');
    const ok = act('Opened a support case', draft.title, (data, context) => {
      const customer = data.customers.find((c) => c.id === draft.customerId);
      if (!customer) throw new ActionError('Choose which customer reported it.');
      if (!draft.title.trim()) throw new ActionError('Say what is wrong in one line.');
      const saved: SupportTicket = {
        id, number: nextNumber('SUP-', data.tickets.map((t) => t.number)).replace(/-0+/, '-'), title: draft.title.trim(), description: draft.description.trim(), customerId: customer.id, unitId: customer.unitId, severity: draft.severity,
        priority: draft.severity === 'Critical' ? 'Urgent' : draft.severity === 'Major' ? 'High' : 'Normal', category: draft.category, assigneeId: draft.assigneeId, status: 'New', createdAt: context.now, slaDue: `${addDays(context.now, SLA_DAYS[draft.severity])}T17:00:00Z`,
        thread: [{ id: uid('te'), by: me.id, at: context.now, kind: 'system', body: 'Case opened' }],
      };
      return notify({ ...data, tickets: [saved, ...data.tickets] }, context, draft.assigneeId, `New case: ${saved.title}`, customer.name, `support?open=${id}`);
    }, 'Case opened');
    if (!ok) return;
    setDraft(blank);
    setOpen(id);
  };

  const columns: Column<SupportTicket>[] = [
    { id: 'title', label: 'Case', cell: (t) => <span className="ob-cell-two">{t.title}<small>{t.number}, {name(t)}</small></span>, sort: (t) => t.title },
    { id: 'severity', label: 'Severity', cell: (t) => <Badge>{t.severity}</Badge>, sort: (t) => ['Critical', 'Major', 'Minor'].indexOf(t.severity) },
    { id: 'unit', label: 'Unit', cell: (t) => <UnitTag id={t.unitId} />, minor: true },
    { id: 'who', label: 'With', cell: (t) => <PersonChip id={t.assigneeId} />, sort: (t) => personName(t.assigneeId), minor: true },
    { id: 'status', label: 'Status', cell: (t) => <Badge>{t.status}</Badge>, sort: (t) => FLOW.indexOf(t.status) },
    { id: 'sla', label: 'Promise', cell: (t) => { const s = slaOf(t); return <Badge tone={s.tone}>{s.label}</Badge>; }, sort: (t) => (isOpen(t) ? t.slaDue : `9${t.slaDue}`) },
  ];

  return (
    <Page title="Support" lead="Every problem a customer reports, who has it, and whether we are keeping our promise." aside={manage && <Button tone="ink" icon={Plus} onClick={() => setCreating(true)}>New case</Button>}>
      <Stats>
        <Stat label="Open" value={String(active.length)} note={`${active.filter((t) => t.severity === 'Critical').length} critical`} />
        <Stat label="Past their promise" value={String(active.filter((t) => slaOf(t).tone === 'bad').length)} note="Start here" />
        <Stat label="First reply" value={avg(own.filter((t) => t.firstResponseAt).map((t) => hours(t.createdAt, t.firstResponseAt ?? '')))} note="on average" />
        <Stat label="Time to fix" value={avg(own.filter((t) => t.resolvedAt).map((t) => hours(t.createdAt, t.resolvedAt ?? '')))} note="on average" />
      </Stats>
      <div className="ob-toolbar">
        <Segmented label="Cases" value={state} onChange={setState} options={[{ id: 'open', label: 'Open', count: active.length }, { id: 'mine', label: 'Mine', count: active.filter((t) => t.assigneeId === me.id).length }, { id: 'all', label: 'All' }]} />
        <SearchBox value={query} onChange={setQuery} placeholder="Case, customer or topic" />
        <Select aria-label="Show cases with" value={who} onChange={(e) => setWho(e.target.value)}><option value="all">With anyone</option>{agents.map((id) => <option key={id} value={id}>{personName(id)}</option>)}</Select>
      </div>
      <DataTable label="Support cases" rows={shown} columns={columns} rowId={(t) => t.id} onOpen={(t) => setOpen(t.id)} initialSort={{ id: 'sla' }} empty={<Empty icon={LifeBuoy} title="Nothing here">{state === 'all' ? 'Cases you log will show up here.' : 'No open cases match. Well done.'}</Empty>} />
      <div className="ob-half">
        <Panel title="Who has what" note="Open cases for each person"><Bars format={String} rows={agents.map((id) => ({ id, label: personName(id), value: active.filter((t) => t.assigneeId === id).length })).sort((a, b) => b.value - a.value)} /></Panel>
        <Panel title="What people ask about" note="Every case so far"><Bars format={String} rows={Array.from(new Set(own.map((t) => t.category))).map((c) => ({ id: c, label: c, value: own.filter((t) => t.category === c).length })).sort((a, b) => b.value - a.value).slice(0, 4)} /></Panel>
      </div>

      {ticket && (
        <Drawer open onClose={() => setOpen('')} title={ticket.title} note={`${ticket.number}, ${ticket.category}`} wide footer={manage && isOpen(ticket) && <><Button icon={CheckSquare} disabled={Boolean(ticket.taskId)} onClick={() => setTasking(true)}>{ticket.taskId ? 'Task created' : 'Make a task'}</Button><Button tone="ink" onClick={() => move(ticket, 'Resolved')}>Mark resolved</Button></>}>
          <div className="ob-actions"><Badge>{ticket.severity}</Badge><Badge>{ticket.status}</Badge><Badge tone={slaOf(ticket).tone}>{slaOf(ticket).label}</Badge></div>
          {ticket.description && <p>{ticket.description}</p>}
          <Facts items={[['Customer', <Link key="c" className="ob-link" to={to(`customers/${ticket.customerId}`)}>{name(ticket)}</Link>], ['Opened', dateTime(ticket.createdAt)], ['Promised by', <span key="p"><Clock size={12} aria-hidden /> {dateTime(ticket.slaDue)}</span>], ['First reply', ticket.firstResponseAt ? `after ${span(hours(ticket.createdAt, ticket.firstResponseAt))}` : 'Not yet'], ...(ticket.taskId ? [['Task', <Link key="t" className="ob-link" to={to(`work/tasks?open=${ticket.taskId}`)}>Open the task</Link>] as [string, React.ReactNode]] : [])]} />
          {manage && (
            <div className="ob-form">
              <Field label="Status"><Select value={ticket.status} onChange={(e) => move(ticket, e.target.value as TicketStatus)}>{FLOW.map((s) => <option key={s}>{s}</option>)}</Select></Field>
              <Field label="With"><Select value={ticket.assigneeId} onChange={(e) => change(ticket, 'Passed on a case', `Passed to ${personName(e.target.value)}`, { assigneeId: e.target.value }, 'Passed on')}>{view.members.filter((m) => m.status === 'active').map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
            </div>
          )}
          <section>
            <h3 className="ob-h3">What happened</h3>
            <ul className="ob-case-thread">
              {ticket.thread.map((e) => e.kind === 'system' ? <li key={e.id} className="is-system"><span>{e.body}</span><small>{personName(e.by)}, {dateTime(e.at)}</small></li> : (
                <li key={e.id} className={`is-${e.kind}`}><Avatar name={personName(e.by)} size="sm" /><div><strong>{personName(e.by)}</strong> <small>{e.kind === 'customer' ? 'to the customer' : 'team only'}, {dateTime(e.at)}</small><p>{e.body}</p></div></li>
              ))}
            </ul>
          </section>
          {manage && (
            <section className="ob-reply">
              <Segmented label="Kind of reply" value={kind} onChange={setKind} options={[{ id: 'internal', label: 'Team only' }, { id: 'customer', label: 'Told the customer' }]} />
              <TextArea aria-label="Reply" value={reply} onChange={(e) => setReply(e.target.value)} placeholder={kind === 'internal' ? 'Only your team sees this' : 'What did you tell them?'} />
              {kind === 'customer' && <p className="ob-muted">This keeps a record. Onboad does not send emails to customers yet.</p>}
              <div><Button size="sm" tone="ink" disabled={!reply.trim()} onClick={() => post(ticket)}>{kind === 'internal' ? 'Add note' : 'Log reply'}</Button></div>
            </section>
          )}
          {!isOpen(ticket) && <Notice>Closed on {day(ticket.resolvedAt)}. Move it back to an open status to reopen it, with a reason.</Notice>}
        </Drawer>
      )}
      <ReasonDialog open={reopening} onClose={() => setReopening(false)} title="Reopen this case?" note="Say what came back, so the next person starts from there." confirm="Reopen" onConfirm={(reason) => ticket && move(ticket, 'In progress', reason)} />
      {ticket && <TaskForm open={tasking} onClose={() => setTasking(false)} preset={{ title: ticket.title, description: ticket.description, unitId: ticket.unitId, priority: ticket.priority, assigneeId: ticket.assigneeId, source: ticket.number }} onSaved={(task) => change(ticket, 'Linked a task to a case', `Task created: ${task.title}`, { taskId: task.id })} />}
      <Modal open={creating} onClose={() => setCreating(false)} title="New support case" footer={<><Button onClick={() => setCreating(false)}>Cancel</Button><Button tone="ink" onClick={create}>Open case</Button></>}>
        <div className="ob-form">
          <Field label="Customer" wide><Select value={draft.customerId} onChange={(e) => setDraft({ ...draft, customerId: e.target.value })}><option value="">Choose a customer</option>{view.customers.filter((c) => c.stage !== 'Churned').map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
          <Field label="What is wrong?" wide><Input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></Field>
          <Field label="Details" wide><TextArea value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></Field>
          <Field label="How bad is it?" hint={`We promise a fix within ${plural(SLA_DAYS[draft.severity], 'day')}.`}><Select value={draft.severity} onChange={(e) => setDraft({ ...draft, severity: e.target.value as SupportTicket['severity'] })}><option value="Critical">Critical: they cannot work</option><option value="Major">Major: it hurts</option><option value="Minor">Minor: annoying</option></Select></Field>
          <Field label="Topic"><Input value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })} list="topics" /></Field>
          <datalist id="topics">{Array.from(new Set(own.map((t) => t.category))).map((c) => <option key={c} value={c} />)}</datalist>
          <Field label="Give it to" wide><Select value={draft.assigneeId} onChange={(e) => setDraft({ ...draft, assigneeId: e.target.value })}>{view.members.filter((m) => m.status === 'active').map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
        </div>
      </Modal>
    </Page>
  );
};

export default Support;
