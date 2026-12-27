import type {
  Account,
  BankRow,
  Budget,
  ID,
  Invoice,
  InvoiceLine,
  PayrollLine,
  PayrollRun,
  Project,
  QuarterId,
  Split,
  TenantData,
  Transaction,
} from '../types/workspace';
import { daysBetween, localDate, monthEnd, quarterOf, today } from './format';

/* =================================================================== ledger
   Nobody types a journal by hand. Each transaction, invoice and payroll run
   expands into balanced double-entry lines, and every report below reads those
   lines, so the figures on two screens cannot disagree.                      */

export const ACC = {
  receivable: 'a-1100',
  deferred: 'a-2100',
  held: 'a-2200',
  payout: 'a-2210',
  payrollDue: 'a-2300',
  deductionsDue: 'a-2310',
  tax: 'a-2500',
  opening: 'a-3000',
  commission: 'a-4010',
  tickets: 'a-4030',
  refunds: 'a-4900',
  fees: 'a-5010',
  staff: 'a-6000',
} as const;

export type LedgerSource =
  | 'Opening balance'
  | 'Transaction'
  | 'Invoice'
  | 'Revenue recognition'
  | 'Credit note'
  | 'Payroll'
  | 'Payroll payment';

export interface LedgerLine {
  entryId: string;
  date: string;
  source: LedgerSource;
  sourceId: ID;
  memo: string;
  accountId: ID;
  unitId: ID;
  activityId?: ID;
  debit: number;
  credit: number;
}

const isLive = (tx: Transaction) =>
  tx.status === 'posted' || tx.status === 'reconciled' || tx.status === 'reversed';

/** Convert parts of a total so the rounded parts still add up to the rounded total. */
const convertParts = (parts: number[], rate: number): number[] => {
  if (rate === 1) return parts;
  const total = Math.round(parts.reduce((a, b) => a + b, 0) * rate);
  const out = parts.map((p) => Math.round(p * rate));
  if (out.length) out[out.length - 1] += total - out.reduce((a, b) => a + b, 0);
  return out;
};

/** Split a total by weights with no kobo lost. */
export const spread = (total: number, weights: number[]): number[] => {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!sum) return weights.map(() => 0);
  const raw = weights.map((w) => (total * w) / sum);
  const out = raw.map(Math.trunc);
  let left = total - out.reduce((a, b) => a + b, 0);
  const order = raw
    .map((value, i) => ({ i, rest: Math.abs(value - Math.trunc(value)) }))
    .sort((a, b) => b.rest - a.rest);
  for (let k = 0; left !== 0; k = (k + 1) % order.length) {
    out[order[k].i] += Math.sign(left);
    left -= Math.sign(left);
  }
  return out;
};

/* ----------------------------------------------------------------- invoices */

export const lineTotals = (line: InvoiceLine) => {
  const gross = Math.round(line.qty * line.unitPrice);
  const discount = Math.round((gross * line.discountPct) / 100);
  const net = gross - discount;
  const tax = Math.round((net * line.taxPct) / 100);
  return { gross, discount, net, tax, total: net + tax };
};

export const invoiceTotals = (invoice: Pick<Invoice, 'lines'>) =>
  invoice.lines.map(lineTotals).reduce(
    (sum, t) => ({
      gross: sum.gross + t.gross,
      discount: sum.discount + t.discount,
      net: sum.net + t.net,
      tax: sum.tax + t.tax,
      total: sum.total + t.total,
    }),
    { gross: 0, discount: 0, net: 0, tax: 0, total: 0 }
  );

export const termMonths = (start: string, end: string): string[] => {
  const months: string[] = [];
  let y = Number(start.slice(0, 4));
  let m = Number(start.slice(5, 7));
  const last = end.slice(0, 7);
  for (let guard = 0; guard < 60; guard += 1) {
    const period = `${y}-${String(m).padStart(2, '0')}`;
    months.push(period);
    if (period >= last) break;
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return months;
};

/** How a term invoice turns into revenue, month by month. */
export const recognitionSchedule = (invoice: Invoice): Array<{ period: string; amount: number }> => {
  if (invoice.recognition !== 'term' || !invoice.termStart || !invoice.termEnd) return [];
  const months = termMonths(invoice.termStart, invoice.termEnd);
  const parts = spread(invoiceTotals(invoice).net, months.map(() => 1));
  return months.map((period, i) => ({ period, amount: parts[i] }));
};

export const paidByInvoice = (transactions: Transaction[]): Map<ID, number> => {
  const paid = new Map<ID, number>();
  for (const tx of transactions) {
    if (tx.status !== 'posted' && tx.status !== 'reconciled') continue;
    // A payment allocated to an invoice is a refund, so it reopens the balance.
    const sign = tx.kind === 'payment' ? -1 : 1;
    for (const a of tx.allocations) paid.set(a.invoiceId, (paid.get(a.invoiceId) ?? 0) + a.amount * sign);
  }
  return paid;
};

export type InvoiceStatus = 'Draft' | 'Approved' | 'Issued' | 'Part paid' | 'Paid' | 'Overdue' | 'Void';

export const invoiceState = (invoice: Invoice, paid: Map<ID, number>) => {
  const { total } = invoiceTotals(invoice);
  const received = paid.get(invoice.id) ?? 0;
  const credited = invoice.creditNotes.reduce((sum, note) => sum + note.amount, 0);
  const outstanding = invoice.status === 'issued' ? Math.max(0, total - received - credited) : 0;
  const daysLate = outstanding > 0 ? Math.max(0, daysBetween(invoice.dueDate, today())) : 0;
  let status: InvoiceStatus = 'Issued';
  if (invoice.status === 'draft') status = 'Draft';
  else if (invoice.status === 'approved') status = 'Approved';
  else if (invoice.status === 'void') status = 'Void';
  else if (outstanding === 0) status = 'Paid';
  else if (daysLate > 0) status = 'Overdue';
  else if (received > 0) status = 'Part paid';
  return { total, received, credited, outstanding, daysLate, status };
};

export const AGING_BUCKETS = ['Not due', '1-30 days', '31-60 days', '61-90 days', 'Over 90 days'] as const;

export const agingOf = (invoices: Invoice[], paid: Map<ID, number>): number[] => {
  const buckets = [0, 0, 0, 0, 0];
  for (const invoice of invoices) {
    const { outstanding, daysLate } = invoiceState(invoice, paid);
    if (!outstanding) continue;
    const slot = daysLate === 0 ? 0 : daysLate <= 30 ? 1 : daysLate <= 60 ? 2 : daysLate <= 90 ? 3 : 4;
    buckets[slot] += Math.round(outstanding * invoice.fxRate);
  }
  return buckets;
};

/* ------------------------------------------------------------ transactions */

export const splitTotal = (tx: Pick<Transaction, 'splits' | 'allocations'>): number =>
  tx.splits.reduce((sum, s) => sum + s.amount, 0) + tx.allocations.reduce((sum, a) => sum + a.amount, 0);

/** Problems that stop a transaction from being posted. Empty means it is ready. */
export const postingProblems = (tx: Transaction, data: TenantData): string[] => {
  const problems: string[] = [];
  if (tx.amount <= 0) problems.push('Enter an amount above zero.');
  if (tx.fxRate === null) problems.push(`Add the ${tx.currency} exchange rate used on the day.`);
  if (tx.kind === 'transfer') {
    if (!tx.toAccountId || tx.toAccountId === tx.bankAccountId) problems.push('Choose a different account to move the money into.');
  } else if (splitTotal(tx) !== tx.amount) {
    problems.push('The categories must add up to the amount.');
  }
  if (data.org.closedQuarters.includes(quarterOf(tx.postingDate))) {
    problems.push(`${tx.postingDate.slice(0, 4)} ${quarterOf(tx.postingDate).slice(5)} is closed. Use a posting date in an open quarter.`);
  }
  return problems;
};

const linesForTransaction = (tx: Transaction, all: Map<ID, Transaction>, data: TenantData): LedgerLine[] => {
  if (tx.kind === 'reversal') {
    const original = tx.reversalOf ? all.get(tx.reversalOf) : undefined;
    if (!original) return [];
    return linesForTransaction(original, all, data).map((line) => ({
      ...line,
      entryId: tx.id,
      sourceId: tx.id,
      date: tx.postingDate,
      memo: tx.memo,
      debit: line.credit,
      credit: line.debit,
    }));
  }

  const rate = tx.fxRate ?? 1;
  const shared = data.org.sharedUnitId;
  const base = { entryId: tx.id, date: tx.postingDate, source: 'Transaction' as const, sourceId: tx.id, memo: tx.memo };
  const total = Math.round(tx.amount * rate);
  const firstUnit = tx.splits[0]?.unitId ?? shared;

  if (tx.kind === 'transfer') {
    return [
      { ...base, accountId: tx.toAccountId ?? tx.bankAccountId, unitId: shared, debit: total, credit: 0 },
      { ...base, accountId: tx.bankAccountId, unitId: shared, debit: 0, credit: total },
    ];
  }

  const invoiceUnit = (id: ID) => data.invoices.find((i) => i.id === id)?.unitId ?? firstUnit;
  const parts = [
    ...tx.allocations.map((a) => ({ accountId: ACC.receivable as ID, unitId: invoiceUnit(a.invoiceId), activityId: undefined as ID | undefined, amount: a.amount })),
    ...tx.splits.map((s: Split) => ({ accountId: s.accountId, unitId: s.unitId, activityId: s.activityId, amount: s.amount })),
  ];
  const amounts = convertParts(parts.map((p) => p.amount), rate);
  const incoming = tx.kind === 'receipt';
  const bankLine: LedgerLine = {
    ...base,
    accountId: tx.bankAccountId,
    unitId: parts[0]?.unitId ?? shared,
    debit: incoming ? total : 0,
    credit: incoming ? 0 : total,
  };
  return [
    bankLine,
    ...parts.map((part, i): LedgerLine => {
      const creditSide = incoming ? amounts[i] >= 0 : amounts[i] < 0;
      const value = Math.abs(amounts[i]);
      return {
        ...base,
        accountId: part.accountId,
        unitId: part.unitId,
        activityId: part.activityId,
        debit: creditSide ? 0 : value,
        credit: creditSide ? value : 0,
      };
    }),
  ];
};

/* ----------------------------------------------------------------- payroll */

export const payGross = (line: PayrollLine): number =>
  line.base + line.allowance + line.bonus + line.reimbursement;
export const payNet = (line: PayrollLine): number => payGross(line) - line.deductions;
export const payPaid = (line: PayrollLine): number =>
  line.payments.filter((p) => !p.reversed).reduce((sum, p) => sum + p.amount, 0);
export const payDue = (line: PayrollLine): number => payNet(line) - payPaid(line);

export const runTotals = (run: PayrollRun) =>
  run.lines.reduce(
    (sum, line) => ({
      gross: sum.gross + payGross(line),
      deductions: sum.deductions + line.deductions,
      net: sum.net + payNet(line),
      paid: sum.paid + payPaid(line),
      due: sum.due + payDue(line),
    }),
    { gross: 0, deductions: 0, net: 0, paid: 0, due: 0 }
  );

/* ---------------------------------------------------------- build the ledger */

export const buildLedger = (data: TenantData): LedgerLine[] => {
  const lines: LedgerLine[] = [];
  const shared = data.org.sharedUnitId;
  const now = today();

  for (const account of data.accounts) {
    if (!account.opening) continue;
    const value = Math.round(account.opening * (account.openingRate ?? 1));
    const base = {
      entryId: `open-${account.id}`,
      date: data.org.openingDate,
      source: 'Opening balance' as const,
      sourceId: account.id,
      memo: `Opening balance, ${account.name}`,
      unitId: shared,
    };
    lines.push({ ...base, accountId: account.id, debit: value, credit: 0 });
    lines.push({ ...base, accountId: ACC.opening, debit: 0, credit: value });
  }

  for (const invoice of data.invoices) {
    if (invoice.status !== 'issued') continue;
    const each = invoice.lines.map(lineTotals);
    const parts = [...each.map((t) => t.net), each.reduce((sum, t) => sum + t.tax, 0)];
    const amounts = convertParts(parts, invoice.fxRate);
    const total = amounts.reduce((a, b) => a + b, 0);
    const taxBase = amounts[amounts.length - 1];
    const base = {
      entryId: invoice.id,
      date: invoice.issueDate,
      source: 'Invoice' as const,
      sourceId: invoice.id,
      memo: `Invoice ${invoice.number}`,
      unitId: invoice.unitId,
    };
    lines.push({ ...base, accountId: ACC.receivable, debit: total, credit: 0 });
    invoice.lines.forEach((line, i) => {
      if (!amounts[i]) return;
      lines.push({
        ...base,
        accountId: invoice.recognition === 'term' ? ACC.deferred : line.accountId,
        debit: 0,
        credit: amounts[i],
      });
    });
    if (taxBase) lines.push({ ...base, accountId: ACC.tax, debit: 0, credit: taxBase });

    for (const step of recognitionSchedule(invoice)) {
      const date = monthEnd(step.period) < (invoice.termEnd ?? '') ? monthEnd(step.period) : (invoice.termEnd ?? '');
      if (date > now) continue;
      const value = Math.round(step.amount * invoice.fxRate);
      const entry = {
        ...base,
        entryId: `${invoice.id}-${step.period}`,
        date,
        source: 'Revenue recognition' as const,
        memo: `${step.period} share of invoice ${invoice.number}`,
      };
      lines.push({ ...entry, accountId: ACC.deferred, debit: value, credit: 0 });
      lines.push({ ...entry, accountId: invoice.lines[0]?.accountId ?? ACC.commission, debit: 0, credit: value });
    }

    for (const note of invoice.creditNotes) {
      const value = Math.round(note.amount * invoice.fxRate);
      const entry = { ...base, entryId: note.id, date: note.date, source: 'Credit note' as const, memo: `Credit note ${note.number}` };
      lines.push({ ...entry, accountId: ACC.refunds, debit: value, credit: 0 });
      lines.push({ ...entry, accountId: ACC.receivable, debit: 0, credit: value });
    }
  }

  const byId = new Map(data.transactions.map((tx) => [tx.id, tx]));
  for (const tx of data.transactions) {
    if (isLive(tx)) lines.push(...linesForTransaction(tx, byId, data));
  }

  for (const run of data.payrollRuns) {
    // Names stay out of the ledger: one entry per unit, however many people.
    const approved = run.lines.filter((line) => line.approvedBy);
    const units = Array.from(new Set(approved.map((line) => line.unitId)));
    for (const unitId of units) {
      const own = approved.filter((line) => line.unitId === unitId);
      const gross = own.reduce((sum, line) => sum + payGross(line), 0);
      const held = own.reduce((sum, line) => sum + line.deductions, 0);
      const base = {
        entryId: `${run.id}-${unitId}`,
        date: monthEnd(run.period),
        source: 'Payroll' as const,
        sourceId: run.id,
        memo: `Payroll ${run.period}`,
        unitId,
      };
      lines.push({ ...base, accountId: ACC.staff, debit: gross, credit: 0 });
      lines.push({ ...base, accountId: ACC.payrollDue, debit: 0, credit: gross - held });
      if (held) lines.push({ ...base, accountId: ACC.deductionsDue, debit: 0, credit: held });
    }
    for (const line of run.lines) {
      for (const payment of line.payments) {
        if (payment.reversed) continue;
        const base = {
          entryId: payment.id,
          date: localDate(payment.paidAt),
          source: 'Payroll payment' as const,
          sourceId: run.id,
          memo: `Payroll ${run.period} payment`,
          unitId: line.unitId,
        };
        lines.push({ ...base, accountId: ACC.payrollDue, debit: payment.amount, credit: 0 });
        lines.push({ ...base, accountId: payment.accountId, debit: 0, credit: payment.amount });
      }
    }
  }

  return lines;
};

/**
 * Cash basis: income and cost dated by when money moved. Only lines that belong
 * in profit are produced, so loans, transfers and customer money never appear.
 */
export const buildCashLines = (data: TenantData): LedgerLine[] => {
  const types = new Map(data.accounts.map((a) => [a.id, a]));
  const invoices = new Map(data.invoices.map((i) => [i.id, i]));
  const byId = new Map(data.transactions.map((tx) => [tx.id, tx]));
  const out: LedgerLine[] = [];
  const inProfit = (id: ID) => {
    const type = types.get(id)?.type;
    return type === 'revenue' || type === 'other_income' || type === 'direct_cost' || type === 'expense';
  };

  for (const tx of data.transactions) {
    if (!isLive(tx) || tx.kind === 'transfer') continue;
    const source = tx.kind === 'reversal' && tx.reversalOf ? byId.get(tx.reversalOf) : tx;
    if (!source || source.kind === 'transfer') continue;
    const flip = tx.kind === 'reversal' ? -1 : 1;
    const rate = source.fxRate ?? 1;
    const push = (accountId: ID, unitId: ID, activityId: ID | undefined, signedCredit: number) => {
      const value = Math.round(signedCredit * rate) * flip;
      out.push({
        entryId: tx.id,
        date: localDate(tx.kind === 'reversal' ? tx.postingDate : source.occurredAt),
        source: 'Transaction',
        sourceId: tx.id,
        memo: tx.memo,
        accountId,
        unitId,
        activityId,
        debit: value < 0 ? -value : 0,
        credit: value > 0 ? value : 0,
      });
    };
    const direction = source.kind === 'receipt' ? 1 : -1;
    for (const split of source.splits) {
      if (inProfit(split.accountId)) push(split.accountId, split.unitId, split.activityId, split.amount * direction);
    }
    for (const allocation of source.allocations) {
      const invoice = invoices.get(allocation.invoiceId);
      if (!invoice) continue;
      const totals = invoiceTotals(invoice);
      const net = totals.total ? Math.round((allocation.amount * totals.net) / totals.total) : 0;
      push(invoice.lines[0]?.accountId ?? ACC.commission, invoice.unitId, undefined, net * direction);
    }
  }

  for (const run of data.payrollRuns) {
    for (const line of run.lines) {
      for (const payment of line.payments) {
        if (payment.reversed) continue;
        out.push({
          entryId: payment.id,
          date: localDate(payment.paidAt),
          source: 'Payroll payment',
          sourceId: run.id,
          memo: `Payroll ${run.period} payment`,
          accountId: ACC.staff,
          unitId: line.unitId,
          debit: payment.amount,
          credit: 0,
        });
      }
    }
  }
  return out;
};

/* ----------------------------------------------------------------- reports */

export interface Profit {
  revenue: number;
  directCosts: number;
  grossProfit: number;
  expenses: number;
  operatingProfit: number;
  otherIncome: number;
  netProfit: number;
  /** Null when there is no revenue: a margin would be meaningless. */
  grossMargin: number | null;
  operatingMargin: number | null;
}

export const profitFrom = (totals: {
  revenue: number;
  directCosts: number;
  expenses: number;
  otherIncome: number;
}): Profit => {
  const grossProfit = totals.revenue - totals.directCosts;
  const operatingProfit = grossProfit - totals.expenses;
  return {
    ...totals,
    grossProfit,
    operatingProfit,
    netProfit: operatingProfit + totals.otherIncome,
    grossMargin: totals.revenue ? grossProfit / totals.revenue : null,
    operatingMargin: totals.revenue ? operatingProfit / totals.revenue : null,
  };
};

export const profitAndLoss = (
  lines: LedgerLine[],
  accounts: Account[],
  keep: (line: LedgerLine) => boolean = () => true
): Profit => {
  const types = new Map(accounts.map((a) => [a.id, a.type]));
  const totals = { revenue: 0, directCosts: 0, expenses: 0, otherIncome: 0 };
  for (const line of lines) {
    if (!keep(line)) continue;
    const type = types.get(line.accountId);
    if (type === 'revenue') totals.revenue += line.credit - line.debit;
    else if (type === 'other_income') totals.otherIncome += line.credit - line.debit;
    else if (type === 'direct_cost') totals.directCosts += line.debit - line.credit;
    else if (type === 'expense') totals.expenses += line.debit - line.credit;
  }
  return profitFrom(totals);
};

/** Natural-sign balance per account: assets and costs are debit positive. */
export const balances = (
  lines: LedgerLine[],
  accounts: Account[],
  keep: (line: LedgerLine) => boolean = () => true
): Map<ID, number> => {
  const types = new Map(accounts.map((a) => [a.id, a.type]));
  const result = new Map<ID, number>();
  for (const line of lines) {
    if (!keep(line)) continue;
    const type = types.get(line.accountId);
    const debitNatured = type === 'asset' || type === 'direct_cost' || type === 'expense';
    const value = debitNatured ? line.debit - line.credit : line.credit - line.debit;
    result.set(line.accountId, (result.get(line.accountId) ?? 0) + value);
  }
  return result;
};

export const balanceSheet = (lines: LedgerLine[], accounts: Account[], asOf: string) => {
  const upTo = (line: LedgerLine) => line.date <= asOf;
  const map = balances(lines, accounts, upTo);
  const pick = (type: Account['type']) =>
    accounts.filter((a) => a.type === type && map.get(a.id)).map((a) => ({ account: a, amount: map.get(a.id) ?? 0 }));
  const sum = (rows: Array<{ amount: number }>) => rows.reduce((total, row) => total + row.amount, 0);
  const assets = pick('asset');
  const liabilities = pick('liability');
  const equity = pick('equity');
  const earnings = profitAndLoss(lines, accounts, upTo).netProfit;
  return {
    assets,
    liabilities,
    equity,
    earnings,
    totalAssets: sum(assets),
    totalLiabilities: sum(liabilities),
    totalEquity: sum(equity) + earnings,
  };
};

/** Cash in and out by what the money was for, never netting them together. */
export const cashFlow = (data: TenantData, lines: LedgerLine[], keep: (line: LedgerLine) => boolean) => {
  const accounts = new Map(data.accounts.map((a) => [a.id, a]));
  const entries = new Map<string, LedgerLine[]>();
  for (const line of lines) {
    if (!keep(line) || line.source === 'Opening balance') continue;
    const list = entries.get(line.entryId);
    if (list) list.push(line);
    else entries.set(line.entryId, [line]);
  }
  const rows = new Map<string, { in: number; out: number }>();
  entries.forEach((entry) => {
    if (!entry.some((l) => accounts.get(l.accountId)?.isBank)) return;
    const others = entry.filter((l) => !accounts.get(l.accountId)?.isBank);
    for (const line of others) {
      const account = accounts.get(line.accountId);
      const label =
        line.accountId === ACC.receivable
          ? 'Customer invoices'
          : line.accountId === ACC.payrollDue || line.accountId === ACC.deductionsDue
            ? 'Staff pay'
            : (account?.group ?? 'Balance sheet');
      const row = rows.get(label) ?? { in: 0, out: 0 };
      row.in += line.credit;
      row.out += line.debit;
      rows.set(label, row);
    }
  });
  return Array.from(rows, ([label, value]) => ({ label, ...value })).sort((a, b) => b.in + b.out - (a.in + a.out));
};

/** Bank balance in the account's own currency. */
export const bankBalance = (data: TenantData, accountId: ID, asOf = '9999-12-31'): number => {
  const account = data.accounts.find((a) => a.id === accountId);
  let total = account?.opening ?? 0;
  const byId = new Map(data.transactions.map((tx) => [tx.id, tx]));
  for (const tx of data.transactions) {
    if (!isLive(tx) || tx.postingDate > asOf) continue;
    const source = tx.kind === 'reversal' && tx.reversalOf ? byId.get(tx.reversalOf) : tx;
    if (!source) continue;
    const flip = tx.kind === 'reversal' ? -1 : 1;
    if (source.bankAccountId === accountId) total += (source.kind === 'receipt' ? 1 : -1) * source.amount * flip;
    if (source.kind === 'transfer' && source.toAccountId === accountId) total += source.amount * flip;
  }
  for (const run of data.payrollRuns) {
    for (const line of run.lines) {
      for (const p of line.payments) {
        if (!p.reversed && p.accountId === accountId && localDate(p.paidAt) <= asOf) total -= p.amount;
      }
    }
  }
  return total;
};

/** Spread the shared cost centre over the products using the agreed split. */
export const allocateShared = (data: TenantData, sharedCost: number): Map<ID, number> => {
  const rule = data.org.allocation;
  const parts = spread(sharedCost, rule.map((r) => r.pct));
  return new Map(rule.map((r, i) => [r.unitId, parts[i]]));
};

/* ----------------------------------------------------------------- budgets */

export const budgetProgress = (budget: Budget, data: TenantData, ledger: LedgerLine[]) => {
  const inScope = (line: LedgerLine) => line.unitId === budget.unitId && quarterOf(line.date) === budget.quarter;
  const actuals = balances(ledger, data.accounts, inScope);
  const rows = budget.lines.map((line) => {
    const requested = data.expenseRequests
      .filter((r) => r.status === 'approved' && r.unitId === budget.unitId && r.accountId === line.accountId && quarterOf(r.neededBy) === budget.quarter)
      .reduce((sum, r) => sum + r.amount, 0);
    const queued = data.transactions
      .filter((tx) => (tx.status === 'submitted' || tx.status === 'approved') && tx.kind === 'payment' && quarterOf(tx.postingDate) === budget.quarter)
      .flatMap((tx) => tx.splits.map((s) => ({ ...s, amount: Math.round(s.amount * (tx.fxRate ?? 1)) })))
      .filter((s) => s.unitId === budget.unitId && s.accountId === line.accountId)
      .reduce((sum, s) => sum + s.amount, 0);
    const actual = actuals.get(line.accountId) ?? 0;
    const committed = requested + queued;
    return { ...line, actual, committed, remaining: line.approved - actual - committed, variance: line.approved - actual };
  });
  const total = rows.reduce(
    (sum, r) => ({
      approved: sum.approved + r.approved,
      actual: sum.actual + r.actual,
      committed: sum.committed + r.committed,
      remaining: sum.remaining + r.remaining,
      variance: sum.variance + r.variance,
    }),
    { approved: 0, actual: 0, committed: 0, remaining: 0, variance: 0 }
  );
  return { rows, total, used: total.approved ? (total.actual + total.committed) / total.approved : 0 };
};

/* ----------------------------------------------------------- reconciliation */

export interface MatchSuggestion {
  tx: Transaction;
  score: number;
  confidence: 'High' | 'Medium' | 'Low';
  reasons: string[];
}

export const signedAmount = (tx: Transaction, accountId: ID): number =>
  tx.kind === 'receipt' || (tx.kind === 'transfer' && tx.toAccountId === accountId) ? tx.amount : -tx.amount;

/** Transactions that could still be on a bank statement for this account. */
export const matchable = (data: TenantData, accountId: ID): Transaction[] => {
  const used = new Set(data.bankRows.filter((r) => r.accountId === accountId).flatMap((r) => r.txIds));
  return data.transactions.filter(
    (tx) =>
      (tx.status === 'posted' || tx.status === 'reconciled') &&
      tx.kind !== 'reversal' &&
      (tx.bankAccountId === accountId || tx.toAccountId === accountId) &&
      !used.has(tx.id)
  );
};

/** Plain arithmetic, no guessing: the same row always gets the same answer. */
export const suggestMatches = (row: BankRow, candidates: Transaction[]): MatchSuggestion[] =>
  candidates
    .map((tx) => {
      let score = 0;
      const reasons: string[] = [];
      const value = signedAmount(tx, row.accountId);
      if (Math.sign(value) !== Math.sign(row.amount)) return { tx, score: 0, confidence: 'Low' as const, reasons };
      const text = `${row.reference} ${row.narration}`.toUpperCase();
      if (tx.externalRef && text.includes(tx.externalRef.toUpperCase())) {
        score += 50;
        reasons.push('Same reference');
      }
      if (value === row.amount) {
        score += 35;
        reasons.push('Same amount');
      }
      const gap = Math.abs(daysBetween(localDate(tx.occurredAt), row.date));
      if (gap <= 3) {
        score += 15 - gap * 3;
        reasons.push(gap === 0 ? 'Same day' : `${gap} day${gap > 1 ? 's' : ''} apart`);
      }
      const name = tx.counterparty.toUpperCase().split(' ')[0];
      if (name.length > 3 && text.includes(name)) {
        score += 10;
        reasons.push('Name in narration');
      }
      const confidence: MatchSuggestion['confidence'] = score >= 80 ? 'High' : score >= 45 ? 'Medium' : 'Low';
      return { tx, score, confidence, reasons };
    })
    .filter((s) => s.score >= 25)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);

/* ----------------------------------------------------- activity profitability */

export const ticketTotals = (project: Project) => {
  const t = project.ticketing;
  if (!t) return null;
  const paidTickets = t.tiers.reduce((sum, tier) => sum + tier.sold - tier.refunded, 0);
  const gross = t.tiers.reduce((sum, tier) => sum + tier.price * tier.sold, 0);
  const refunds = t.tiers.reduce((sum, tier) => sum + tier.price * tier.refunded, 0);
  const net = gross - refunds - t.discounts;
  const platform = t.model === 'platform';
  const organizerShare = platform ? net - t.commission - (t.feeBorneBy === 'organizer' ? t.processorFee : 0) : 0;
  const ourFee = platform && t.feeBorneBy === 'organizer' ? 0 : t.processorFee;
  return {
    paidTickets,
    complimentary: t.tiers.reduce((sum, tier) => sum + tier.complimentary, 0),
    gross,
    refunds,
    net,
    /** Only what we earn. Ticket money owed to a host is never our revenue. */
    revenue: platform ? t.commission : net,
    ourFee,
    organizerShare,
    payoutDue: Math.max(0, organizerShare - t.payoutSettled),
    settlement: net - t.processorFee,
  };
};

export const activityProfit = (project: Project, ledger: LedgerLine[], accounts: Account[]) => {
  const own = ledger.filter((line) => line.activityId === project.id);
  const posted = profitAndLoss(own, accounts);
  const tickets = ticketTotals(project);
  const costs = balances(own, accounts);
  const costRows = accounts
    .filter((a) => (a.type === 'direct_cost' || a.type === 'expense') && costs.get(a.id) && a.id !== ACC.fees)
    .map((a) => ({ account: a, amount: costs.get(a.id) ?? 0 }));
  const otherCosts = costRows.reduce((sum, row) => sum + row.amount, 0);
  const revenue = tickets ? tickets.revenue : posted.revenue;
  const fees = tickets ? tickets.ourFee : (costs.get(ACC.fees) ?? 0);
  return {
    revenue,
    fees,
    costRows,
    otherCosts,
    profit: revenue - fees - otherCosts,
    margin: revenue ? (revenue - fees - otherCosts) / revenue : null,
    /** What the ledger says, to compare with the ticket record. */
    ledgerRevenue: posted.revenue,
    agrees: !tickets || posted.revenue === tickets.revenue,
    tickets,
  };
};

/* ------------------------------------------------------------------ periods */

export const quartersIn = (data: TenantData): QuarterId[] => {
  const found = new Set<QuarterId>();
  data.transactions.forEach((tx) => found.add(quarterOf(tx.postingDate)));
  data.goals.forEach((g) => found.add(g.quarter));
  if (found.size === 0) found.add(quarterOf(today()));
  return Array.from(found).sort();
};
