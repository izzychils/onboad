import type * as Api from '../types/api';
import type { Budget, BudgetLine, BudgetVersion, ExpenseRequest, RecurringExpense } from '../types/workspace';
import { decideExpense, notify } from '../lib/actions';
import { budgetProgress } from '../lib/finance';
import { money, patch, quarterOf, uid } from '../lib/format';
import { found, no, ok, type OrgCall, type Route } from './kernel';
import { ledgerOf } from './money';
import { versionOf } from './store';

/* Budgets, asking to spend, and regular payments. */

const sum = (lines: BudgetLine[]) => lines.reduce((n, l) => n + l.approved, 0);

/** The sample budgets started with a history and no versions, so those are read from it. */
const versionsOf = (b: Budget): BudgetVersion[] => {
  if (b.versions) return b.versions;
  const first = b.history[0];
  const agreed = b.status === 'approved';
  return [{ number: 1, reason: '', changedBy: b.createdBy ?? b.ownerId, changedAt: first?.at ?? '', approvedBy: agreed ? first?.by ?? null : null, approvedAt: agreed ? first?.at ?? null : null, total: sum(b.lines) }];
};

const plain = (lines: BudgetLine[]) => lines.map((l) => ({ accountId: l.accountId, approved: l.approved, reforecast: l.reforecast ?? null }));

const budgetOut = (c: OrgCall, b: Budget): Api.Budget => {
  const { rows, total } = budgetProgress(b, c.data, ledgerOf(c.data));
  const draft = b.status === 'draft';
  const versions = versionsOf(b);
  return {
    id: b.id, name: b.name, unitId: b.unitId, projectId: b.projectId ?? null, period: b.quarter, ownerId: b.ownerId, fundingSource: b.fundingSource, createdBy: b.createdBy ?? b.ownerId, status: draft ? 'draft' : b.waiting ? 'change waiting' : 'approved',
    lines: rows.map((r) => ({ accountId: r.accountId, approved: r.approved, reforecast: r.reforecast ?? null, spent: r.actual, committed: r.committed, left: r.remaining, baseline: draft ? null : r.baseline ?? r.approved })),
    totals: { approved: total.approved, spent: total.actual, committed: total.committed, left: total.remaining },
    waiting: draft ? { number: versions.length, changedBy: versions[versions.length - 1].changedBy, reason: '', lines: plain(b.lines) } : b.waiting ? { number: versions.length, changedBy: b.waiting.changedBy, reason: b.waiting.reason, lines: plain(b.waiting.lines) } : null,
    versions, version: versionOf(b),
  };
};
const budgetDetail = (c: OrgCall, id: string): Api.BudgetDetail => {
  const b = found(c.view.budgets.find((x) => x.id === id), 'budget');
  return { ...budgetOut(c, b), history: b.history };
};

const costOnly = (c: OrgCall, accountId: string) => {
  const account = c.data.accounts.find((a) => a.id === accountId);
  if (account?.type !== 'direct_cost' && account?.type !== 'expense') throw no(422, 'invalid', 'Choose a cost from the list.', 'accountId');
};
const ownUnit = (c: OrgCall, unitId: string) => {
  if (!c.view.units.some((u) => u.id === unitId)) throw no(422, 'invalid', 'Choose a unit from the list.', 'unitId');
};

interface BudgetForm {
  name?: string;
  unitId: string;
  projectId?: string | null;
  period: string;
  ownerId?: string;
  fundingSource?: string;
  lines?: Array<{ accountId: string; approved: number; reforecast?: number | null }>;
  reason?: string;
}
const linesIn = (c: OrgCall, lines: NonNullable<BudgetForm['lines']>): BudgetLine[] => {
  lines.forEach((l) => costOnly(c, l.accountId));
  if (new Set(lines.map((l) => l.accountId)).size !== lines.length) throw no(422, 'invalid', 'Use each category once.', 'lines');
  return lines.map((l) => ({ accountId: l.accountId, approved: l.approved, reforecast: l.reforecast ?? undefined }));
};
const ownerIn = (c: OrgCall, id?: string) => {
  if (id && !c.data.members.some((m) => m.id === id && m.status === 'active')) throw no(422, 'invalid', 'Choose an owner from the list.', 'ownerId');
};

/* ----------------------------------------------------------- asking to spend */

const decides = (c: OrgCall) => c.can('budget.manage') || c.can('finance.approve');
const seen = (c: OrgCall) => c.data.expenseRequests.filter((r) => r.requestedBy === c.me.id || ((decides(c) || c.can('budget.view')) && (c.me.unitIds === 'all' || c.me.unitIds.includes(r.unitId))));

const requestOut = (c: OrgCall, r: ExpenseRequest): Api.ExpenseRequest => {
  const budget = c.data.budgets.find((b) => b.status === 'approved' && b.unitId === r.unitId && b.quarter === quarterOf(r.neededBy) && b.lines.some((l) => l.accountId === r.accountId));
  const left = budget && (decides(c) || c.can('budget.view')) ? budgetProgress(budget, c.data, ledgerOf(c.data)).rows.find((l) => l.accountId === r.accountId)?.remaining ?? null : null;
  return {
    id: r.id, title: r.title, vendor: r.vendor, amount: r.amount, unitId: r.unitId, accountId: r.accountId, projectId: r.projectId ?? null, neededBy: r.neededBy, reason: r.reason, status: r.status, requestedBy: r.requestedBy, decidedBy: r.decidedBy ?? null, decidedAt: r.decidedAt ?? null, decision: r.decision ?? '',
    transactionId: r.txId ?? null, canDecide: r.status === 'requested' && r.requestedBy !== c.me.id && decides(c), budgetLeft: left, fitsBudget: left === null ? null : r.status === 'requested' ? left >= r.amount : left >= 0, createdAt: r.createdAt ?? `${r.neededBy}T08:00:00Z`, version: versionOf(r),
  };
};
const requestDetail = (c: OrgCall, id: string): Api.ExpenseDetail => {
  const r = found(seen(c).find((x) => x.id === id), 'request');
  const story = r.history ?? [{ at: r.createdAt ?? `${r.neededBy}T08:00:00Z`, by: r.requestedBy, text: 'Asked' }];
  return { ...requestOut(c, r), history: story };
};
const decide = (c: OrgCall, yes: boolean) => {
  if (!decides(c)) throw no(403, 'not_allowed', 'Your role cannot decide on expenses.');
  const r = found(seen(c).find((x) => x.id === c.params.id), 'request');
  const { reason = '' } = c.fresh<{ reason?: string }>(r);
  if (r.requestedBy === c.me.id) throw no(403, 'needs_second_person', 'You asked for this one, so someone else decides.');
  if (r.status !== 'requested') throw no(409, 'wrong_status', 'This one is already decided.');
  const story = requestDetail(c, r.id).history.map((h) => ({ ...h, by: h.by ?? '' }));
  c.save(yes ? 'Approved an expense' : 'Declined an expense', r.title, (data, context) => {
    const next = decideExpense(r.id, yes, reason)(data, context);
    return { ...next, expenseRequests: patch<ExpenseRequest>(next.expenseRequests, r.id, { decidedAt: c.now, decision: reason, history: [...story, { at: c.now, by: c.me.id, text: yes ? 'Approved' : `Declined: ${reason}` }] }) };
  });
  return ok(requestDetail(c, r.id), yes ? 'Approved. It is paid when its payment is posted.' : 'Declined.');
};

/* ---------------------------------------------------------- regular payments */

const recurringOut = (r: RecurringExpense): Api.RecurringPayment => ({ id: r.id, vendor: r.vendor, amount: r.amount, currency: r.currency, unitId: r.unitId, accountId: r.accountId, cadence: r.cadence, nextDue: r.nextDue, cancelBy: r.cancelBy || null, active: r.active !== false, version: versionOf(r) });
const MONTHS = { Monthly: 1, Quarterly: 3, Yearly: 12 } as const;

export const budgetRoutes: Array<Route<OrgCall>> = [
  ['GET', '/budgets', (c) => {
    c.need('budget.view', 'Your role cannot see budgets.');
    const period = c.q.get('period');
    const rows = c.view.budgets.filter((b) => (!period || b.quarter === period || b.quarter === period.slice(0, 4)) && (!c.q.get('unit') || b.unitId === c.q.get('unit')));
    return ok(rows.map((b) => budgetOut(c, b)), 'Budgets');
  }],
  ['POST', '/budgets', (c) => {
    c.need('budget.manage', 'Your role cannot make budgets.');
    const body = c.body as BudgetForm;
    ownUnit(c, body.unitId);
    ownerIn(c, body.ownerId);
    const lines = linesIn(c, body.lines ?? []);
    const made: Budget = {
      id: uid('b'), name: (body.name ?? '').trim(), unitId: body.unitId, projectId: body.projectId ?? undefined, quarter: body.period, ownerId: body.ownerId ?? c.me.id, fundingSource: body.fundingSource ?? '', status: 'draft', version: 1, createdBy: c.me.id, lines,
      versions: [{ number: 1, reason: '', changedBy: c.me.id, changedAt: c.now, approvedBy: null, approvedAt: null, total: sum(lines) }], history: [{ at: c.now, by: c.me.id, text: 'Created' }],
    };
    c.save('Created a budget', made.name, (data) => ({ ...data, budgets: [...data.budgets, made] }));
    return ok(budgetDetail(c, made.id), 'Budget saved. Someone else approves it.');
  }],
  ['GET', '/budgets/:id', (c) => {
    c.need('budget.view', 'Your role cannot see budgets.');
    return ok(budgetDetail(c, c.params.id), 'Budget');
  }],
  ['PUT', '/budgets/:id', (c) => {
    c.need('budget.manage', 'Your role cannot change budgets.');
    const old = found(c.view.budgets.find((b) => b.id === c.params.id), 'budget');
    const body = c.fresh<BudgetForm>(old);
    ownerIn(c, body.ownerId);
    const reason = body.reason?.trim() ?? '';
    const lines = body.lines ? linesIn(c, body.lines) : old.lines;
    const draft = old.status === 'draft';
    if (!draft && !reason) throw no(422, 'invalid', 'Say why the budget changes.', 'reason');
    const versions = versionsOf(old);
    const entry: BudgetVersion = { number: draft || old.waiting ? versions.length : versions.length + 1, reason, changedBy: c.me.id, changedAt: c.now, approvedBy: null, approvedAt: null, total: sum(lines) };
    c.save('Changed a budget', old.name, (data) => ({
      ...data,
      budgets: patch<Budget>(data.budgets, old.id, {
        name: body.name?.trim() ?? old.name, ownerId: body.ownerId ?? old.ownerId, fundingSource: body.fundingSource ?? old.fundingSource, versions: [...versions.slice(0, entry.number - 1), entry], history: [...old.history, { at: c.now, by: c.me.id, text: reason ? `Changed: ${reason}` : 'Draft changed' }],
        ...(draft ? { lines } : { waiting: { changedBy: c.me.id, reason, lines } }),
      }),
    }));
    return ok(budgetDetail(c, old.id), 'Saved. Someone else approves it.');
  }],
  ['POST', '/budgets/:id/approve', (c) => {
    if (!decides(c)) throw no(403, 'not_allowed', 'Your role cannot approve budgets.');
    const old = found(c.view.budgets.find((b) => b.id === c.params.id), 'budget');
    c.fresh(old);
    const versions = versionsOf(old);
    const last = versions[versions.length - 1];
    if (old.status !== 'draft' && !old.waiting) throw no(409, 'wrong_status', 'There is nothing to approve here.');
    if (last.changedBy === c.me.id || old.createdBy === c.me.id) throw no(403, 'needs_second_person', 'You made or changed this budget, so someone else approves it.');
    const first = (accountId: string) => old.lines.find((l) => l.accountId === accountId);
    const lines = (old.waiting?.lines ?? old.lines).map((l) => ({ ...l, baseline: old.status === 'draft' ? l.approved : first(l.accountId)?.baseline ?? first(l.accountId)?.approved ?? l.approved }));
    c.save('Approved a budget', old.name, (data) => ({
      ...data,
      budgets: patch<Budget>(data.budgets, old.id, { status: 'approved', waiting: undefined, lines, versions: [...versions.slice(0, -1), { ...last, approvedBy: c.me.id, approvedAt: c.now }], history: [...old.history, { at: c.now, by: c.me.id, text: 'Approved' }] }),
    }));
    return ok(budgetDetail(c, old.id), 'Approved.');
  }],

  ['GET', '/expense-requests', (c) => {
    const status = c.q.get('status');
    return ok(seen(c).filter((r) => !status || r.status === status).map((r) => requestOut(c, r)).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 200), 'Expense requests');
  }],
  ['POST', '/expense-requests', (c) => {
    const body = c.body as { title: string; vendor: string; amount: number; unitId: string; accountId: string; projectId?: string | null; neededBy: string; reason: string };
    ownUnit(c, body.unitId);
    costOnly(c, body.accountId);
    const made: ExpenseRequest = { ...body, projectId: body.projectId ?? undefined, id: uid('er'), requestedBy: c.me.id, status: 'requested', createdAt: c.now, history: [{ at: c.now, by: c.me.id, text: 'Asked' }] };
    c.save('Asked for an expense', made.title, (data, context) => notify({ ...data, expenseRequests: [made, ...data.expenseRequests] }, context, data.units.find((u) => u.id === made.unitId)?.leadId, `Expense request: ${made.title}`, `${c.me.name}, ${money(made.amount)}`, 'home/approvals'));
    return ok(requestDetail(c, made.id), 'Sent. Someone else decides.');
  }],
  ['GET', '/expense-requests/:id', (c) => ok(requestDetail(c, c.params.id), 'Expense request')],
  ['POST', '/expense-requests/:id/approve', (c) => decide(c, true)],
  ['POST', '/expense-requests/:id/decline', (c) => decide(c, false)],

  ['GET', '/recurring', (c) => {
    c.need('budget.view', 'Your role cannot see regular payments.');
    const rows = [...c.view.recurring].sort((a, b) => a.nextDue.localeCompare(b.nextDue)).map(recurringOut);
    const live = rows.filter((r) => r.active);
    return ok({
      recurring: rows,
      monthlyAverage: Array.from(new Set(live.map((r) => r.currency))).map((currency) => ({ currency, amount: Math.round(live.filter((r) => r.currency === currency).reduce((n, r) => n + r.amount / MONTHS[r.cadence], 0)) })),
    } satisfies Api.RecurringPage, 'Regular payments');
  }],
  ['POST', '/recurring', (c) => {
    c.need('budget.manage', 'Your role cannot add regular payments.');
    const body = c.body as Partial<Api.RecurringPayment> & { vendor: string; amount: number; unitId: string; accountId: string; nextDue: string };
    ownUnit(c, body.unitId);
    costOnly(c, body.accountId);
    const made: RecurringExpense = { id: uid('rec'), vendor: body.vendor.trim(), amount: body.amount, currency: body.currency ?? 'NGN', cadence: body.cadence ?? 'Monthly', nextDue: body.nextDue, cancelBy: body.cancelBy ?? '', unitId: body.unitId, accountId: body.accountId, active: true };
    c.save('Added a regular payment', made.vendor, (data) => ({ ...data, recurring: [...data.recurring, made] }));
    return ok(recurringOut(made), 'Added. Onboad reminds you, and never pays by itself.');
  }],
  ['PATCH', '/recurring/:id', (c) => {
    c.need('budget.manage', 'Your role cannot change regular payments.');
    const old = found(c.view.recurring.find((r) => r.id === c.params.id), 'regular payment');
    const { cancelBy, ...body } = c.fresh<Partial<Api.RecurringPayment>>(old);
    if (body.accountId) costOnly(c, body.accountId);
    c.save('Changed a regular payment', old.vendor, (data) => ({ ...data, recurring: patch<RecurringExpense>(data.recurring, old.id, { ...body, ...(cancelBy !== undefined ? { cancelBy: cancelBy ?? '' } : {}) }) }));
    return ok(recurringOut(found(c.data.recurring.find((r) => r.id === old.id), 'regular payment')), 'Saved.');
  }],
];
