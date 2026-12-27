import React, { useState } from 'react';
import { Lock, Plus, Printer, Send, Users, Wallet } from 'lucide-react';
import { ActionError, useWorkspace } from '../../../context/WorkspaceContext';
import type { Channel, Compensation, PayrollLine, PayrollRun } from '../../../types/workspace';
import { approvePay, recordPay } from '../../../lib/actions';
import { payDue, payGross, payNet, payPaid, runTotals } from '../../../lib/finance';
import { dateTime, day, money, moneyInput, moneyShort, monthEnd, monthName, parseMoney, patch, plural, today, uid } from '../../../lib/format';
import { Paper, Sum } from '../../../components/finance/Paper';
import { DataTable, type Column } from '../../../components/ui/DataTable';
import { Badge, Button, Empty, Facts, Field, Input, Notice, Page, Panel, PersonChip, Row, RowList, Segmented, Select, Stat, Stats, TextArea, Timeline, UnitTag, useParam } from '../../../components/ui/kit';
import { Drawer, Modal, ReasonDialog } from '../../../components/ui/overlay';

const PER_MONTH = { Monthly: 1, Weekly: 52 / 12, Quarterly: 1 / 3 } as const;
const payState = (line: PayrollLine) => (!line.approvedBy ? 'Waiting' : payDue(line) <= 0 ? 'Paid' : payPaid(line) > 0 ? 'Part paid' : 'Approved');

const Runs: React.FC = () => {
  const { view, me, can, act, personName } = useWorkspace();
  const runs = [...view.payrollRuns].sort((a, b) => b.period.localeCompare(a.period));
  const [period, setPeriod] = useParam('run', runs[0]?.period ?? '');
  const [open, setOpen] = useState('');
  const [paying, setPaying] = useState('');
  const [undoing, setUndoing] = useState('');
  const [payment, setPayment] = useState({ amount: '', date: today(), reference: '', channel: 'Bank transfer' as Channel, accountId: 'a-1010' });
  const run = runs.find((r) => r.period === period) ?? runs[0];
  const next = (() => { const last = runs[0]?.period ?? today().slice(0, 7); const at = Number(last.slice(0, 4)) * 12 + Number(last.slice(5, 7)); return `${Math.floor(at / 12)}-${String((at % 12) + 1).padStart(2, '0')}`; })();

  const prepare = () => {
    const ok = act('Prepared payroll', monthName(next), (data, context) => {
      if (!context.can('payroll.prepare')) throw new ActionError('Your role cannot prepare payroll.');
      if (data.payrollRuns.some((r) => r.period === next)) throw new ActionError(`${monthName(next)} already has a payroll.`);
      const active = data.compensation.filter((c) => c.active && c.effectiveFrom <= monthEnd(next) && data.members.find((m) => m.id === c.memberId)?.status === 'active');
      if (!active.length) throw new ActionError('Nobody has a pay record yet.');
      const created: PayrollRun = {
        id: `pr-${next}`, period: next, status: 'draft', preparedBy: context.me.id, history: [{ at: context.now, by: context.me.id, text: 'Prepared from pay records' }],
        lines: active.map((c) => { const base = Math.round(c.rate * PER_MONTH[c.frequency]); return { id: uid('pl'), memberId: c.memberId, unitId: c.unitId, base, allowance: Math.round(base * 0.05), bonus: 0, reimbursement: 0, deductions: Math.round(base * 0.08), payments: [] }; }),
      };
      return { ...data, payrollRuns: [...data.payrollRuns, created] };
    }, 'Draft ready. Check each line before you submit');
    if (ok) setPeriod(next);
  };

  if (!run) return <Empty icon={Users} title="No payroll yet" action={can('payroll.prepare') && <Button tone="ink" onClick={prepare}>Prepare {monthName(next)}</Button>}>Add pay records first, then prepare a month.</Empty>;
  const totals = runTotals(run);
  const line = run.lines.find((l) => l.id === open);
  const payLine = run.lines.find((l) => l.id === paying);
  const waiting = run.lines.filter((l) => !l.approvedBy && l.memberId !== me.id);
  const mayApprove = can('payroll.approve') && run.status === 'submitted' && run.preparedBy !== me.id && waiting.length > 0;
  const setLine = (id: string, change: Partial<PayrollLine>) => act('Edited a pay line', `${personName(run.lines.find((l) => l.id === id)?.memberId)}, ${monthName(run.period)}`, (data, context) => {
    if (!context.can('payroll.prepare')) throw new ActionError('Your role cannot edit payroll.');
    return { ...data, payrollRuns: patch(data.payrollRuns, run.id, { lines: patch(run.lines, id, change) }) };
  });
  const startPay = (l: PayrollLine) => { setPayment({ amount: moneyInput(payDue(l)), date: today(), reference: '', channel: 'Bank transfer', accountId: 'a-1010' }); setPaying(l.id); };

  const columns: Column<PayrollLine>[] = [
    { id: 'who', label: 'Person', cell: (l) => <PersonChip id={l.memberId} />, sort: (l) => personName(l.memberId) },
    { id: 'unit', label: 'Charged to', cell: (l) => <UnitTag id={l.unitId} />, minor: true },
    { id: 'gross', label: 'Before deductions', align: 'end', cell: (l) => money(payGross(l)), sort: payGross, minor: true },
    { id: 'off', label: 'Deductions', align: 'end', cell: (l) => money(l.deductions), sort: (l) => l.deductions, minor: true },
    { id: 'net', label: 'To pay', align: 'end', cell: (l) => <strong>{money(payNet(l))}</strong>, sort: payNet },
    { id: 'due', label: 'Still owed', align: 'end', cell: (l) => (payDue(l) > 0 ? money(payDue(l)) : <span className="ob-muted">None</span>), sort: payDue },
    { id: 'state', label: 'Status', cell: (l) => <Badge tone={payState(l) === 'Waiting' ? 'warn' : undefined}>{payState(l)}</Badge>, sort: payState },
  ];

  return (
    <>
      <div className="ob-toolbar">
        <Select aria-label="Month" value={run.period} onChange={(e) => setPeriod(e.target.value)}>{runs.map((r) => <option key={r.id} value={r.period}>{monthName(r.period)}</option>)}</Select>
        <Badge>{run.status === 'draft' ? 'Draft' : run.status === 'submitted' ? 'Submitted' : 'Approved'}</Badge>
        <span className="ob-grow" />
        {can('payroll.prepare') && run.status === 'draft' && <Button tone="ink" icon={Send} onClick={() => act('Submitted payroll', monthName(run.period), (data, context) => ({ ...data, payrollRuns: patch(data.payrollRuns, run.id, { status: 'submitted', history: [...run.history, { at: context.now, by: context.me.id, text: 'Submitted for approval' }] }) }), 'Sent for approval')}>Submit for approval</Button>}
        {can('payroll.prepare') && run.status !== 'draft' && !runs.some((r) => r.period === next) && <Button icon={Plus} onClick={prepare}>Prepare {monthName(next)}</Button>}
        {mayApprove && <Button tone="ink" onClick={() => act('Approved payroll', monthName(run.period), approvePay(run.id, waiting.map((l) => l.id)), 'Pay approved')}>Approve {plural(waiting.length, 'person', 'people')}</Button>}
      </div>
      <Stats>
        <Stat label="Before deductions" value={moneyShort(totals.gross)} note={plural(run.lines.length, 'person', 'people')} />
        <Stat label="Deductions" value={moneyShort(totals.deductions)} note="Held to pay on" />
        <Stat label="Paid" value={moneyShort(totals.paid)} note={`of ${moneyShort(totals.net)}`} />
        <Stat label="Still owed" value={moneyShort(totals.due)} note={totals.due ? plural(run.lines.filter((l) => payDue(l) > 0).length, 'person', 'people') : 'Everyone is paid'} />
      </Stats>
      {run.status === 'submitted' && run.lines.some((l) => l.memberId === me.id && !l.approvedBy) && can('payroll.approve') && <Notice>Your own pay is in this run. Someone else has to approve that line.</Notice>}
      <DataTable label={`Payroll for ${monthName(run.period)}`} rows={run.lines} columns={columns} rowId={(l) => l.id} onOpen={(l) => setOpen(l.id)} initialSort={{ id: 'who' }} pageSize={15} />
      <Panel title="History"><Timeline items={run.history} format={dateTime} /></Panel>

      <Drawer open={Boolean(line)} onClose={() => setOpen('')} title={line ? personName(line.memberId) : ''} note={monthName(run.period)} footer={line?.approvedBy && payDue(line) > 0 && can('payroll.record') && <Button tone="ink" onClick={() => startPay(line)}>Record payment</Button>}>
        {line && (
          <>
            {run.status === 'draft' && can('payroll.prepare') ? (
              <div className="ob-form">
                {(['base', 'allowance', 'bonus', 'reimbursement', 'deductions'] as const).map((key) => <Field key={key} label={{ base: 'Base pay', allowance: 'Allowance', bonus: 'Bonus', reimbursement: 'Money back for expenses', deductions: 'Deductions' }[key]}><Input key={line.id + key} inputMode="decimal" defaultValue={moneyInput(line[key])} onBlur={(e) => { const value = parseMoney(e.target.value || '0'); if (value !== null && value >= 0 && value !== line[key]) setLine(line.id, { [key]: value }); }} /></Field>)}
              </div>
            ) : (
              <Facts items={[['Base pay', money(line.base)], ['Allowance', money(line.allowance)], ['Bonus', money(line.bonus)], ['Money back for expenses', money(line.reimbursement)], ['Deductions', `-${money(line.deductions)}`]]} />
            )}
            <div className="ob-amount-hero"><strong>{money(payNet(line))}</strong><Badge tone={payState(line) === 'Waiting' ? 'warn' : undefined}>{payState(line)}</Badge></div>
            <Facts items={[['Prepared by', personName(run.preparedBy)], ['Approved by', line.approvedBy ? personName(line.approvedBy) : 'Not yet'], ['Still owed', money(payDue(line))]]} />
            <section>
              <h3 className="ob-h3">Payments</h3>
              {line.payments.length === 0 && <p className="ob-muted">None recorded.</p>}
              <RowList>{line.payments.map((p) => <Row key={p.id} done={p.reversed} title={money(p.amount)} detail={`${day(p.paidAt)}, ${p.reference || p.channel}, recorded by ${personName(p.recordedBy)}`} end={p.reversed ? <Badge>Reversed</Badge> : can('payroll.record') && <Button size="sm" tone="quiet" onClick={() => setUndoing(p.id)}>Reverse</Button>} />)}</RowList>
            </section>
          </>
        )}
      </Drawer>
      <Modal open={Boolean(payLine)} onClose={() => setPaying('')} title={payLine ? `Payment to ${personName(payLine.memberId)}` : ''} note="Record a transfer you have already made from your bank." footer={<><Button onClick={() => setPaying('')}>Cancel</Button><Button tone="ink" onClick={() => { if (payLine && act('Recorded a pay transfer', `${personName(payLine.memberId)}, ${monthName(run.period)}`, recordPay(run.id, payLine.id, { amount: parseMoney(payment.amount) ?? 0, paidAt: `${payment.date}T09:00:00Z`, channel: payment.channel, reference: payment.reference, accountId: payment.accountId }), 'Payment recorded')) setPaying(''); }}>Record payment</Button></>}>
        <div className="ob-form">
          <Field label="Amount" hint={payLine && `${money(payDue(payLine))} is owed. Enter less to pay part of it.`}><Input inputMode="decimal" value={payment.amount} onChange={(e) => setPayment({ ...payment, amount: e.target.value })} /></Field>
          <Field label="Date paid"><Input type="date" max={today()} value={payment.date} onChange={(e) => e.target.value && setPayment({ ...payment, date: e.target.value })} /></Field>
          <Field label="From account"><Select value={payment.accountId} onChange={(e) => setPayment({ ...payment, accountId: e.target.value })}>{view.accounts.filter((a) => a.isBank && a.currency === 'NGN').map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select></Field>
          <Field label="Bank reference"><Input value={payment.reference} onChange={(e) => setPayment({ ...payment, reference: e.target.value })} /></Field>
        </div>
      </Modal>
      <ReasonDialog open={Boolean(undoing)} onClose={() => setUndoing('')} title="Reverse this payment?" note="Use this if the transfer failed or was recorded by mistake. It stays on record." confirm="Reverse" danger onConfirm={(reason) => line && act('Reversed a pay transfer', `${personName(line.memberId)}: ${reason}`, (data, context) => ({ ...data, payrollRuns: patch(data.payrollRuns, run.id, { lines: patch(run.lines, line.id, { payments: line.payments.map((p) => (p.id === undoing ? { ...p, reversed: true } : p)) }), history: [...run.history, { at: context.now, by: context.me.id, text: `Reversed a payment to ${personName(line.memberId)}: ${reason}` }] }) }), 'Payment reversed')} />
    </>
  );
};

const PayRecords: React.FC = () => {
  const { view, me, can, act, personName } = useWorkspace();
  const [editing, setEditing] = useState<Compensation | null>(null);
  const [draft, setDraft] = useState({ memberId: '', rate: '', from: today(), reason: '', unitId: '', workType: 'Employee' as Compensation['workType'], frequency: 'Monthly' as Compensation['frequency'] });
  const without = view.members.filter((m) => m.status !== 'offboarded' && !view.compensation.some((c) => c.memberId === m.id));
  const start = (c?: Compensation) => {
    setDraft(c ? { memberId: c.memberId, rate: moneyInput(c.rate), from: today(), reason: '', unitId: c.unitId, workType: c.workType, frequency: c.frequency } : { ...draft, memberId: without[0]?.id ?? '', rate: '', reason: '', unitId: view.units[0]?.id ?? '' });
    setEditing(c ?? { id: '', memberId: '', workType: 'Employee', unitId: '', rate: 0, currency: 'NGN', frequency: 'Monthly', effectiveFrom: today(), active: true, history: [] });
  };
  const save = () => {
    const ok = editing && act(editing.id ? 'Changed a pay record' : 'Added a pay record', personName(draft.memberId), (data, context) => {
      if (!context.can('payroll.prepare')) throw new ActionError('Your role cannot change pay records.');
      if (draft.memberId === me.id) throw new ActionError('Someone else has to change your own pay.');
      const rate = parseMoney(draft.rate);
      if (!draft.memberId || !rate || rate <= 0) throw new ActionError('Choose a person and enter their pay.');
      if (editing.id && draft.reason.trim().length < 3) throw new ActionError('Say why the pay is changing.');
      const text = editing.id ? `Changed from ${money(editing.rate)} to ${money(rate)} from ${day(draft.from)}: ${draft.reason.trim()}` : 'Pay agreed and recorded';
      const saved: Compensation = { ...editing, id: editing.id || uid('comp'), memberId: draft.memberId, unitId: draft.unitId, workType: draft.workType, frequency: draft.frequency, rate, effectiveFrom: draft.from, history: [...editing.history, { at: context.now, by: context.me.id, text }] };
      return { ...data, compensation: editing.id ? patch(data.compensation, editing.id, saved) : [...data.compensation, saved] };
    }, 'Pay record saved. The next payroll uses it');
    if (ok) setEditing(null);
  };
  const columns: Column<Compensation>[] = [
    { id: 'who', label: 'Person', cell: (c) => <PersonChip id={c.memberId} />, sort: (c) => personName(c.memberId) },
    { id: 'type', label: 'Type', cell: (c) => c.workType, sort: (c) => c.workType, minor: true },
    { id: 'unit', label: 'Charged to', cell: (c) => <UnitTag id={c.unitId} />, minor: true },
    { id: 'from', label: 'Since', cell: (c) => day(c.effectiveFrom), sort: (c) => c.effectiveFrom },
    { id: 'rate', label: 'Pay', align: 'end', cell: (c) => <span className="ob-cell-two"><strong>{money(c.rate, c.currency)}</strong><small>{c.frequency}</small></span>, sort: (c) => c.rate },
  ];
  return (
    <>
      {can('payroll.prepare') && without.length > 0 && <Notice action={<Button size="sm" icon={Plus} onClick={() => start()}>Add pay record</Button>}>{plural(without.length, 'person has', 'people have')} no pay record: {without.map((m) => m.name).join(', ')}.</Notice>}
      <DataTable label="Pay records" rows={view.compensation} columns={columns} rowId={(c) => c.id} onOpen={can('payroll.prepare') ? (c) => start(c) : undefined} initialSort={{ id: 'who' }} pageSize={15} />
      <Modal open={editing !== null} onClose={() => setEditing(null)} title={editing?.id ? `Pay for ${personName(editing.memberId)}` : 'New pay record'} footer={<><Button onClick={() => setEditing(null)}>Cancel</Button><Button tone="ink" onClick={save}>Save</Button></>}>
        <div className="ob-form">
          {!editing?.id && <Field label="Person" wide><Select value={draft.memberId} onChange={(e) => setDraft({ ...draft, memberId: e.target.value })}>{without.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>}
          <Field label="Pay in naira"><Input inputMode="decimal" value={draft.rate} onChange={(e) => setDraft({ ...draft, rate: e.target.value })} /></Field>
          <Field label="How often"><Select value={draft.frequency} onChange={(e) => setDraft({ ...draft, frequency: e.target.value as Compensation['frequency'] })}><option>Monthly</option><option>Weekly</option><option>Quarterly</option></Select></Field>
          <Field label="Type"><Select value={draft.workType} onChange={(e) => setDraft({ ...draft, workType: e.target.value as Compensation['workType'] })}><option>Employee</option><option>Contractor</option></Select></Field>
          <Field label="Charged to"><Select value={draft.unitId} onChange={(e) => setDraft({ ...draft, unitId: e.target.value })}>{view.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></Field>
          <Field label="From"><Input type="date" value={draft.from} onChange={(e) => e.target.value && setDraft({ ...draft, from: e.target.value })} /></Field>
          {editing?.id && <Field label="Why is it changing?" wide><TextArea value={draft.reason} onChange={(e) => setDraft({ ...draft, reason: e.target.value })} /></Field>}
        </div>
        {editing && editing.history.length > 0 && <Timeline items={editing.history} format={dateTime} />}
      </Modal>
    </>
  );
};

const Payroll: React.FC = () => {
  const [tab, setTab] = useParam('tab', 'runs');
  return (
    <Page title="Payroll" lead="One person prepares, another approves, and a third records the transfers. Nobody approves their own pay.">
      <Segmented label="Section" value={tab} onChange={setTab} options={[{ id: 'runs', label: 'Monthly payroll' }, { id: 'records', label: 'Pay records' }]} />
      {tab === 'records' ? <PayRecords /> : <Runs />}
      <Notice><Lock size={13} aria-hidden /> Only roles with payroll access see this page. Managers do not get it by managing someone, and names never reach the ledger.</Notice>
    </Page>
  );
};

export const MyPay: React.FC = () => {
  const { view, me } = useWorkspace();
  const mine = view.payrollRuns.filter((r) => r.status !== 'draft').map((run) => ({ run, line: run.lines.find((l) => l.memberId === me.id) })).filter((x): x is { run: PayrollRun; line: PayrollLine } => Boolean(x.line)).sort((a, b) => b.run.period.localeCompare(a.run.period));
  const [period, setPeriod] = useParam('month', mine[0]?.run.period ?? '');
  const picked = mine.find((x) => x.run.period === period) ?? mine[0];
  const comp = view.compensation.find((c) => c.memberId === me.id);
  const brand = view.units.find((u) => u.id === view.org.sharedUnitId)?.brand ?? view.units[0]?.brand;
  if (!picked) return <Page title="My pay"><Empty icon={Wallet} title="No pay records yet">Your payslips appear here once payroll has been submitted.</Empty></Page>;
  const { line, run } = picked;
  const year = run.period.slice(0, 4);
  return (
    <Page title="My pay" lead="Private to you and the people who run payroll." aside={<Button icon={Printer} onClick={() => window.print()}>Print or save PDF</Button>}>
      <Stats>
        <Stat label={`Paid in ${year}`} value={money(mine.filter((x) => x.run.period.startsWith(year)).reduce((n, x) => n + payPaid(x.line), 0))} />
        <Stat label="Owed to you" value={money(mine.reduce((n, x) => n + Math.max(0, payDue(x.line)), 0))} note={mine.some((x) => !x.line.approvedBy) ? 'Includes pay waiting for approval' : undefined} />
        {comp && <Stat label="Agreed pay" value={money(comp.rate, comp.currency)} note={`${comp.frequency}, since ${day(comp.effectiveFrom)}`} />}
      </Stats>
      <div className="ob-split">
        <Paper brand={{ ...brand, tradingName: view.org.name, registeredName: view.org.legalName, footer: 'Ask HR if anything here looks wrong.' }} kind="Payslip" number={monthName(run.period)}>
          <section className="ob-paper-meta"><div><h3>Paid to</h3><strong>{me.name}</strong><small>{me.title}</small></div><dl><div><dt>Month</dt><dd>{monthName(run.period)}</dd></div><div><dt>Status</dt><dd>{payState(line)}</dd></div></dl></section>
          <table><thead><tr><th>Item</th><th>Amount</th></tr></thead><tbody>{([['Base pay', line.base], ['Allowance', line.allowance], ['Bonus', line.bonus], ['Money back for expenses', line.reimbursement], ['Deductions', -line.deductions]] as const).filter(([, v]) => v).map(([label, v]) => <tr key={label}><td>{label}</td><td>{v < 0 ? '-' : ''}{money(Math.abs(v))}</td></tr>)}</tbody></table>
          <Sum stamp={payState(line) === 'Paid' ? 'Paid' : undefined}><div className="is-total"><dt>Pay for the month</dt><dd>{money(payNet(line))}</dd></div>{payPaid(line) > 0 && <div><dt>Received</dt><dd>{money(payPaid(line))}</dd></div>}{payDue(line) > 0 && <div><dt>Still to come</dt><dd>{money(payDue(line))}</dd></div>}</Sum>
        </Paper>
        <Panel title="Every month">
          <RowList>{mine.map((x) => <Row key={x.run.id} title={monthName(x.run.period)} onOpen={() => setPeriod(x.run.period)} end={<><Badge tone={payState(x.line) === 'Waiting' ? 'warn' : undefined}>{payState(x.line)}</Badge><span className="ob-num">{money(payNet(x.line))}</span></>} />)}</RowList>
        </Panel>
      </div>
    </Page>
  );
};

export default Payroll;
