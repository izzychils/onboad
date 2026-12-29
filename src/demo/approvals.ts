import type * as Api from '../types/api';
import { baseAmount } from '../lib/actions';
import { quarterLabel } from '../lib/format';
import { ok, type OrgCall, type Route } from './kernel';
import { versionOf } from './store';

/** What waits for this person, what they asked for, and what they decided. */
export const approvalsOf = (c: OrgCall): Api.Approvals => {
  const { view, data, me, can } = c;
  const nameOf = (id?: string) => data.members.find((m) => m.id === id)?.name ?? 'Someone';
  const waiting: Api.WaitingItem[] = [];
  const asked: Api.WaitingItem[] = [];

  for (const tx of view.transactions) {
    if (tx.status !== 'submitted') continue;
    const item: Api.WaitingItem = { id: tx.id, kind: 'Payment', title: tx.memo ? `${tx.counterparty}, ${tx.memo}` : tx.counterparty, ref: tx.ref, status: tx.status, version: versionOf(tx), link: `finance/transactions?open=${tx.id}`, detail: `Recorded by ${nameOf(tx.createdBy)}`, amount: baseAmount(tx) };
    if (tx.createdBy === me.id) asked.push(item);
    else if (can('finance.approve')) waiting.push(item);
  }
  for (const r of view.expenseRequests) {
    const item: Api.WaitingItem = { id: r.id, kind: 'Expense', title: r.title, ref: r.vendor, status: r.status, version: versionOf(r), link: `finance/expenses?open=${r.id}`, detail: `${nameOf(r.requestedBy)}: ${r.reason}`, amount: r.amount };
    if (r.requestedBy === me.id && r.status !== 'paid') asked.push(item);
    else if (r.requestedBy !== me.id && r.status === 'requested' && (can('budget.manage') || can('finance.approve'))) waiting.push(item);
  }
  for (const b of view.budgets) {
    if (b.status !== 'draft' && !b.waiting) continue;
    const by = b.waiting?.changedBy ?? b.createdBy ?? b.ownerId;
    const lines = b.waiting?.lines ?? b.lines;
    const item: Api.WaitingItem = { id: b.id, kind: 'Budget', title: b.name, ref: quarterLabel(b.quarter), status: b.waiting ? 'change waiting' : 'draft', version: versionOf(b), link: `finance/budgets?open=${b.id}`, detail: b.waiting?.reason || `Made by ${nameOf(by)}`, amount: lines.reduce((sum, l) => sum + l.approved, 0) };
    if (by === me.id) asked.push(item);
    else if (b.createdBy === me.id) continue;
    else if (can('budget.manage') || can('finance.approve')) waiting.push(item);
  }
  for (const t of data.tasks) {
    if (t.status !== 'Review') continue;
    const item: Api.WaitingItem = { id: t.id, kind: 'Task review', title: t.title, ref: '', status: t.status, version: versionOf(t), link: `work/tasks?open=${t.id}`, detail: `${nameOf(t.assigneeId)} says it is ready`, amount: null };
    if (t.reviewerId === me.id) waiting.push(item);
    else if (t.assigneeId === me.id) asked.push({ ...item, detail: `With ${nameOf(t.reviewerId)}` });
  }
  const decided = data.audit.filter((e) => e.by === me.id && /^(Approved|Sent back|Declined)/.test(e.action)).slice(0, 6).map(({ id, action, object, at }) => ({ id, action, object, at }));
  return { waiting, asked, decided };
};

export const approvalRoutes: Array<Route<OrgCall>> = [['GET', '/approvals', (c) => ok(approvalsOf(c), 'Approvals')]];
