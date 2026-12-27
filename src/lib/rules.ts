import type { ID, Rule, RuleTrigger, TenantData } from '../types/workspace';
import { addDays, day, daysBetween, money, today } from './format';
import { budgetProgress, buildLedger, invoiceState, paidByInvoice } from './finance';

/**
 * Deterministic automation. A rule is a trigger, a number and an action: given
 * the same data it always finds the same things, and it can be previewed before
 * it is switched on. There is no model behind it.
 */

export const TRIGGERS: Record<RuleTrigger, { label: string; unit: string; sentence: (value: number) => string }> = {
  task_overdue: { label: 'A task is overdue', unit: 'days late', sentence: (v) => `a task is ${v}+ days past its due date` },
  invoice_overdue: { label: 'An invoice is overdue', unit: 'days late', sentence: (v) => `an invoice is ${v}+ days past due` },
  renewal_upcoming: { label: 'A renewal is coming up', unit: 'days ahead', sentence: (v) => `a customer renews within ${v} days` },
  contract_expiring: { label: 'A contract is expiring', unit: 'days ahead', sentence: (v) => `a contract ends within ${v} days` },
  sla_at_risk: { label: 'A support reply is due', unit: 'days ahead', sentence: (v) => `an open case is due within ${v} days` },
  budget_threshold: { label: 'A budget is running out', unit: '% used', sentence: (v) => `a budget line passes ${v}% used` },
  bank_unmatched: { label: 'A bank line is unmatched', unit: 'days old', sentence: (v) => `a bank line sits unmatched for ${v}+ days` },
};

export interface RuleMatch {
  /** Same match, same key: running twice does nothing the second time. */
  key: string;
  title: string;
  detail: string;
  to: ID;
  unitId: ID;
  link: string;
}

export const findMatches = (rule: Rule, data: TenantData): RuleMatch[] => {
  const now = today();
  const financeLead = data.members.find((m) => m.accessRole === 'finance_admin')?.id ?? rule.ownerId;
  const found: RuleMatch[] = [];
  const add = (id: ID, match: Omit<RuleMatch, 'key'>) => found.push({ ...match, key: `${rule.id}:v${rule.version}:${id}` });

  if (rule.trigger === 'task_overdue') {
    for (const t of data.tasks) {
      const late = daysBetween(t.due, now);
      if (t.status !== 'Done' && late >= Math.max(1, rule.value)) {
        add(t.id, { title: `Overdue: ${t.title}`, detail: `Due ${day(t.due)}, ${late} days ago`, to: t.assigneeId, unitId: t.unitId, link: `work/tasks?open=${t.id}` });
      }
    }
  } else if (rule.trigger === 'invoice_overdue') {
    const paid = paidByInvoice(data.transactions);
    for (const inv of data.invoices) {
      const state = invoiceState(inv, paid);
      if (state.outstanding && state.daysLate >= Math.max(1, rule.value)) {
        const customer = data.customers.find((c) => c.id === inv.customerId);
        add(inv.id, { title: `${customer?.name ?? 'Customer'} owes ${money(state.outstanding, inv.currency)}`, detail: `${inv.number} is ${state.daysLate} days late`, to: customer?.ownerId ?? financeLead, unitId: inv.unitId, link: `finance/invoices/${inv.id}` });
      }
    }
  } else if (rule.trigger === 'renewal_upcoming') {
    for (const c of data.customers) {
      const gap = daysBetween(now, c.renewalDate);
      if ((c.stage === 'Active' || c.stage === 'At risk') && gap >= 0 && gap <= rule.value) {
        add(`${c.id}:${c.renewalDate}`, { title: `${c.name} renews ${day(c.renewalDate)}`, detail: `${c.plan}, ${gap} days away`, to: c.ownerId, unitId: c.unitId, link: `customers/${c.id}` });
      }
    }
  } else if (rule.trigger === 'contract_expiring') {
    for (const c of data.contracts) {
      const gap = daysBetween(now, c.expiryDate);
      if (c.status === 'Active' && gap >= 0 && gap <= rule.value) {
        add(`${c.id}:${c.expiryDate}`, { title: `${c.title} ends ${day(c.expiryDate)}`, detail: `${c.reference} with ${c.counterparty}`, to: c.ownerId, unitId: c.unitId, link: `contracts?open=${c.id}` });
      }
    }
  } else if (rule.trigger === 'sla_at_risk') {
    for (const t of data.tickets) {
      if (t.status === 'Resolved' || t.status === 'Closed') continue;
      if (t.slaDue.slice(0, 10) <= addDays(now, rule.value)) {
        add(t.id, { title: `${t.number} is due ${day(t.slaDue)}`, detail: t.title, to: t.assigneeId, unitId: t.unitId, link: `support?open=${t.id}` });
      }
    }
  } else if (rule.trigger === 'budget_threshold') {
    const ledger = buildLedger(data);
    for (const b of data.budgets) {
      for (const line of budgetProgress(b, data, ledger).rows) {
        const used = line.approved ? ((line.actual + line.committed) / line.approved) * 100 : 0;
        if (used >= rule.value) {
          const account = data.accounts.find((a) => a.id === line.accountId);
          add(`${b.id}:${line.accountId}`, { title: `${account?.name} is ${Math.round(used)}% used`, detail: `${b.name}, ${money(line.remaining)} left`, to: b.ownerId, unitId: b.unitId, link: `finance/budgets?open=${b.id}` });
        }
      }
    }
  } else {
    for (const r of data.bankRows) {
      const age = daysBetween(r.date, now);
      if (r.status === 'unmatched' && age >= rule.value) {
        add(r.id, { title: `Unmatched bank line, ${money(Math.abs(r.amount))}`, detail: `${r.narration}, ${age} days old`, to: financeLead, unitId: data.org.sharedUnitId, link: 'finance/reconciliation' });
      }
    }
  }

  return found.filter((m) => rule.unitId === 'all' || m.unitId === rule.unitId);
};

/** Matches this rule has not already acted on. */
export const freshMatches = (rule: Rule, data: TenantData) => {
  const done = new Set(data.ruleRuns.filter((r) => r.ruleId === rule.id).flatMap((r) => r.keys));
  const all = findMatches(rule, data);
  return { all, fresh: all.filter((m) => !done.has(m.key)) };
};
