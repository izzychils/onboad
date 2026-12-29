import type * as Api from '../types/api';
import type { Account, TenantData, WorkTask } from '../types/workspace';
import { toCsv } from '../lib/csv';
import { ACC, agingOf, allocateShared, balanceSheet, balances, bankBalance, buildCashLines, invoiceState, invoiceTotals, profitAndLoss, type LedgerLine, type Profit } from '../lib/finance';
import { localDate, quarterEnd, quarterLabel, quarterMonths, quarterOf, shiftQuarter, today } from '../lib/format';
import { scorecard } from '../lib/goals';
import { found, no, ok, type OrgCall, type Route } from './kernel';
import { ledgerOf, paidOf } from './money';

/* Reports, downloads and closing. Every figure is a sum of the same ledger lines. */

const quarterIn = (c: OrgCall): string => {
  const quarter = c.q.get('quarter') ?? c.params.quarter ?? '';
  if (!/^\d{4}-Q[1-4]$/.test(quarter)) throw no(422, 'invalid', 'Choose a quarter, such as 2026-Q4.', 'quarter');
  return quarter;
};
const start = (quarter: string) => `${quarterMonths(quarter)[0]}-01`;

const unitIn = (c: OrgCall) => {
  const id = c.q.get('unit');
  if (id) found(c.view.units.find((u) => u.id === id), 'unit');
  return (unitId: string) => (id ? unitId === id : c.me.unitIds === 'all' || c.me.unitIds.includes(unitId));
};

const statements = (c: OrgCall) => c.need('reports.finance', 'Your role cannot see financial statements.');
const wholeCompany = (c: OrgCall) => {
  statements(c);
  c.everyUnit('This is about the whole company, so you need to see every unit.');
};

const figures = (p: Profit): Api.Figures => ({
  revenue: p.revenue, directCosts: p.directCosts, grossProfit: p.grossProfit, grossMargin: p.grossMargin, expenses: p.expenses, operatingProfit: p.operatingProfit, operatingMargin: p.operatingMargin, otherIncome: p.otherIncome, netProfit: p.netProfit,
});

const trial = (data: TenantData, day: string): Api.TrialRow[] => {
  const net = new Map<string, number>();
  for (const l of ledgerOf(data)) if (l.date <= day) net.set(l.accountId, (net.get(l.accountId) ?? 0) + l.debit - l.credit);
  return [...data.accounts].sort((a, b) => a.code.localeCompare(b.code)).flatMap((a) => {
    const value = net.get(a.id) ?? 0;
    return value ? [{ accountId: a.id, code: a.code, name: a.name, debit: Math.max(0, value), credit: Math.max(0, -value) }] : [];
  });
};

const cashBooks = new WeakMap<TenantData, LedgerLine[]>();
const cashOf = (data: TenantData): LedgerLine[] => {
  const known = cashBooks.get(data);
  if (known) return known;
  const lines = buildCashLines(data);
  cashBooks.set(data, lines);
  return lines;
};

const purposeOf = (a: Account): Api.CashPurpose => {
  if (a.id === ACC.held || a.id === ACC.payout) return 'heldForOthers';
  if (a.type === 'equity' || /loan/i.test(a.name)) return 'financing';
  if (a.type === 'asset' && a.id !== ACC.receivable) return 'investing';
  return 'operating';
};

const LATE: Array<keyof Omit<Api.Late, 'total'>> = ['notDue', 'days1to30', 'days31to60', 'days61to90', 'over90'];
const lateOut = (buckets: number[]): Api.Late => ({ ...(Object.fromEntries(LATE.map((key, i) => [key, buckets[i]])) as Omit<Api.Late, 'total'>), total: buckets.reduce((a, b) => a + b, 0) });

const work = (tasks: WorkTask[], quarter: string): Api.WorkTotals => {
  const done = tasks.filter((t) => t.status === 'Done' && t.completedAt && quarterOf(t.completedAt) === quarter);
  const open = tasks.filter((t) => t.status !== 'Done');
  const withDue = done.filter((t) => t.due);
  const onTime = withDue.filter((t) => localDate(t.completedAt ?? '') <= t.due).length;
  const hours = (key: 'estimateHours' | 'actualHours') => [...open, ...done].reduce((n, t) => n + t[key], 0);
  return { finished: done.length, onTime, withDue: withDue.length, open: open.length, late: open.filter((t) => t.due && t.due < today()).length, estimateHours: hours('estimateHours'), actualHours: hours('actualHours'), onTimeShare: withDue.length ? onTime / withDue.length : null };
};

/* ------------------------------------------------------------- closing */

const checkOf = (c: OrgCall, quarter: string): Api.CloseCheck => {
  const { data } = c;
  const closed = data.org.closedQuarters.includes(quarter);
  const problems: Api.ClosingNote[] = [];
  const warnings: Api.ClosingNote[] = [];
  const inside = data.transactions.filter((t) => quarterOf(t.postingDate) === quarter);
  if (quarterEnd(quarter) >= today()) problems.push({ code: 'not_over', message: `${quarterLabel(quarter)} is not over yet.`, refs: [] });
  if (data.org.openingDate && quarterEnd(quarter) < data.org.openingDate) problems.push({ code: 'before_books', message: 'This is before the books start.', refs: [] });
  const earlier = shiftQuarter(quarter, -1);
  if (data.org.openingDate && quarterEnd(earlier) >= data.org.openingDate && !data.org.closedQuarters.includes(earlier)) problems.push({ code: 'earlier_open', message: `Close ${quarterLabel(earlier)} first.`, refs: [] });
  const waiting = inside.filter((t) => t.status === 'submitted' || t.status === 'approved');
  if (waiting.length) problems.push({ code: 'waiting', message: 'Some transactions are still waiting to be approved or posted.', refs: waiting.map((t) => t.ref) });
  const noRate = inside.filter((t) => t.currency !== 'NGN' && !t.fxRate && t.status !== 'rejected');
  if (noRate.length) problems.push({ code: 'no_rate', message: 'Some foreign payments have no exchange rate.', refs: noRate.map((t) => t.ref) });
  const drafts = inside.filter((t) => t.status === 'draft' || t.status === 'rejected');
  if (drafts.length) warnings.push({ code: 'drafts', message: `${drafts.length} ${drafts.length === 1 ? 'draft is' : 'drafts are'} not posted. They will need a later date.`, refs: drafts.map((t) => t.ref) });
  const loose = data.bankRows.filter((r) => r.status === 'unmatched' && quarterOf(r.date) === quarter).length;
  if (loose) warnings.push({ code: 'unmatched', message: `${loose} bank ${loose === 1 ? 'line is' : 'lines are'} not matched yet.`, refs: [] });
  return { quarter, closed, canClose: !closed && problems.length === 0, problems: closed ? [] : problems, warnings: closed ? [] : warnings, trialBalance: trial(data, quarterEnd(quarter)) };
};
const mayClose = (c: OrgCall) => {
  c.need('finance.close', 'Your role cannot close a quarter.');
  c.everyUnit('Only someone who can see every unit can close a quarter.');
};

/* ----------------------------------------------------------- downloads */

type Table = Array<Array<string | number>>;
const n = (value: number) => value / 100;

const tables: Record<string, { may: Parameters<OrgCall['can']>[0]; rows: (c: OrgCall, quarter: string) => Table }> = {
  transactions: { may: 'ledger.view', rows: (c, quarter) => [['Ref', 'Date', 'Kind', 'Status', 'Who', 'What for', 'Account', 'Currency', 'Amount', 'Rate', 'Naira', 'Bank reference', 'Recorded by', 'Approved by', 'Proof', 'Reason'], ...c.view.transactions.filter((t) => quarterOf(t.postingDate) === quarter).map((t) => [t.ref, t.postingDate, t.kind, t.status, t.counterparty, t.memo, account(c, t.bankAccountId), t.currency, n(t.amount), t.fxRate ?? '', t.fxRate === null ? '' : n(Math.round(t.amount * t.fxRate)), t.externalRef, person(c, t.createdBy), person(c, t.approvedBy), t.evidence.join('; '), t.reason ?? ''])] },
  ledger: { may: 'ledger.view', rows: (c, quarter) => { const mine = unitIn(c); return [['Entry', 'Date', 'Source', 'What', 'Account', 'Unit', 'Debit', 'Credit'], ...ledgerOf(c.data).filter((l) => quarterOf(l.date) === quarter && mine(l.unitId)).map((l) => [l.entryId, l.date, l.source, l.memo, account(c, l.accountId), unitName(c, l.unitId), n(l.debit), n(l.credit)])]; } },
  'trial-balance': { may: 'reports.finance', rows: (c, quarter) => { const rows = trial(c.data, quarterEnd(quarter)); return [['Code', 'Account', 'Debit', 'Credit'], ...rows.map((r) => [r.code, r.name, n(r.debit), n(r.credit)]), ['', 'Total', n(rows.reduce((a, r) => a + r.debit, 0)), n(rows.reduce((a, r) => a + r.credit, 0))]]; } },
  invoices: { may: 'invoice.view', rows: (c, quarter) => [['Number', 'Customer', 'Unit', 'Date', 'Due', 'Status', 'Currency', 'Total', 'VAT', 'Received', 'Credited', 'To pay'], ...c.view.invoices.filter((i) => quarterOf(i.issueDate) === quarter).map((i) => { const s = invoiceState(i, paidOf(c.data)); return [i.number, c.data.customers.find((x) => x.id === i.customerId)?.name ?? '', unitName(c, i.unitId), i.issueDate, i.dueDate, s.status, i.currency, n(s.total), n(invoiceTotals(i).tax), n(s.received), n(s.credited), n(s.outstanding)]; })] },
  bank: { may: 'ledger.view', rows: (c, quarter) => [['Account', 'Date', 'Narration', 'Reference', 'Amount', 'Status', 'Matched to', 'Reason'], ...c.view.bankRows.filter((r) => quarterOf(r.date) === quarter).map((r) => [account(c, r.accountId), r.date, r.narration, r.reference, n(r.amount), r.status, r.payrollRunId ? 'Payroll' : r.txIds.map((id) => c.data.transactions.find((t) => t.id === id)?.ref ?? '').join('; '), r.reason ?? ''])] },
  customers: { may: 'customers.view', rows: (c) => [['Name', 'Legal name', 'Type', 'Unit', 'Stage', 'Owner', 'Location', 'Plan', 'Quantity', 'Renewal'], ...c.view.customers.map((x) => [x.name, x.legalName, x.type, unitName(c, x.unitId), x.stage, person(c, x.ownerId), x.location, x.plan, x.quantity, x.renewalDate ?? ''])] },
  tasks: { may: 'reports.view', rows: (c, quarter) => [['Task', 'Unit', 'Assigned to', 'Status', 'Priority', 'Due', 'Finished', 'Hours expected', 'Hours used'], ...c.view.tasks.filter((t) => t.status !== 'Done' || (t.completedAt && quarterOf(t.completedAt) === quarter)).map((t) => [t.title, unitName(c, t.unitId), person(c, t.assigneeId), t.status, t.priority, t.due, t.completedAt ? localDate(t.completedAt) : '', t.estimateHours, t.actualHours])] },
  goals: { may: 'reports.view', rows: (c, quarter) => [['Goal', 'Unit', 'Owner', 'Start', 'Target', 'Now', 'Weight', 'Deadline'], ...c.view.goals.filter((g) => g.quarter === quarter).map((g) => [g.title, unitName(c, g.unitId), person(c, g.ownerId), g.baseline, g.target, g.actual ?? '', g.weight, g.deadline])] },
};
const account = (c: OrgCall, id: string) => c.data.accounts.find((a) => a.id === id)?.name ?? '';
const person = (c: OrgCall, id?: string) => c.data.members.find((m) => m.id === id)?.name ?? '';
const unitName = (c: OrgCall, id: string) => c.data.units.find((u) => u.id === id)?.name ?? '';

export const reportRoutes: Array<Route<OrgCall>> = [
  ['GET', '/reports/overview', (c) => {
    c.need('finance.overview', 'Your role cannot see the finance overview.');
    const quarter = quarterIn(c);
    const last = shiftQuarter(quarter, -1);
    const mine = unitIn(c);
    const { data } = c;
    const lines = ledgerOf(data).filter((l) => mine(l.unitId));
    const at = (q: string) => figures(profitAndLoss(lines, data.accounts, (l) => quarterOf(l.date) === q));
    const whole = c.me.unitIds === 'all';
    const inNaira = balances(ledgerOf(data), data.accounts, () => true);
    const banks = data.accounts.filter((a) => a.isBank && a.active !== false).map((a) => ({ accountId: a.id, name: a.name, currency: a.currency ?? 'NGN', balance: bankBalance(data, a.id), balanceInNaira: inNaira.get(a.id) ?? 0 }));
    const open = c.data.invoices.filter((i) => mine(i.unitId));
    return ok({
      from: start(quarter), to: quarterEnd(quarter), currency: 'NGN', madeAt: c.now, quarter, comparedWith: last, totals: at(quarter), before: at(last),
      months: [...quarterMonths(last), ...quarterMonths(quarter)].map((month) => { const p = profitAndLoss(lines, data.accounts, (l) => l.date.startsWith(month)); return { month: `${month}-01`, revenue: p.revenue, costs: p.directCosts + p.expenses, profit: p.netProfit }; }),
      banks: whole ? banks : null, cash: whole ? banks.reduce((sum, b) => sum + b.balanceInNaira, 0) : null, heldForOthers: whole ? (inNaira.get(ACC.held) ?? 0) + (inNaira.get(ACC.payout) ?? 0) : null,
      customersOwe: agingOf(open, paidOf(data)).reduce((a, b) => a + b, 0), unmatchedBankLines: whole ? data.bankRows.filter((r) => r.status === 'unmatched').length : null, unfinished: data.transactions.filter((t) => ['draft', 'submitted', 'approved', 'rejected'].includes(t.status) && t.splits.every((s) => mine(s.unitId))).length,
    } satisfies Api.Overview, 'Overview');
  }],
  ['GET', '/reports/profit-and-loss', (c) => {
    statements(c);
    const quarter = quarterIn(c);
    const last = shiftQuarter(quarter, c.q.get('against') === 'year' ? -4 : -1);
    const basis = c.q.get('basis') === 'paid' ? 'paid' : 'earned';
    const mine = unitIn(c);
    const { data } = c;
    const lines = (basis === 'paid' ? cashOf(data) : ledgerOf(data)).filter((l) => mine(l.unitId));
    const inQ = (q: string) => (l: LedgerLine) => quarterOf(l.date) === q;
    const [now, before] = [balances(lines, data.accounts, inQ(quarter)), balances(lines, data.accounts, inQ(last))];
    const all = basis === 'paid' ? cashOf(data) : ledgerOf(data);
    const of = (unitId: string) => profitAndLoss(all, data.accounts, (l) => l.unitId === unitId && quarterOf(l.date) === quarter);
    const whole = c.me.unitIds === 'all';
    const common = of(data.org.sharedUnitId);
    const cost = common.expenses + common.directCosts - common.revenue - common.otherIncome;
    const share = allocateShared(data, cost);
    return ok({
      from: start(quarter), to: quarterEnd(quarter), currency: 'NGN', madeAt: c.now, quarter, basis, comparedWith: last,
      rows: data.accounts.filter((a) => ['revenue', 'direct_cost', 'expense', 'other_income'].includes(a.type) && (now.get(a.id) || before.get(a.id))).sort((a, b) => a.code.localeCompare(b.code)).map((a) => ({ accountId: a.id, code: a.code, name: a.name, type: a.type, group: a.group, amount: now.get(a.id) ?? 0, before: before.get(a.id) ?? 0 })),
      totals: figures(profitAndLoss(lines, data.accounts, inQ(quarter))), before: figures(profitAndLoss(lines, data.accounts, inQ(last))),
      byUnit: c.view.units.filter((u) => mine(u.id)).map((u) => {
        const p = of(u.id);
        const part = u.id === data.org.sharedUnitId ? (share.size ? -cost : 0) : share.get(u.id) ?? 0;
        return { unitId: u.id, ...figures(p), sharedCosts: whole ? part : null, afterSharedCosts: whole ? p.netProfit - part : null };
      }),
    } satisfies Api.ProfitAndLoss, 'Profit and loss');
  }],
  ['GET', '/reports/balance-sheet', (c) => {
    wholeCompany(c);
    const day = c.q.get('day') ?? today();
    const sheet = balanceSheet(ledgerOf(c.data), c.data.accounts, day);
    const out = ({ account: a, amount }: { account: Account; amount: number }): Api.SheetRow => ({ accountId: a.id, code: a.code, name: a.name, group: a.group, amount });
    return ok({
      day, currency: 'NGN', madeAt: c.now, assets: sheet.assets.map(out), liabilities: sheet.liabilities.map(out), equity: [...sheet.equity.map(out), { accountId: null, code: '', name: 'Profit kept in the business', group: 'Balance sheet', amount: sheet.earnings }],
      totalAssets: sheet.totalAssets, totalLiabilities: sheet.totalLiabilities, totalEquity: sheet.totalEquity, balances: sheet.totalAssets === sheet.totalLiabilities + sheet.totalEquity,
    } satisfies Api.BalanceSheet, 'Balance sheet');
  }],
  ['GET', '/reports/cash-flow', (c) => {
    wholeCompany(c);
    const quarter = quarterIn(c);
    const { data } = c;
    const byId = new Map(data.accounts.map((a) => [a.id, a]));
    const isBank = (l: LedgerLine) => byId.get(l.accountId)?.isBank === true;
    const entries = new Map<string, LedgerLine[]>();
    let before = 0;
    let opened = 0;
    for (const l of ledgerOf(data)) {
      if (isBank(l) && l.date < start(quarter)) before += l.debit - l.credit;
      if (quarterOf(l.date) !== quarter) continue;
      if (l.source === 'Opening balance') opened += isBank(l) ? l.debit - l.credit : 0;
      else entries.set(l.entryId, [...(entries.get(l.entryId) ?? []), l]);
    }
    const rows = new Map<string, { in: number; out: number }>();
    entries.forEach((entry) => {
      if (!entry.some(isBank)) return;
      for (const l of entry) {
        if (isBank(l)) continue;
        const row = rows.get(l.accountId) ?? { in: 0, out: 0 };
        rows.set(l.accountId, { in: row.in + l.credit, out: row.out + l.debit });
      }
    });
    const list = Array.from(rows, ([accountId, r]) => { const a = byId.get(accountId) as Account; return { accountId, name: a.name, purpose: purposeOf(a), in: r.in, out: r.out, net: r.in - r.out }; }).sort((a, b) => b.in + b.out - a.in - a.out);
    const purposes: Api.CashFlow['purposes'] = {};
    for (const r of list) { const p = purposes[r.purpose] ?? { in: 0, out: 0, net: 0 }; purposes[r.purpose] = { in: p.in + r.in, out: p.out + r.out, net: p.net + r.net }; }
    const net = list.reduce((sum, r) => sum + r.net, 0);
    const end = ledgerOf(data).filter((l) => isBank(l) && l.date <= quarterEnd(quarter)).reduce((sum, l) => sum + l.debit - l.credit, 0);
    return ok({ from: start(quarter), to: quarterEnd(quarter), currency: 'NGN', madeAt: c.now, quarter, start: before, openingBalances: opened, rows: list, purposes, net, end, balances: before + opened + net === end } satisfies Api.CashFlow, 'Cash flow');
  }],
  ['GET', '/reports/trial-balance', (c) => {
    wholeCompany(c);
    const quarter = quarterIn(c);
    const rows = trial(c.data, quarterEnd(quarter));
    return ok({ quarter, day: quarterEnd(quarter), currency: 'NGN', madeAt: c.now, rows, debit: rows.reduce((sum, r) => sum + r.debit, 0), credit: rows.reduce((sum, r) => sum + r.credit, 0) } satisfies Api.TrialBalance, 'Trial balance');
  }],
  ['GET', '/reports/receivables', (c) => {
    if (!c.can('reports.finance') && !c.can('invoice.view')) throw no(403, 'not_allowed', 'Your role cannot see who owes money.');
    const mine = unitIn(c);
    const paid = paidOf(c.data);
    const open = c.data.invoices.filter((i) => mine(i.unitId) && invoiceState(i, paid).outstanding > 0);
    return ok({
      day: today(), currency: 'NGN', madeAt: c.now, totals: lateOut(agingOf(open, paid)),
      customers: Array.from(new Set(open.map((i) => i.customerId))).map((customerId) => ({ customerId, ...lateOut(agingOf(open.filter((i) => i.customerId === customerId), paid)) })).sort((a, b) => b.total - a.total),
    } satisfies Api.Receivables, 'Who owes us');
  }],
  ['GET', '/reports/team', (c) => {
    c.need('reports.view', 'Your role cannot see team reports.');
    const quarter = quarterIn(c);
    const mine = unitIn(c);
    const tasks = c.view.tasks.filter((t) => mine(t.unitId));
    const goals = c.view.goals.filter((g) => g.quarter === quarter && mine(g.unitId));
    const people = Array.from(new Set(tasks.map((t) => t.assigneeId || null))).map((memberId) => ({ memberId, ...work(tasks.filter((t) => (t.assigneeId || null) === memberId), quarter) })).filter((p) => p.open + p.finished > 0);
    return ok({
      quarter, totals: work(tasks, quarter), people,
      goals: Array.from(new Set(goals.map((g) => g.unitId))).map((unitId) => { const card = scorecard(goals.filter((g) => g.unitId === unitId)); return { unitId, committed: card.committed, achieved: card.achieved, successRate: card.successRate, weighted: card.weighted }; }),
    } satisfies Api.TeamReport, 'Team report');
  }],

  ['GET', '/exports/:file', (c) => {
    c.need('export', 'Your role cannot download data.');
    const kind = c.params.file.replace(/\.csv$/, '');
    const table = found(tables[kind], 'download');
    c.need(table.may, 'Your role cannot see this data.');
    const quarter = quarterIn(c);
    const rows = table.rows(c, quarter);
    c.save('Downloaded data', `${kind}, ${quarterLabel(quarter)}`, (data) => data);
    return ok({ name: `${kind}-${quarter}.csv`, text: toCsv(rows) });
  }],

  ['GET', '/periods/:quarter/close-check', (c) => {
    mayClose(c);
    const check = checkOf(c, quarterIn(c));
    return ok(check, check.closed ? `${quarterLabel(check.quarter)} is closed.` : check.canClose ? 'Ready to close.' : 'Not ready to close yet.');
  }],
  ['POST', '/periods/:quarter/close', (c) => {
    mayClose(c);
    const quarter = quarterIn(c);
    const check = checkOf(c, quarter);
    const note = ((c.body as { note?: string } | undefined)?.note ?? '').trim();
    if (check.closed) throw no(409, 'quarter_closed', `${quarterLabel(quarter)} is already closed.`);
    if (check.problems.length) throw no(409, 'not_ready', check.problems[0].message, null, { problems: check.problems });
    if (check.warnings.length && !note) throw no(422, 'note_needed', `${check.warnings[0].message} Add a note to close anyway.`, 'note', { warnings: check.warnings });
    c.save('Closed a quarter', `${quarterLabel(quarter)}${note ? `: ${note}` : ''}`, (data) => ({ ...data, org: { ...data.org, closedQuarters: [...data.org.closedQuarters, quarter].sort() } }));
    return ok({ ...checkOf(c, quarter), closedAt: c.now, closedBy: c.me.id, note } satisfies Api.CloseCheck, `${quarterLabel(quarter)} is closed.`);
  }],
];
